//! An update from the first look to the install (spec 05 sections 4.1 and 4.8): what the studio is
//! told at each step, and what the app may do next. Decisions only, with the time passed in, so
//! every order of events can be tested. The app's `updates` module does the work between them.

use serde::{Deserialize, Serialize};

use crate::update::{automatic, plain_text, Offer, Rollout};
use crate::{UpdateChannel, UpdatePolicy};

/// How often a device reads the manifest (4.1), so a shared computer that starts all day long
/// doesn't check all day long.
const BETWEEN_LOOKS: u64 = 24 * 60 * 60;

/// Not now hides a newer version's notice for this long (4.8).
const HIDDEN_FOR: u64 = 7 * 24 * 60 * 60;

/// After this many tries at one version, the app stops trying by itself (4.1).
const TRIES: u8 = 2;

/// `UpdatePhase` in `packages/host/src/updates.ts`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Idle,
    Checking,
    UpToDate,
    OnItsWay,
    Available,
    Downloading,
    Ready,
    Failed,
}

/// `UpdateErrorCode` in `packages/host/src/updates.ts`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    Offline,
    NoSpace,
    CheckFailed,
    InstallFailed,
    Busy,
    OtherCopy,
    Internal,
}

impl Code {
    /// As a command answers it.
    pub fn name(self) -> &'static str {
        match self {
            Self::Offline => "offline",
            Self::NoSpace => "no_space",
            Self::CheckFailed => "check_failed",
            Self::InstallFailed => "install_failed",
            Self::Busy => "busy",
            Self::OtherCopy => "other_copy",
            Self::Internal => "internal",
        }
    }
}

/// `UpdateManager`: who else looks after updates here.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Manager {
    School,
    Installer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Newer,
    Replacement,
}

/// `UpdateOffer`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    pub version: String,
    pub kind: Kind,
    pub bytes: Option<u64>,
    pub notes: String,
    pub reason: String,
    /// The small installer to this version failed here, so this is the full one (4.10).
    pub after_small: bool,
}

/// `UpdateState`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub phase: Phase,
    pub managed_by: Option<Manager>,
    pub held_at: Option<String>,
    pub withdrawn: Option<String>,
    pub automatic: bool,
    pub automatic_locked: bool,
    pub on_close: bool,
    pub notice: bool,
    pub checked_at: Option<String>,
    pub offer: Option<Shown>,
    pub received: u64,
    pub needed: Option<u64>,
    pub error: Option<Code>,
}

/// A notice hidden with Not now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Hidden {
    pub version: String,
    pub until: u64,
}

/// The version an install was started for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Trying {
    pub version: String,
    pub tries: u8,
    /// Whether the person has been told that it didn't finish.
    #[serde(default)]
    pub told: bool,
    /// Whether it was the small installer (4.10).
    #[serde(default)]
    pub small: bool,
}

/// A whole download, checked, that's still on the disk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Finished {
    pub version: String,
    pub bytes: u64,
    pub sha256: String,
}

/// What is kept between starts, in the app's local data. It never leaves the device.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Kept {
    pub automatic: bool,
    pub on_close: bool,
    pub hidden: Option<Hidden>,
    pub trying: Option<Trying>,
    pub finished: Option<Finished>,
    pub checked_at: Option<u64>,
    /// The version installed at that look.
    pub checked_from: String,
    /// Whether that look said the installed version was withdrawn.
    pub withdrawn: bool,
    /// The version whose small installer didn't work here, so it takes the full one (4.10).
    pub small_failed: Option<String>,
}

impl Kept {
    /// Another copy, of the version `installed`, is starting the installer: it writes down what
    /// it's trying, and `told` is false only from then until the next start. Not so once the new
    /// version has arrived.
    pub fn installing(&self, installed: &str) -> bool {
        self.trying.as_ref().is_some_and(|trying| !trying.told && trying.version != installed)
    }
}

/// What a look found.
#[derive(Debug, Clone)]
pub struct Found<'a> {
    pub offer: Offer,
    pub version: &'a str,
    /// The full installer's size.
    pub bytes: Option<u64>,
    /// The small installer's, if there's one that fits this copy (4.10).
    pub small: Option<u64>,
    pub notes: &'a str,
    /// The channel's fields. On a held device they only say why its version was withdrawn.
    pub fields: &'a Rollout,
}

/// What the app does next.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Next {
    Nothing,
    Download,
    /// Check the size and SHA-256 of the download already here, then call `kept_checked`.
    CheckKept,
}

/// Whether an installer is being started. The update is checked and copied first, which takes a
/// while on a slow disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Install {
    No,
    UnderWay,
    /// On a Mac, where the app replaces itself and is still running.
    Done,
}

/// What an update has to do with the app ending.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AtExit {
    Leave,
    /// Close and update now is under way. Ending the app would cut it off.
    Wait,
    Install,
}

#[derive(Debug)]
pub struct Flow {
    installed: String,
    policy: UpdatePolicy,
    managed_by: Option<Manager>,
    can_install: bool,
    kept: Kept,
    phase: Phase,
    looking: bool,
    offer: Option<Shown>,
    /// The offer's installer is the small one.
    small: bool,
    /// The full one's size, for when the small one fails.
    full_bytes: Option<u64>,
    withdrawn: Option<String>,
    received: u64,
    needed: Option<u64>,
    error: Option<Code>,
    /// Someone chose this download, so its notice stays. What `automatic` does is silent.
    asked: bool,
    /// Not now for a withdrawn version, which lasts until the next start.
    hidden_this_time: bool,
    install: Install,
    /// What was kept before this install, in case it isn't tried after all.
    tried_before: Option<Trying>,
    /// The app is ending, so Close and update now comes too late.
    ending: bool,
}

