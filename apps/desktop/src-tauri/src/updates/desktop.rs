//! The work between the steps (spec 05 section 4). What to do next is `storystage_policy::flow`,
//! which build is right is `storystage_policy::update`, and the file is `storystage_updates`. This
//! joins them to Tauri's updater, which reads the manifest, checks the signature and installs.
//!
//! No lock is held while anything waits, and the installer starts only from `install`.

use std::collections::hash_map::RandomState;
use std::fs;
use std::hash::{BuildHasher, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use storystage_policy::flow::{AtExit, Code, Flow, Found, Kept, Next, State};
use storystage_policy::update::{is_newer, manifest_url, offer, with_small, Offer, Rollout};
use storystage_policy::{PolicyInForce, UpdatePolicy};
use storystage_updates::{
    clear, clear_installer_copies, clear_part, free_space, installer_is_running, is_still, metered,
    read_small, Addresses, Alone, Copies, Failure, KeptFiles, Package, Stopped, Whole, LARGEST,
};
use tauri::ipc::Channel;
use tauri::utils::config::BundleType;
use tauri::utils::platform::bundle_type;
use tauri::{AppHandle, Manager, State as Managed, Url};
use tauri_plugin_updater::{Update, Updater, UpdaterExt};
use tokio::sync::watch;

use crate::writing::{Shut, Writing};

/// The updater's public key (4.5), set by the release workflow. A build without one, which
/// means every development build, never checks.
const PUBLIC_KEY: Option<&str> = option_env!("STORYSTAGE_UPDATER_PUBKEY");

/// The manifest is a small file, so a look that takes longer than this has failed.
const LOOK_WITHIN: Duration = Duration::from_secs(60);
const LARGEST_MANIFEST: usize = 1024 * 1024;

/// How often the studio hears how far a download has come.
const BETWEEN_NEWS: Duration = Duration::from_secs(1);

/// Room to leave on the disk besides the update and the installer's copy of it.
const SPARE: u64 = 200 * 1024 * 1024;

/// How long a copy that has just been opened waits for another one's tidying, or its installer.
const WAIT_FOR_OTHER: Duration = Duration::from_secs(20);

/// The files a small update leaves alone (4.10), as this build has them. Empty in one that takes
/// full updates only.
const KEPT_FILES: &str = include_str!(concat!(env!("OUT_DIR"), "/kept_files.txt"));

/// How a small installer that stopped opens the app again (4.10), and how long the app then waits
/// for it to end.
const STOPPED: &str = "--update-stopped";
const WAIT_FOR_STOPPED: Duration = Duration::from_secs(10);

/// What the last look read, kept so that the next start can show it without asking again.
#[derive(Serialize, Deserialize)]
struct LastLook {
    /// The manifest's address. A school may have moved the device to another channel since.
    address: String,
    manifest: Value,
    /// On a held device, its channel's own file: it says whether the held version was withdrawn.
    channel: Option<Value>,
}

/// The build an offer is about, with each installer this copy could use. `flow` says which.
#[derive(Clone)]
struct Build {
    full: Update,
    small: Option<Update>,
}

pub struct Updates {
    key: &'static str,
    policy: UpdatePolicy,
    installed: String,
    folder: PathBuf,
    /// `None` if the file couldn't be opened: then nothing here can say that no other copy is
    /// open, so nothing installs.
    copies: Option<Copies>,
    flow: Mutex<Flow>,
    /// What this copy last read from the disk or wrote there. Held while it writes, so an older
    /// choice never lands last.
    saved: Mutex<Kept>,
    /// The build `flow`'s offer is about.
    found: Mutex<Option<Build>>,
    studio: Mutex<Option<Channel<State>>>,
    told: Mutex<Option<State>>,
    cancel: Mutex<Option<watch::Sender<bool>>>,
    /// The window closed as windows do, rather than Windows ending the app.
    closed: AtomicBool,
}

/// A panic elsewhere mustn't stop updates, which may be what mends it.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_secs())
}

impl Updates {
    fn package(&self) -> PathBuf {
        self.folder.join("update-download")
    }

    /// The offer's installer. `flow` is held for it, so that both are about the same build.
    fn installer(&self, flow: &Flow) -> Option<Update> {
        let build = lock(&self.found).clone()?;
        Some(build.small.filter(|_| flow.takes_small()).unwrap_or(build.full))
    }

    /// Writes down what's kept, and tells the studio if anything it sees has changed.
    fn changed(&self) {
        {
            let mut saved = lock(&self.saved);
            let kept = lock(&self.flow).kept().clone();
            // With nothing new here, what's on the disk may be another copy's, and newer. A disk
            // that can't be written to costs a choice or a second download, never a film.
            if *saved != kept && write(&self.folder.join("updates.json"), &kept).is_ok() {
                *saved = kept;
            }
        }
        self.tell();
    }

    fn tell(&self) {
        // `told` first, so that the newest state is always the last one sent.
        let mut told = lock(&self.told);
        let state = lock(&self.flow).state(now());
        if told.as_ref() == Some(&state) {
            return;
        }
        if let Some(studio) = lock(&self.studio).as_ref() {
            let _ = studio.send(state.clone());
        }
        *told = Some(state);
    }

    /// `None` if another copy is open, or may be. Never ask while holding `flow`.
    fn alone(&self) -> Option<Alone<'_>> {
        self.copies.as_ref()?.only()
    }

    /// Removes a download this copy has no use for, unless it may be another copy's.
    fn clear_unused(&self) {
        let Some(_alone) = self.alone() else { return };
        // Held as it's removed, so that no download begins meanwhile.
        let flow = lock(&self.flow);
        if flow.downloading() {
            return;
        }
        if flow.kept().finished.is_none() {
            clear(&self.package());
        } else {
            clear_part(&self.package());
        }
    }
}

/// Whole or not at all, so a computer switched off half-way doesn't leave half a file.
fn write(path: &Path, value: &impl Serialize) -> Result<(), Failure> {
    // Another copy may be writing the same file.
    let part = path.with_extension(format!("{}.part", std::process::id()));
    fs::write(&part, serde_json::to_vec(value)?)?;
    fs::rename(&part, path)?;
    Ok(())
}

fn read<T: for<'de> Deserialize<'de>>(path: &Path) -> Option<T> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// On a shared computer installed per machine, the school's deployment tools own updates, so a
/// learner never meets a password prompt (4.1).
fn can_write_install_folder() -> bool {
    let Some(folder) = std::env::current_exe().ok().and_then(|exe| exe.parent().map(Path::to_owned))
    else {
        return false;
    };
    let probe = folder.join(".storystage-update-probe");
    let writable = fs::File::create(&probe).is_ok();
    let _ = fs::remove_file(&probe);
    writable
}

/// This install's number from 0 to 99 (4.3). Kept in local data and never sent anywhere.
fn bucket(path: &Path) -> u8 {
    let kept = fs::read_to_string(path).ok().and_then(|text| text.trim().parse::<u8>().ok());
    if let Some(number) = kept.filter(|number| *number < 100) {
        return number;
    }
    let number = (RandomState::new().build_hasher().finish() % 100) as u8;
    let _ = fs::write(path, number.to_string());
    number
}

/// How this copy came to say that it's open.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Opened {
    AtOnce,
    /// Another copy had the lock alone: it was tidying up, or starting the installer.
    Waited,
    /// Another copy still has it.
    NotYet,
    /// The computer can't say.
    Unknown,
}

fn say_open(copies: &Copies) -> Opened {
    let started = Instant::now();
    let mut opened = Opened::AtOnce;
    loop {
        match copies.say_open() {
            Ok(true) => return opened,
            Ok(false) if started.elapsed() < WAIT_FOR_OTHER => {
                opened = Opened::Waited;
                std::thread::sleep(Duration::from_millis(100));
            }
            Ok(false) => return Opened::NotYet,
            Err(_) => return Opened::Unknown,
        }
    }
}