impl Flow {
    /// `from_msi`: installed with the .msi, whose updates the school's tools push (4.5).
    /// `can_install`: the person may write to the folder the app is in (4.1).
    pub fn new(
        installed: &str,
        policy: UpdatePolicy,
        from_msi: bool,
        can_install: bool,
        mut kept: Kept,
    ) -> Self {
        let managed_by = if from_msi {
            Some(Manager::Installer)
        } else if policy.channel == UpdateChannel::Off || policy.pin.is_some() || !can_install {
            Some(Manager::School)
        } else {
            None
        };
        if kept.checked_from != installed {
            kept.small_failed = None;
        }
        let mut error = None;
        let arrived = kept.trying.as_ref().is_some_and(|trying| trying.version == installed);
        if arrived {
            kept.trying = None;
            kept.small_failed = None;
            kept.finished = None;
            kept.on_close = false;
        } else if let Some(trying) = kept.trying.as_mut().filter(|trying| !trying.told) {
            trying.told = true;
            if trying.small {
                kept.small_failed = Some(trying.version.clone());
            }
            // The file may be what was wrong with it.
            kept.finished = None;
            kept.on_close = false;
            error = Some(Code::InstallFailed);
        }
        let mut flow = Self {
            installed: installed.to_string(),
            policy,
            managed_by,
            can_install,
            kept,
            phase: if error.is_some() { Phase::Failed } else { Phase::Idle },
            looking: false,
            offer: None,
            small: false,
            full_bytes: None,
            withdrawn: None,
            received: 0,
            needed: None,
            error,
            asked: false,
            hidden_this_time: false,
            install: Install::No,
            tried_before: None,
            ending: false,
        };
        if !flow.may_look() {
            // Updates were turned off since, so nothing here would ever install it.
            flow.kept.finished = None;
            flow.kept.on_close = false;
        }
        flow
    }

    pub fn kept(&self) -> &Kept {
        &self.kept
    }

    pub fn downloading(&self) -> bool {
        self.phase == Phase::Downloading
    }

    /// The build found is being downloaded or installed, so what a look finds mustn't replace it.
    pub fn holds_its_build(&self) -> bool {
        self.downloading() || self.install != Install::No
    }

    /// Which of the build's installers the offer is about.
    pub fn takes_small(&self) -> bool {
        self.small
    }

    /// The small installer didn't work here, so from now on it's the full one.
    fn no_more_small(&mut self) {
        if !self.small {
            return;
        }
        self.small = false;
        if let Some(offer) = &mut self.offer {
            offer.bytes = self.full_bytes;
            offer.after_small = true;
            self.kept.small_failed = Some(offer.version.clone());
        }
    }

    /// Whether this copy may look at all. A held one does, to reach its version.
    pub fn may_look(&self) -> bool {
        match self.managed_by {
            None => true,
            Some(Manager::Installer) => false,
            Some(Manager::School) => {
                self.can_install
                    && self.policy.channel != UpdateChannel::Off
                    && self.policy.pin.is_some()
            }
        }
    }

    /// A held device always moves to its version by itself.
    fn by_itself(&self) -> bool {
        self.policy.pin.is_some() || automatic(&self.policy, self.kept.automatic).0
    }

    fn tries(&self, version: &str) -> u8 {
        self.kept.trying.as_ref().filter(|trying| trying.version == version).map_or(0, |t| t.tries)
    }

    fn may_go_by_itself(&self) -> bool {
        let Some(offer) = &self.offer else { return false };
        self.by_itself() && self.tries(&offer.version) < TRIES
    }

    /// Whether to look at start-up (4.1). Otherwise what the last look found still stands.
    /// - A device that has just changed version always looks, so a broken build it took is left as
    ///   soon as possible.
    /// - So does one with a withdrawn version, or with an update waiting: that one may have been
    ///   withdrawn since.
    pub fn look_is_due(&self, now: u64) -> bool {
        let kept = &self.kept;
        kept.checked_from != self.installed
            || kept.withdrawn
            || kept.finished.is_some()
            // Either way round, so a clock that was once far ahead doesn't stop the looks.
            || kept.checked_at.is_none_or(|at| now.abs_diff(at) >= BETWEEN_LOOKS)
    }

    /// Starts a look. `false` if there mustn't be one now.
    pub fn look(&mut self) -> bool {
        if !self.may_look() || self.looking || self.holds_its_build() {
            return false;
        }
        self.looking = true;
        true
    }

    /// The look couldn't be made, or got something that isn't a manifest. What was already found
    /// stays (4.8).
    pub fn look_failed(&mut self) {
        self.looking = false;
        if self.offer.is_none() && self.error != Some(Code::InstallFailed) {
            self.phase = Phase::Failed;
            self.error = Some(Code::Offline);
        }
    }