/// Reads what was kept, and looks if it's time to. Called as the app starts.
pub fn start(app: &AppHandle) {
    let Some(key) = PUBLIC_KEY else { return };
    let Ok(folder) = app.path().app_local_data_dir() else { return };
    if fs::create_dir_all(&folder).is_err() {
        return;
    }
    let installed = app.package_info().version.to_string();
    let policy = app.state::<PolicyInForce>().update.clone();
    let from_msi = matches!(bundle_type(), Some(BundleType::Msi));
    let kept_in = folder.join("updates.json");
    let copies = Copies::new(&folder.join("updates-open")).ok();
    // Before reading what's kept, which another copy may be writing.
    let opened = copies.as_ref().map_or(Opened::Unknown, say_open);
    let kept: Kept = read(&kept_in).unwrap_or_default();
    if kept.installing(&installed) {
        let installer = || installer_is_running(&std::env::temp_dir(), &app.package_info().name);
        // It opened this copy itself, and is about to end (4.10).
        let stopped = std::env::args_os().any(|word| word == STOPPED);
        let since = Instant::now();
        while stopped && installer() && since.elapsed() < WAIT_FOR_STOPPED {
            std::thread::sleep(Duration::from_millis(100));
        }
        let waited = opened == Opened::Waited && !stopped;
        if waited || opened == Opened::NotYet || installer() {
            // It would end this copy without asking. It opens the app again, or the person does.
            std::process::exit(0);
        }
    }
    let can_write = can_write_install_folder();
    let flow = Flow::new(&installed, policy.clone(), from_msi, can_write, kept.clone());
    let updates = Updates {
        key,
        policy,
        installed,
        copies,
        flow: Mutex::new(flow),
        saved: Mutex::new(kept),
        found: Mutex::default(),
        studio: Mutex::default(),
        told: Mutex::default(),
        cancel: Mutex::default(),
        closed: AtomicBool::new(false),
        folder,
    };
    app.manage(updates);
    if opened == Opened::NotYet {
        let app = app.clone();
        std::thread::spawn(move || {
            let updates = app.state::<Updates>();
            if let Some(copies) = &updates.copies {
                let _ = copies.wait_to_say_open();
            }
        });
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let updates = app.state::<Updates>();
        // Before tidying: a copy that opens during it reads whether an install is starting, and
        // the last start's may still be on the disk.
        updates.changed();
        let tidying = app.clone();
        let _ = tauri::async_runtime::spawn_blocking(move || tidy(&tidying)).await;
        let due = {
            let flow = lock(&updates.flow);
            flow.may_look() && flow.look_is_due(now())
        };
        if due || !show_last_look(&app).await {
            let _ = check(&app).await;
        }
    });
}

/// Removes what earlier updates left, unless another copy may be using it.
fn tidy(app: &AppHandle) {
    let updates = app.state::<Updates>();
    updates.clear_unused();
    let alone = updates.alone();
    if alone.is_some() {
        clear_installer_copies(&std::env::temp_dir(), &app.package_info().name);
    }
}

fn updater(app: &AppHandle, url: &str) -> Result<Updater, Failure> {
    Ok(app
        .updater_builder()
        .pubkey(app.state::<Updates>().key)
        .endpoints(vec![Url::parse(url)?])?
        .on_before_exit({
            let app = app.clone();
            move || before_the_installer(&app)
        })
        // Everything the file says is wanted, even about the installed version. `offer` decides,
        // because this closure can't see `rollout` or `withdrawn`.
        .version_comparator(|_, _| true)
        .build()?)
}

/// Reads one manifest. The updater's own look has no limit on size, and would follow a redirect to
/// `http`.
async fn manifest(url: &str) -> Result<Value, Failure> {
    let bytes = read_small(url, LARGEST_MANIFEST, LOOK_WITHIN, Addresses::HttpsOnly).await?;
    Ok(serde_json::from_slice(&bytes)?)
}

/// The manifest's build for this computer, whose signature must carry its version (4.5). The
/// updater gives nothing only if its comparator says no.
fn build_in(app: &AppHandle, url: &str, manifest: Value) -> Result<Update, Failure> {
    updater(app, url)?.restore_update(manifest)?.ok_or_else(|| "the manifest has no build".into())
}