    /// `at`: when the look was made. It may be an earlier start's, read from the disk.
    pub fn looked(&mut self, found: Found<'_>, at: u64) -> Next {
        self.looking = false;
        self.withdrawn = found.fields.why_withdrawn(&self.installed);
        self.kept.checked_at = Some(at);
        self.kept.checked_from.clone_from(&self.installed);
        self.kept.withdrawn = self.withdrawn.is_some();
        if self.holds_its_build() {
            return Next::Nothing;
        }
        let kind = match found.offer {
            Offer::Stay | Offer::OnItsWay => {
                let on_its_way = found.offer == Offer::OnItsWay;
                self.phase = if on_its_way { Phase::OnItsWay } else { Phase::UpToDate };
                self.offer = None;
                self.error = None;
                self.kept.finished = None;
                self.kept.on_close = false;
                return Next::Nothing;
            }
            Offer::Move => Kind::Newer,
            Offer::Replace => Kind::Replacement,
        };
        let replacement = kind == Kind::Replacement;
        let same = self.offer.as_ref().is_some_and(|offer| offer.version == found.version);
        let after_small = self.kept.small_failed.as_deref() == Some(found.version);
        let small = found.small.filter(|_| !after_small);
        let same_installer = self.small == small.is_some();
        self.small = small.is_some();
        self.full_bytes = found.bytes;
        self.offer = Some(Shown {
            version: found.version.to_string(),
            kind,
            bytes: small.or(found.bytes),
            notes: if replacement { String::new() } else { plain_text(found.notes) },
            reason: if replacement { self.withdrawn.clone().unwrap_or_default() } else { String::new() },
            after_small,
        });
        if same && self.phase == Phase::Ready {
            if same_installer {
                return Next::Nothing;
            }
            // What's ready is the other one, so it's no use now.
            self.kept.finished = None;
        }
        if self.kept.finished.as_ref().is_some_and(|done| done.version == found.version) {
            return Next::CheckKept;
        }
        self.kept.finished = None;
        self.kept.on_close = false;
        if self.error != Some(Code::InstallFailed) {
            self.phase = Phase::Available;
            self.error = None;
        }
        self.next()
    }

    fn next(&self) -> Next {
        if self.may_go_by_itself() { Next::Download } else { Next::Nothing }
    }

    /// The download kept from an earlier start is whole (`good`), or it isn't and is about to be
    /// removed.
    pub fn kept_checked(&mut self, good: bool) -> Next {
        // Someone pressed Download while it was being checked.
        if self.phase == Phase::Downloading {
            return Next::Nothing;
        }
        self.error = None;
        if good {
            self.phase = Phase::Ready;
            self.asked = !self.by_itself();
            return Next::Nothing;
        }
        self.kept.finished = None;
        self.kept.on_close = false;
        self.phase = Phase::Available;
        self.next()
    }

    /// `asked`: someone pressed Download, rather than `automatic`.
    pub fn download(&mut self, asked: bool) -> Result<(), Code> {
        if self.phase == Phase::Downloading {
            return Ok(());
        }
        let can = matches!(self.phase, Phase::Available | Phase::Failed) && self.offer.is_some();
        if !can {
            return Err(Code::Internal);
        }
        self.phase = Phase::Downloading;
        self.asked = asked;
        self.received = 0;
        self.needed = None;
        self.error = None;
        Ok(())
    }

    pub fn received(&mut self, bytes: u64) {
        self.received = bytes;
    }

    /// `needed` goes with `NoSpace`. A build that isn't genuine counts as a try, or every device
    /// with Update automatically on would fetch it again at every start.
    pub fn download_failed(&mut self, code: Code, needed: Option<u64>) {
        if code == Code::CheckFailed {
            self.count_a_try(true);
            self.no_more_small();
        }
        self.phase = Phase::Failed;
        self.received = 0;
        self.needed = needed;
        self.error = Some(code);
    }

    pub fn cancelled(&mut self) {
        if self.phase == Phase::Downloading {
            self.phase = Phase::Available;
            self.received = 0;
        }
    }

    /// The download is whole and its signature is right.
    pub fn downloaded(&mut self, bytes: u64, sha256: &str) {
        let Some(offer) = &self.offer else { return };
        self.kept.finished =
            Some(Finished { version: offer.version.clone(), bytes, sha256: sha256.to_string() });
        self.phase = Phase::Ready;
        self.received = 0;
    }

    pub fn not_now(&mut self, now: u64) {
        let Some(offer) = &self.offer else {
            // The notice that an install didn't finish, before the next look.
            self.hidden_this_time = true;
            return;
        };
        match offer.kind {
            Kind::Replacement => self.hidden_this_time = true,
            Kind::Newer => {
                self.kept.hidden =
                    Some(Hidden { version: offer.version.clone(), until: now + HIDDEN_FOR });
            }
        }
    }

    pub fn install_on_close(&mut self, on: bool) -> Result<(), Code> {
        if self.phase != Phase::Ready {
            return Err(Code::Busy);
        }
        self.kept.on_close = on;
        Ok(())
    }

    pub fn set_automatic(&mut self, on: bool) -> Next {
        if self.managed_by.is_some() || self.policy.automatic.is_some() {
            return Next::Nothing;
        }
        self.kept.automatic = on;
        if on && self.phase == Phase::Available { self.next() } else { Next::Nothing }
    }

    /// Whether Close and update now may go ahead. `writing`: a file is being written.
    pub fn may_install_now(&self, writing: bool, other_copy: bool) -> Result<(), Code> {
        if self.phase != Phase::Ready || writing || self.install != Install::No || self.ending {
            return Err(Code::Busy);
        }
        if other_copy {
            return Err(Code::OtherCopy);
        }
        Ok(())
    }

    /// Whether the update installs as the app closes. Never as Windows shuts down: the app asks
    /// this only after an ordinary close.
    pub fn installs_on_close(&self, other_copy: bool) -> bool {
        self.phase == Phase::Ready && !other_copy && (self.kept.on_close || self.may_go_by_itself())
    }

    /// Close and update now goes ahead: a second press, or the app ending, finds it under way.
    pub fn start_install(&mut self, other_copy: bool) -> Result<(), Code> {
        self.may_install_now(false, other_copy)?;
        self.trying();
        Ok(())
    }

    /// Asked as the app ends, and again after `Wait`.
    pub fn at_exit(&mut self) -> AtExit {
        if self.install == Install::UnderWay {
            return AtExit::Wait;
        }
        self.ending = true;
        let installs = self.install == Install::No && self.installs_on_close(false);
        if installs { AtExit::Install } else { AtExit::Leave }
    }

    fn count_a_try(&mut self, told: bool) {
        let Some(offer) = &self.offer else { return };
        let tries = self.tries(&offer.version).saturating_add(1);
        self.kept.trying = Some(Trying {
            version: offer.version.clone(),
            tries,
            told,
            small: self.small,
        });
    }

    /// Written down before the installer starts, as the app can't see how it goes.
    pub fn trying(&mut self) {
        self.tried_before.clone_from(&self.kept.trying);
        self.count_a_try(false);
        self.install = Install::UnderWay;
    }

    /// Windows began to shut down before the installer started. Nothing was tried, and the update
    /// is still ready.
    pub fn install_stopped(&mut self) {
        self.kept.trying = self.tried_before.take();
        self.install = Install::No;
    }

    /// The install is over and the app is still here. `true` if it was still under way: then the
    /// installer didn't start.
    pub fn install_ended(&mut self) -> bool {
        let failed = self.install == Install::UnderWay;
        if failed {
            self.install_failed();
        }
        failed
    }

    /// A Mac's new version is in place.
    pub fn installed(&mut self) {
        self.install = Install::Done;
    }

    /// The installer didn't start, so the app is still here.
    pub fn install_failed(&mut self) {
        self.install = Install::No;
        if let Some(trying) = &mut self.kept.trying {
            trying.told = true;
        }
        self.no_more_small();
        self.kept.finished = None;
        self.kept.on_close = false;
        self.phase = Phase::Failed;
        self.error = Some(Code::InstallFailed);
    }

    fn notice(&self, now: u64) -> bool {
        if self.managed_by.is_some() || self.hidden_this_time {
            return false;
        }
        let due = match self.phase {
            Phase::Available => !self.may_go_by_itself(),
            Phase::Downloading | Phase::Ready => self.asked,
            Phase::Failed if self.error == Some(Code::InstallFailed) => true,
            Phase::Failed => self.offer.is_some() && self.asked,
            _ => false,
        };
        let hidden = self.kept.hidden.as_ref().is_some_and(|hidden| {
            let same = self.offer.as_ref().is_some_and(|offer| offer.version == hidden.version);
            // A clock set far back mustn't hide it for ever.
            same && now < hidden.until && hidden.until - now <= HIDDEN_FOR
        });
        due && !hidden
    }

    pub fn state(&self, now: u64) -> State {
        let checking = self.looking && self.phase != Phase::Ready;
        let (automatic, locked) = automatic(&self.policy, self.kept.automatic);
        State {
            phase: if checking { Phase::Checking } else { self.phase },
            managed_by: self.managed_by,
            held_at: self.policy.pin.clone(),
            withdrawn: self.withdrawn.clone(),
            automatic,
            automatic_locked: locked || self.managed_by.is_some(),
            on_close: self.phase == Phase::Ready && (self.kept.on_close || self.may_go_by_itself()),
            notice: !checking && self.notice(now),
            checked_at: self.kept.checked_at.map(iso),
            offer: if checking { None } else { self.offer.clone() },
            received: self.received,
            needed: self.needed,
            error: if checking { None } else { self.error },
        }
    }
}