/// The manifests this device goes by, from their host.
async fn look(app: &AppHandle) -> Result<(Update, Option<Value>), Failure> {
    let policy = app.state::<Updates>().policy.clone();
    let url = manifest_url(&policy).ok_or("this device doesn't look")?;
    let update = build_in(app, &url, manifest(&url).await?)?;
    if policy.pin.is_none() {
        return Ok((update, None));
    }
    let channel = manifest_url(&UpdatePolicy { pin: None, ..policy }).ok_or("no channel")?;
    // Without it the held version still comes: only the reason for a withdrawal is missing.
    Ok((update, manifest(&channel).await.ok()))
}

/// Looks now (`update_check`), or as the app starts.
pub async fn check(app: &AppHandle) -> Result<(), Code> {
    let updates = here(app)?;
    if !lock(&updates.flow).look() {
        return Ok(());
    }
    updates.changed();
    match look(app).await {
        Ok((update, channel)) => {
            let address = manifest_url(&updates.policy).unwrap_or_default();
            let last = LastLook { address, manifest: update.raw_json.clone(), channel };
            let _ = write(&updates.folder.join("updates-last-look.json"), &last);
            looked(app, update, last.channel, now()).await;
        }
        Err(_) => {
            lock(&updates.flow).look_failed();
            updates.changed();
        }
    }
    Ok(())
}

/// Shows again what the last look found, with no request. `false` if there's nothing to show.
async fn show_last_look(app: &AppHandle) -> bool {
    let updates = app.state::<Updates>();
    let at = lock(&updates.flow).kept().checked_at;
    let last: Option<LastLook> = read(&updates.folder.join("updates-last-look.json"));
    let (Some(at), Some(last), Some(url)) = (at, last, manifest_url(&updates.policy)) else {
        return false;
    };
    if last.address != url {
        return false;
    }
    let Ok(update) = build_in(app, &url, last.manifest) else { return false };
    if lock(&updates.flow).look() {
        looked(app, update, last.channel, at).await;
    }
    true
}

/// The size the manifest gives for this build. The updater ignores that field.
fn announced_size(update: &Update) -> Option<u64> {
    let url = update.download_url.as_str();
    let platforms = update.raw_json.get("platforms")?.as_object()?;
    let ours = platforms.values().find(|platform| {
        platform.get("url").and_then(Value::as_str).is_some_and(|text| text == url)
    })?;
    ours.get("bytes")?.as_u64().filter(|bytes| (1..=LARGEST).contains(bytes))
}

/// The build's small installer, if it has one that fits this copy (4.10).
async fn small_of(app: &AppHandle, full: &Update) -> Option<Update> {
    let kept = KeptFiles::read(KEPT_FILES)?;
    let manifest = with_small(&full.raw_json, kept.number())?;
    let url = manifest_url(&app.state::<Updates>().policy)?;
    let small = build_in(app, &url, manifest).ok()?;
    let folder = std::env::current_exe().ok()?.parent()?.to_owned();
    let all_there = tauri::async_runtime::spawn_blocking(move || kept.all_in(&folder)).await;
    all_there.unwrap_or(false).then_some(small)
}

async fn looked(app: &AppHandle, update: Update, channel: Option<Value>, at: u64) {
    let updates = app.state::<Updates>();
    let read_fields = |value: Value| serde_json::from_value::<Rollout>(value).ok();
    let Some(fields) = read_fields(update.raw_json.clone()) else {
        lock(&updates.flow).look_failed();
        updates.changed();
        return;
    };
    let channel = if updates.policy.pin.is_none() {
        fields.clone()
    } else {
        channel.and_then(read_fields).unwrap_or_default()
    };
    let number = bucket(&updates.folder.join("update-bucket"));
    let offer = offer(&updates.policy, &updates.installed, &update.version, &fields, number);
    let ours = matches!(offer, Offer::Move | Offer::Replace);
    let small = if ours && is_newer(&updates.installed, &update.version) {
        small_of(app, &update).await
    } else {
        None
    };
    let next = {
        let mut flow = lock(&updates.flow);
        let next = flow.looked(
            Found {
                offer,
                version: &update.version,
                bytes: announced_size(&update),
                small: small.as_ref().and_then(announced_size),
                notes: update.body.as_deref().unwrap_or_default(),
                fields: &channel,
            },
            at,
        );
        // A download or an install that began meanwhile keeps the build it's for.
        if !flow.holds_its_build() {
            *lock(&updates.found) = ours.then_some(Build { full: update, small });
        }
        next
    };
    updates.changed();
    updates.clear_unused();
    go_on(app, next).await;
}

/// Does what the steps say comes next.
async fn go_on(app: &AppHandle, mut next: Next) {
    let updates = app.state::<Updates>();
    if next == Next::CheckKept {
        let checking = app.clone();
        let good = tauri::async_runtime::spawn_blocking(move || kept_is_good(&checking)).await;
        let good = good.unwrap_or(false);
        next = lock(&updates.flow).kept_checked(good);
        updates.changed();
        updates.clear_unused();
    }
    if next == Next::Download {
        // Nobody asked for this one, so it waits for a connection that isn't paid for by the amount.
        let paid = tauri::async_runtime::spawn_blocking(metered).await.unwrap_or(false);
        if !paid {
            let _ = download(app, false);
        }
    }
}

/// Whether the update kept from an earlier start is the same file, and still genuine.
fn kept_is_good(app: &AppHandle) -> bool {
    let updates = app.state::<Updates>();
    let finished = lock(&updates.flow).kept().finished.clone();
    let update = updates.installer(&lock(&updates.flow));
    let (Some(finished), Some(update)) = (finished, update) else { return false };
    let whole = Whole { bytes: finished.bytes, sha256: finished.sha256 };
    is_still(&updates.package(), &whole) && is_genuine(&update, &updates.package())
}

fn is_genuine(update: &Update, package: &Path) -> bool {
    Package::open(package)
        .is_ok_and(|package| is_for_this_copy(&package) && update.verify(package.as_ref()).is_ok())
}

/// A copy installed with the .msi never comes here (4.1). So on Windows this is the setup .exe, and
/// a changed manifest mustn't give it our .msi, which is just as genuine but asks for an
/// administrator.
fn is_for_this_copy(package: &Package) -> bool {
    cfg!(not(windows)) || package.is_program()
}

/// How many bytes have to be free, if there aren't enough: for the update, and for the copy of it
/// the installer makes in the temporary folder, which is mostly on the same disk.
fn missing_space(folder: &Path, bytes: u64) -> Option<u64> {
    let needed = bytes.saturating_mul(2).saturating_add(SPARE);
    let copy = bytes.saturating_add(SPARE);
    let short = |folder: &Path, needed: u64| free_space(folder).is_ok_and(|free| free < needed);
    (short(folder, needed) || short(&std::env::temp_dir(), copy)).then_some(needed)
}

/// Starts the download (`update_download`), or goes on by itself with `asked` false.
pub fn download(app: &AppHandle, asked: bool) -> Result<(), Code> {
    let updates = here(app)?;
    let (update, cancelled) = {
        // Held for both, so that a look can't change the build in between.
        let mut flow = lock(&updates.flow);
        if flow.downloading() {
            return Ok(());
        }
        let update = updates.installer(&flow).ok_or(Code::Internal)?;
        flow.download(asked)?;
        let (cancel, cancelled) = watch::channel(false);
        *lock(&updates.cancel) = Some(cancel);
        (update, cancelled)
    };
    updates.changed();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let ended = fetch(&app, &update, cancelled).await;
        let updates = app.state::<Updates>();
        {
            let mut flow = lock(&updates.flow);
            match ended {
                Ok(Some(whole)) => flow.downloaded(whole.bytes, &whole.sha256),
                Ok(None) => flow.cancelled(),
                Err((code, needed)) => flow.download_failed(code, needed),
            }
            *lock(&updates.cancel) = None;
        }
        updates.changed();
        updates.clear_unused();
    });
    Ok(())
}