/// Seconds since 1970 as `2026-12-26T09:05:54Z`.
fn iso(seconds: u64) -> String {
    let (days, rest) = (seconds / 86_400, seconds % 86_400);
    // Howard Hinnant's `civil_from_days`, for days after 1970.
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z % 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + u64::from(month <= 2);
    let (hour, minute, second) = (rest / 3_600, rest % 3_600 / 60, rest % 60);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_798_275_954;
    const WEEK: u64 = HIDDEN_FOR;

    fn policy() -> UpdatePolicy {
        UpdatePolicy { channel: UpdateChannel::Stable, pin: None, automatic: None }
    }

    fn start(kept: Kept) -> Flow {
        Flow::new("1.0.0", policy(), false, true, kept)
    }

    fn found<'a>(version: &'a str, fields: &'a Rollout) -> Found<'a> {
        Found {
            offer: Offer::Move,
            version,
            bytes: Some(600),
            small: None,
            notes: "Longer films.",
            fields,
        }
    }

    fn look(flow: &mut Flow, version: &str) -> Next {
        assert!(flow.look());
        flow.looked(found(version, &Rollout::default()), NOW)
    }

    fn ready(kept: Kept) -> Flow {
        let mut flow = start(kept);
        look(&mut flow, "1.0.1");
        flow.download(true).unwrap();
        flow.downloaded(600, "abc");
        flow
    }

    fn by_itself() -> Kept {
        Kept { automatic: true, ..Kept::default() }
    }

    #[test]
    fn the_app_only_looks_until_someone_chooses() {
        let mut flow = start(Kept::default());
        assert_eq!(flow.state(NOW).phase, Phase::Idle);
        assert!(flow.look());
        assert_eq!(flow.state(NOW).phase, Phase::Checking);
        assert_eq!(flow.looked(found("1.0.1", &Rollout::default()), NOW), Next::Nothing);
        let state = flow.state(NOW);
        assert_eq!((state.phase, state.notice, state.on_close), (Phase::Available, true, false));
        assert_eq!(state.offer.unwrap().notes, "Longer films.");
        assert!(!flow.installs_on_close(false));
    }

    #[test]
    fn a_chosen_update_keeps_its_notice_and_installs_only_when_told() {
        let mut flow = start(Kept::default());
        look(&mut flow, "1.0.1");
        flow.download(true).unwrap();
        flow.received(300);
        let state = flow.state(NOW);
        assert_eq!((state.phase, state.received, state.notice), (Phase::Downloading, 300, true));
        flow.downloaded(600, "abc");
        assert_eq!(flow.state(NOW).phase, Phase::Ready);
        assert!(!flow.installs_on_close(false));
        flow.install_on_close(true).unwrap();
        assert!(flow.state(NOW).on_close);
        assert!(flow.installs_on_close(false));
        assert!(!flow.installs_on_close(true), "the last copy to close installs");
    }

    #[test]
    fn automatic_updates_are_silent() {
        let mut flow = start(by_itself());
        assert_eq!(look(&mut flow, "1.0.1"), Next::Download);
        assert!(!flow.state(NOW).notice);
        flow.download(false).unwrap();
        assert!(!flow.state(NOW).notice);
        flow.download_failed(Code::Offline, None);
        assert!(!flow.state(NOW).notice);
        flow.download(false).unwrap();
        flow.downloaded(600, "abc");
        let state = flow.state(NOW);
        assert_eq!((state.notice, state.on_close), (false, true));
        assert!(flow.installs_on_close(false));
    }

    #[test]
    fn turning_automatic_on_starts_the_download_and_off_goes_back_to_asking() {
        let mut flow = start(Kept::default());
        look(&mut flow, "1.0.1");
        assert_eq!(flow.set_automatic(true), Next::Download);
        flow.download(false).unwrap();
        flow.downloaded(600, "abc");
        assert!(flow.installs_on_close(false));
        flow.set_automatic(false);
        assert!(!flow.installs_on_close(false));
    }

    #[test]
    fn a_failed_look_is_silent_and_changes_nothing_already_found() {
        let mut flow = start(Kept::default());
        flow.look();
        flow.look_failed();
        let state = flow.state(NOW);
        assert_eq!((state.phase, state.error), (Phase::Failed, Some(Code::Offline)));
        assert!(!state.notice);
        assert_eq!(state.checked_at, None);
        look(&mut flow, "1.0.1");
        flow.look();
        flow.look_failed();
        assert_eq!(flow.state(NOW).phase, Phase::Available);
        let mut waiting = ready(Kept::default());
        waiting.look();
        assert_eq!(waiting.state(NOW).phase, Phase::Ready, "it stays ready while it looks");
        waiting.look_failed();
        assert_eq!(waiting.state(NOW).phase, Phase::Ready);
    }

    #[test]
    fn a_failed_download_can_be_tried_again_or_cancelled() {
        let mut flow = start(Kept::default());
        look(&mut flow, "1.0.1");
        flow.download(true).unwrap();
        flow.download_failed(Code::NoSpace, Some(1_300));
        let state = flow.state(NOW);
        assert_eq!((state.error, state.needed), (Some(Code::NoSpace), Some(1_300)));
        assert!(state.notice && state.offer.is_some());
        flow.download(true).unwrap();
        assert_eq!(flow.state(NOW).needed, None);
        flow.cancelled();
        assert_eq!(flow.state(NOW).phase, Phase::Available);
    }

    #[test]
    fn there_is_no_download_with_nothing_to_download() {
        let mut flow = start(Kept::default());
        assert!(flow.download(true).is_err());
        flow.look();
        flow.look_failed();
        assert!(flow.download(true).is_err());
    }

    #[test]
    fn not_now_lasts_a_week_or_until_a_newer_version() {
        let mut flow = start(Kept::default());
        look(&mut flow, "1.0.1");
        flow.not_now(NOW);
        assert!(!flow.state(NOW + WEEK - 1).notice);
        assert!(flow.state(NOW + WEEK).notice);
        assert!(flow.state(NOW - 1).notice, "a clock set back");
        look(&mut flow, "1.0.2");
        assert!(flow.state(NOW).notice);
        let mut again = start(Kept { hidden: flow.kept().hidden.clone(), ..Kept::default() });
        look(&mut again, "1.0.1");
        assert!(!again.state(NOW).notice, "kept at the next start");
    }

    #[test]
    fn a_withdrawn_version_asks_again_at_each_start() {
        let fields: Rollout = Rollout {
            withdrawn: vec!["1.0.0".into()],
            reasons: [("1.0.0".to_string(), "Films lost their music.".to_string())].into(),
            ..Rollout::default()
        };
        let mut flow = start(Kept::default());
        let replace = || Found { offer: Offer::Replace, ..found("0.9.0", &fields) };
        flow.look();
        flow.looked(replace(), NOW);
        let offer = flow.state(NOW).offer.unwrap();
        assert_eq!((offer.kind, offer.notes.as_str()), (Kind::Replacement, ""));
        assert_eq!(offer.reason, "Films lost their music.");
        flow.not_now(NOW);
        assert!(!flow.state(NOW).notice);
        let mut next = start(flow.kept().clone());
        next.look();
        next.looked(replace(), NOW);
        assert!(next.state(NOW).notice);
    }

    #[test]
    fn a_finished_download_is_kept_for_the_next_start() {
        let mut flow = ready(Kept::default());
        flow.install_on_close(true).unwrap();
        let mut next = start(flow.kept().clone());
        assert_eq!(next.state(NOW).phase, Phase::Idle);
        assert!(!next.installs_on_close(false), "not before it's checked");
        assert_eq!(look(&mut next, "1.0.1"), Next::CheckKept);
        assert_eq!(next.kept_checked(true), Next::Nothing);
        assert_eq!(next.state(NOW).phase, Phase::Ready);
        assert!(next.installs_on_close(false), "with the choice made before");
    }

    #[test]
    fn a_kept_download_that_is_spoiled_or_out_of_date_is_dropped() {
        let kept = ready(Kept::default()).kept().clone();
        let mut spoiled = start(kept.clone());
        look(&mut spoiled, "1.0.1");
        assert_eq!(spoiled.kept_checked(false), Next::Nothing);
        assert_eq!(spoiled.state(NOW).phase, Phase::Available);
        assert_eq!(spoiled.kept().finished, None);
        let mut old = start(kept);
        assert_eq!(look(&mut old, "1.0.2"), Next::Nothing);
        assert_eq!(old.kept().finished, None);
        assert_eq!(old.state(NOW).phase, Phase::Available);
    }

    #[test]
    fn another_copy_can_tell_that_an_install_is_starting() {
        let mut flow = ready(Kept::default());
        assert!(!flow.kept().installing("1.0.0"));
        flow.trying();
        assert!(flow.kept().installing("1.0.0"));
        assert!(!flow.kept().installing("1.0.1"), "the new version, opened by the installer");
        // The next start, on the old version, tells the person that it didn't finish.
        assert!(!start(flow.kept().clone()).kept().installing("1.0.0"));
        flow.install_failed();
        assert!(!flow.kept().installing("1.0.0"), "it didn't start");
    }

    /// A look that found a build with a small installer that fits this copy.
    fn look_small(flow: &mut Flow, version: &str) -> Next {
        assert!(flow.look());
        flow.looked(Found { small: Some(16), ..found(version, &Rollout::default()) }, NOW)
    }

    /// Which installer the offer is, and the size people see.
    fn takes(flow: &Flow) -> (bool, Option<u64>) {
        (flow.takes_small(), flow.state(NOW).offer.unwrap().bytes)
    }

    fn after_small(flow: &Flow) -> bool {
        flow.state(NOW).offer.unwrap().after_small
    }

    fn small_ready() -> Flow {
        let mut flow = start(Kept::default());
        look_small(&mut flow, "1.0.1");
        flow.download(true).unwrap();
        flow.downloaded(16, "abc");
        flow
    }

    #[test]
    fn a_small_installer_that_fits_is_the_one_offered() {
        let mut flow = start(Kept::default());
        look_small(&mut flow, "1.0.1");
        assert_eq!(takes(&flow), (true, Some(16)));
        look(&mut flow, "1.0.1");
        assert_eq!(takes(&flow), (false, Some(600)), "a kept file has gone since");
        assert!(!after_small(&flow), "it never failed");
    }

    #[test]
    fn after_a_small_one_that_did_not_finish_it_is_the_full_one() {
        let mut flow = small_ready();
        flow.trying();
        let mut next = start(flow.kept().clone());
        assert_eq!(next.state(NOW).error, Some(Code::InstallFailed));
        assert_eq!(look_small(&mut next, "1.0.1"), Next::Nothing, "not without being asked");
        let state = next.state(NOW);
        assert!(state.notice && state.error == Some(Code::InstallFailed));
        assert_eq!(takes(&next), (false, Some(600)));
        assert!(after_small(&next));
        let mut later = start(next.kept().clone());
        look_small(&mut later, "1.0.1");
        assert_eq!(takes(&later), (false, Some(600)), "at each start");
        look_small(&mut later, "1.0.2");
        assert_eq!(takes(&later), (true, Some(16)), "another build");
        assert!(!after_small(&later));
    }

    #[test]
    fn once_any_other_version_is_installed_a_small_one_may_be_tried_again() {
        let mut flow = small_ready();
        flow.trying();
        let mut failed = start(flow.kept().clone());
        look_small(&mut failed, "1.0.1");
        assert_eq!(failed.kept().small_failed.as_deref(), Some("1.0.1"));
        for (installed, by_the_app) in [("1.0.1", true), ("1.0.1", false), ("0.9.0", false)] {
            let mut flow = Flow::new("1.0.0", policy(), false, true, failed.kept().clone());
            if by_the_app {
                look_small(&mut flow, "1.0.1");
                flow.download(true).unwrap();
                flow.downloaded(600, "abc");
                flow.trying();
            }
            let next = Flow::new(installed, policy(), false, true, flow.kept().clone());
            assert_eq!(next.kept().small_failed, None, "{installed}");
        }
    }

    #[test]
    fn a_small_one_that_fails_while_the_app_is_open_gives_way_at_once() {
        let mut flow = start(Kept::default());
        look_small(&mut flow, "1.0.1");
        flow.download(true).unwrap();
        flow.download_failed(Code::Offline, None);
        assert_eq!(takes(&flow), (true, Some(16)), "the network's fault, not its own");
        flow.download(true).unwrap();
        flow.download_failed(Code::CheckFailed, None);
        assert_eq!(takes(&flow), (false, Some(600)));
        assert!(after_small(&flow));
        let mut flow = small_ready();
        flow.start_install(false).unwrap();
        assert!(flow.install_ended());
        assert_eq!(takes(&flow), (false, Some(600)), "Windows refused it");
        flow.download(true).unwrap();
    }

    #[test]
    fn windows_shutting_down_leaves_the_small_one_ready() {
        let mut flow = small_ready();
        flow.start_install(false).unwrap();
        flow.install_stopped();
        assert_eq!(flow.kept().small_failed, None);
        assert_eq!(takes(&flow), (true, Some(16)));
    }

    #[test]
    fn a_ready_small_one_that_no_longer_fits_is_let_go() {
        let mut flow = small_ready();
        look_small(&mut flow, "1.0.1");
        assert_eq!(flow.state(NOW).phase, Phase::Ready);
        look(&mut flow, "1.0.1");
        assert_eq!(flow.state(NOW).phase, Phase::Available);
        assert_eq!((flow.kept().finished.clone(), takes(&flow)), (None, (false, Some(600))));
    }

    #[test]
    fn one_install_at_a_time() {
        let mut flow = ready(Kept { on_close: true, ..Kept::default() });
        flow.install_on_close(true).unwrap();
        assert_eq!(flow.start_install(true), Err(Code::OtherCopy));
        flow.start_install(false).unwrap();
        assert_eq!(flow.start_install(false), Err(Code::Busy), "pressed twice");
        assert!(!flow.look(), "the build being installed stays the one found");
        assert_eq!(flow.kept().trying.as_ref().unwrap().tries, 1);
        // The window's X as it goes: the app waits for the one under way.
        assert_eq!(flow.at_exit(), AtExit::Wait);
        assert!(flow.install_ended());
        assert_eq!(flow.state(NOW).error, Some(Code::InstallFailed));
        assert!(!flow.install_ended(), "once");
        assert_eq!(flow.at_exit(), AtExit::Leave);
    }

    #[test]
    fn a_mac_that_has_updated_itself_does_not_again() {
        let mut flow = ready(Kept::default());
        flow.install_on_close(true).unwrap();
        flow.start_install(false).unwrap();
        flow.installed();
        assert!(!flow.install_ended());
        assert_eq!(flow.at_exit(), AtExit::Leave);
    }

    #[test]
    fn close_and_update_now_is_too_late_once_the_app_is_ending() {
        let mut flow = ready(Kept::default());
        assert_eq!(flow.at_exit(), AtExit::Leave);
        assert_eq!(flow.start_install(false), Err(Code::Busy));
        let mut flow = ready(Kept::default());
        flow.install_on_close(true).unwrap();
        assert_eq!(flow.at_exit(), AtExit::Install);
        assert_eq!(flow.start_install(false), Err(Code::Busy));
    }

    #[test]
    fn windows_shutting_down_is_not_a_try() {
        let mut flow = ready(Kept::default());
        flow.install_on_close(true).unwrap();
        flow.start_install(false).unwrap();
        flow.install_stopped();
        assert_eq!(flow.kept().trying, None);
        assert!(flow.kept().finished.is_some() && flow.kept().on_close);
        let next = start(flow.kept().clone());
        assert_eq!(next.state(NOW).error, None);
    }

    #[test]
    fn a_build_that_fails_its_check_is_fetched_twice_at_most() {
        let mut kept = by_itself();
        for next in [Next::Download, Next::Download, Next::Nothing] {
            let mut flow = start(kept);
            assert_eq!(flow.state(NOW).error, None, "not taken for an install");
            assert_eq!(look(&mut flow, "1.0.1"), next);
            if next == Next::Download {
                flow.download(false).unwrap();
                flow.download_failed(Code::CheckFailed, None);
            }
            kept = flow.kept().clone();
        }
        let mut flow = start(kept);
        assert_eq!(look(&mut flow, "1.0.2"), Next::Download, "another build");
    }

    #[test]
    fn a_download_that_is_no_use_once_updates_are_off_is_let_go() {
        let kept = ready(Kept::default()).kept().clone();
        assert!(start(kept.clone()).kept().finished.is_some());
        let off = UpdatePolicy { channel: UpdateChannel::Off, ..policy() };
        assert!(Flow::new("1.0.0", off, false, true, kept.clone()).kept().finished.is_none());
        assert!(Flow::new("1.0.0", policy(), false, false, kept).kept().finished.is_none());
    }

    #[test]
    fn a_download_that_began_during_the_check_of_a_kept_one_goes_on() {
        for good in [true, false] {
            let mut flow = start(ready(Kept::default()).kept().clone());
            assert_eq!(look(&mut flow, "1.0.1"), Next::CheckKept);
            flow.phase = Phase::Available;
            flow.download(true).unwrap();
            assert_eq!(flow.kept_checked(good), Next::Nothing);
            assert!(flow.downloading());
        }
    }

    #[test]
    fn it_looks_once_a_day_and_sooner_when_it_matters() {
        let mut flow = start(Kept::default());
        assert!(flow.look_is_due(NOW), "never looked");
        look(&mut flow, "1.0.1");
        assert!(!flow.look_is_due(NOW + BETWEEN_LOOKS - 1));
        assert!(flow.look_is_due(NOW + BETWEEN_LOOKS));
        assert!(!flow.look_is_due(NOW - 60), "a clock set back");
        assert!(flow.look_is_due(NOW - BETWEEN_LOOKS), "a clock that was far ahead");
        let next = |installed| Flow::new(installed, policy(), false, true, flow.kept().clone());
        assert!(!next("1.0.0").look_is_due(NOW + 60));
        assert!(next("1.0.1").look_is_due(NOW + 60), "just changed version");
        assert!(start(ready(Kept::default()).kept().clone()).look_is_due(NOW + 60), "one waits");
        let fields = Rollout { withdrawn: vec!["1.0.0".into()], ..Rollout::default() };
        flow.look();
        flow.looked(Found { offer: Offer::Stay, ..found("1.0.0", &fields) }, NOW);
        assert!(flow.look_is_due(NOW + 60), "withdrawn");
    }

    #[test]
    fn a_different_build_takes_the_place_of_one_that_was_ready() {
        let mut flow = ready(Kept::default());
        look(&mut flow, "1.0.1");
        assert_eq!(flow.state(NOW).phase, Phase::Ready);
        look(&mut flow, "1.0.2");
        assert_eq!(flow.state(NOW).phase, Phase::Available);
        flow.look();
        flow.looked(Found { offer: Offer::Stay, ..found("1.0.0", &Rollout::default()) }, NOW);
        assert_eq!(flow.state(NOW).phase, Phase::UpToDate);
    }

    #[test]
    fn an_install_that_worked_leaves_nothing_behind() {
        let mut flow = ready(by_itself());
        flow.trying();
        let next = Flow::new("1.0.1", policy(), false, true, flow.kept().clone());
        assert_eq!(next.state(NOW).phase, Phase::Idle);
        let left = Kept { checked_at: Some(NOW), checked_from: "1.0.0".into(), ..by_itself() };
        assert_eq!(next.kept(), &left);
    }

    #[test]
    fn an_install_that_did_not_finish_is_told_once_and_tried_twice() {
        let mut flow = ready(by_itself());
        flow.trying();
        let mut second = start(flow.kept().clone());
        let state = second.state(NOW);
        assert_eq!((state.phase, state.error), (Phase::Failed, Some(Code::InstallFailed)));
        assert!(state.notice && state.offer.is_none());
        assert_eq!(look(&mut second, "1.0.1"), Next::Download, "one more try");
        second.download(false).unwrap();
        second.downloaded(600, "abc");
        assert!(second.installs_on_close(false));
        second.trying();
        let mut third = start(second.kept().clone());
        assert_eq!(look(&mut third, "1.0.1"), Next::Nothing, "it stops by itself");
        assert!(third.state(NOW).offer.is_some());
        third.download(true).unwrap();
        third.downloaded(600, "abc");
        assert!(!third.installs_on_close(false));
        assert!(third.may_install_now(false, false).is_ok(), "the person still can");
        let fourth = start(third.kept().clone());
        assert_eq!(fourth.state(NOW).phase, Phase::Idle, "told once");
    }

    #[test]
    fn close_and_update_now_waits_for_files_and_other_copies() {
        assert_eq!(start(Kept::default()).may_install_now(false, false), Err(Code::Busy));
        let flow = ready(Kept::default());
        assert_eq!(flow.may_install_now(true, true), Err(Code::Busy));
        assert_eq!(flow.may_install_now(false, true), Err(Code::OtherCopy));
        assert_eq!(flow.may_install_now(false, false), Ok(()));
        assert_eq!(flow.state(NOW).phase, Phase::Ready);
    }

    #[test]
    fn who_looks_after_updates() {
        let with = |policy: UpdatePolicy, msi, can| Flow::new("1.0.0", policy, msi, can, by_itself());
        let msi = with(policy(), true, true);
        assert!(!msi.may_look(), "even for an administrator");
        assert_eq!(msi.state(NOW).managed_by, Some(Manager::Installer));
        assert!(!with(policy(), false, false).may_look());
        let off = UpdatePolicy { channel: UpdateChannel::Off, ..policy() };
        assert!(!with(off, false, true).may_look());
        let held = UpdatePolicy { pin: Some("1.0.1".into()), ..policy() };
        assert!(!with(held.clone(), false, false).may_look(), "it can't install");
        let mut held = Flow::new("1.0.0", held, false, true, Kept::default());
        assert_eq!(held.state(NOW).held_at.as_deref(), Some("1.0.1"));
        assert_eq!(look(&mut held, "1.0.1"), Next::Download);
        assert!(!held.state(NOW).notice);
        assert_eq!(held.set_automatic(true), Next::Nothing);
    }

    #[test]
    fn the_school_can_lock_automatic() {
        let locked = UpdatePolicy { automatic: Some(false), ..policy() };
        let mut flow = Flow::new("1.0.0", locked, false, true, by_itself());
        assert_eq!(look(&mut flow, "1.0.1"), Next::Nothing);
        assert_eq!(flow.set_automatic(true), Next::Nothing);
        let state = flow.state(NOW);
        assert_eq!((state.automatic, state.automatic_locked, state.notice), (false, true, true));
    }

    #[test]
    fn the_studio_gets_the_contracts_names() {
        let json = serde_json::to_value(ready(Kept::default()).state(NOW)).unwrap();
        assert_eq!(json["phase"], "ready");
        assert_eq!(json["checkedAt"], "2026-12-26T09:05:54Z");
        assert_eq!(json["offer"]["kind"], "newer");
        assert_eq!(json["managedBy"], serde_json::Value::Null);
        assert_eq!(serde_json::to_value(Code::NoSpace).unwrap(), Code::NoSpace.name());
        assert_eq!(serde_json::to_value(Phase::UpToDate).unwrap(), "upToDate");
    }

    #[test]
    fn what_is_kept_survives_a_file_from_another_version() {
        assert_eq!(serde_json::from_str::<Kept>("{}").unwrap(), Kept::default());
        let kept: Kept = serde_json::from_str(r#"{"automatic": true, "later": 1}"#).unwrap();
        assert!(kept.automatic);
    }

    #[test]
    fn dates_are_right_at_the_edges() {
        assert_eq!(iso(0), "1970-01-01T00:00:00Z");
        assert_eq!(iso(1_709_164_800), "2024-02-29T00:00:00Z");
        assert_eq!(iso(1_798_761_599), "2026-12-31T23:59:59Z");
        assert_eq!(iso(1_798_761_600), "2027-01-01T00:00:00Z");
    }
}