/// The whole, genuine update, or `None` if someone chose Cancel.
async fn fetch(
    app: &AppHandle,
    update: &Update,
    cancelled: watch::Receiver<bool>,
) -> Result<Option<Whole>, (Code, Option<u64>)> {
    let updates = app.state::<Updates>();
    let path = updates.package();
    let announced = announced_size(update);
    if let Some(needed) = announced.and_then(|bytes| missing_space(&updates.folder, bytes)) {
        return Err((Code::NoSpace, Some(needed)));
    }
    let mut last = Instant::now();
    let progress = |received| {
        if last.elapsed() >= BETWEEN_NEWS {
            last = Instant::now();
            lock(&updates.flow).received(received);
            updates.tell();
        }
    };
    let mut waiting = cancelled.clone();
    let cancel = async move {
        if waiting.wait_for(|cancelled| *cancelled).await.is_err() {
            // Nobody can cancel any more, so only the download can end this.
            std::future::pending::<()>().await;
        }
    };
    let url = update.download_url.as_str();
    // Not the updater's own `download`, which holds the whole build in memory.
    let ended =
        storystage_updates::download(url, &path, LARGEST, Addresses::HttpsOnly, progress, cancel).await;
    let whole = match ended {
        Ok(whole) => whole,
        Err(Stopped::Cancelled) => return Ok(None),
        Err(Stopped::Full) => {
            let needed = announced.map(|bytes| bytes.saturating_mul(2).saturating_add(SPARE));
            return Err((Code::NoSpace, needed));
        }
        Err(Stopped::InUse) => return Err((Code::Internal, None)),
        Err(Stopped::Failed(_)) => return Err((Code::Offline, None)),
    };
    // `install` checks the signature again. This finds a bad build now, not as the app closes.
    let checking = (update.clone(), path.clone());
    let genuine =
        tauri::async_runtime::spawn_blocking(move || is_genuine(&checking.0, &checking.1)).await;
    let stopped = *cancelled.borrow();
    if stopped || !genuine.unwrap_or(false) {
        return if stopped { Ok(None) } else { Err((Code::CheckFailed, None)) };
    }
    Ok(Some(whole))
}

pub fn cancel(app: &AppHandle) -> Result<(), Code> {
    if let Some(cancel) = lock(&here(app)?.cancel).as_ref() {
        let _ = cancel.send(true);
    }
    Ok(())
}

pub fn not_now(app: &AppHandle) -> Result<(), Code> {
    let updates = here(app)?;
    lock(&updates.flow).not_now(now());
    updates.changed();
    Ok(())
}

pub fn install_on_close(app: &AppHandle, on: bool) -> Result<(), Code> {
    let updates = here(app)?;
    lock(&updates.flow).install_on_close(on)?;
    updates.changed();
    Ok(())
}

pub fn set_automatic(app: &AppHandle, on: bool) -> Result<(), Code> {
    let updates = here(app)?;
    let next = lock(&updates.flow).set_automatic(on);
    updates.changed();
    let app = app.clone();
    tauri::async_runtime::spawn(async move { go_on(&app, next).await });
    Ok(())
}

/// The studio's channel, and the state now.
pub fn watch(app: &AppHandle, channel: Channel<State>) -> Result<State, Code> {
    let updates = here(app)?;
    let mut told = lock(&updates.told);
    let state = lock(&updates.flow).state(now());
    *lock(&updates.studio) = Some(channel);
    *told = Some(state.clone());
    Ok(state)
}

/// Close and update now. On Windows a good build ends the app here, and the installer opens it
/// again.
pub fn install_now(app: &AppHandle) -> Result<(), Code> {
    let updates = here(app)?;
    // Asked first without the lock, so a press with nothing ready never keeps other copies out.
    lock(&updates.flow).may_install_now(false, false)?;
    let shut = app.state::<Writing>().shut().ok_or(Code::Busy)?;
    let alone = updates.alone();
    lock(&updates.flow).start_install(alone.is_none())?;
    let alone = alone.ok_or(Code::OtherCopy)?;
    install(app, &updates, alone, shut, true)
}

/// The window has closed as windows do: by the person, or by another program that asked it to.
pub fn window_closed(app: &AppHandle) {
    if let Some(updates) = app.try_state::<Updates>() {
        updates.closed.store(true, Ordering::SeqCst);
    }
}

/// Windows is shutting down, restarting or signing out. It could end an installer half-way.
#[cfg(windows)]
fn windows_is_ending() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SHUTTINGDOWN};
    // SAFETY: it takes a number and gives one.
    unsafe { GetSystemMetrics(SM_SHUTTINGDOWN) != 0 }
}

/// A Mac's app replaces itself here, with no installer for the system to end.
#[cfg(not(windows))]
fn windows_is_ending() -> bool {
    false
}

/// Windows ends apps without closing their windows. On a Mac, Cmd+Q does the same.
fn shutting_down(updates: &Updates) -> bool {
    cfg!(windows) && (!updates.closed.load(Ordering::SeqCst) || windows_is_ending())
}

/// The last thing before Windows is asked to start the installer. Checking and copying the update
/// may have taken a while. The updater's own version of this hides the window, and nothing would
/// show it again if Windows refused the installer.
fn before_the_installer(app: &AppHandle) {
    let Some(updates) = app.try_state::<Updates>() else { return };
    if windows_is_ending() {
        lock(&updates.flow).install_stopped();
        updates.changed();
        std::process::exit(0);
    }
}

/// Installs an update that waits for the app to close. Called as the app ends, which goes on when
/// this returns.
pub fn install_on_exit(app: &AppHandle) {
    let Some(updates) = app.try_state::<Updates>() else { return };
    loop {
        if shutting_down(&updates) {
            return;
        }
        let next = lock(&updates.flow).at_exit();
        match next {
            AtExit::Leave => return,
            // Close and update now, with the window closed meanwhile. It ends the app, or fails.
            AtExit::Wait => std::thread::sleep(Duration::from_millis(50)),
            AtExit::Install => break,
        }
    }
    let Some(shut) = app.state::<Writing>().shut() else { return };
    let Some(alone) = updates.alone() else { return };
    lock(&updates.flow).trying();
    let _ = install(app, &updates, alone, shut, false);
}

/// However an install ends, short of ending the app, a panic included, it's no longer under way.
/// Otherwise closing the app would wait for it for ever.
struct UnderWay<'a>(&'a Updates);

impl Drop for UnderWay<'_> {
    fn drop(&mut self) {
        if lock(&self.0.flow).install_ended() {
            clear(&self.0.package());
            self.0.changed();
        }
    }
}

/// Starts the installer, with this copy the only one open, and no file able to begin. On Windows
/// that ends the process, so it comes back only if it failed.
fn install(
    app: &AppHandle,
    updates: &Updates,
    // Both let go as this returns, after `UnderWay` has written down how it ended, for a copy
    // that's waiting to open.
    _alone: Alone<'_>,
    _shut: Shut,
    open_again: bool,
) -> Result<(), Code> {
    let _under_way = UnderWay(updates);
    // The app can't see how the installer does, so what it's trying is on the disk first. A copy
    // opened meanwhile reads that too (`start`).
    updates.changed();
    let update = updates.installer(&lock(&updates.flow));
    let started = update.is_some_and(|update| {
        // `install` checks the signature on the very bytes it installs: nothing can write to an
        // open `Package`.
        Package::open(&updates.package()).is_ok_and(|package| {
            is_for_this_copy(&package)
                && update.restart_after_install(open_again).install(&package).is_ok()
        })
    });
    if started {
        // Only a Mac comes here: the new app is in place, and the old one is still running.
        lock(&updates.flow).installed();
        if open_again {
            app.restart();
        }
        return Ok(());
    }
    Err(Code::InstallFailed)
}

/// The updates here, or an error in a build with no update key.
fn here(app: &AppHandle) -> Result<Managed<'_, Updates>, Code> {
    app.try_state::<Updates>().ok_or(Code::Internal)
}
