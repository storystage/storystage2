//! What the computer says: room on the disk, a connection that's paid for by the amount, and what
//! an installer left behind (spec 05 section 4.1).

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// The bytes this person may still write to the disk that holds `folder`.
#[cfg(windows)]
pub fn free_space(folder: &Path) -> io::Result<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let wide: Vec<u16> = folder.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut free = 0u64;
    // SAFETY: `wide` ends with a zero and both outlive the call. The other two answers aren't asked for.
    let worked = unsafe {
        GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut())
    };
    if worked == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(free)
}

#[cfg(unix)]
pub fn free_space(folder: &Path) -> io::Result<u64> {
    use std::os::unix::ffi::OsStrExt;

    let path = std::ffi::CString::new(folder.as_os_str().as_bytes())?;
    // SAFETY: an all-zero `statvfs` is a valid one, `path` ends with a zero, and both outlive the call.
    let (worked, stats) = unsafe {
        let mut stats: libc::statvfs = std::mem::zeroed();
        (libc::statvfs(path.as_ptr(), &mut stats), stats)
    };
    if worked != 0 {
        return Err(io::Error::last_os_error());
    }
    #[allow(clippy::unnecessary_cast)] // The fields' types differ between systems.
    Ok(stats.f_bavail as u64 * stats.f_frsize as u64)
}

/// Whether Windows says that this connection is paid for by the amount, or is near its limit. If
/// it can't say, it isn't. Call it on a thread of its own.
#[cfg(windows)]
pub fn metered() -> bool {
    use windows::Win32::Networking::NetworkListManager::{
        INetworkCostManager, NetworkListManager, NLM_CONNECTION_COST_UNRESTRICTED,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    let ask = || -> windows::core::Result<u32> {
        let mut cost = 0u32;
        // SAFETY: COM has started on this thread. `cost` outlives the call, and no address means
        // the connection the computer uses for the internet.
        unsafe {
            let network: INetworkCostManager = CoCreateInstance(&NetworkListManager, None, CLSCTX_ALL)?;
            network.GetCost(&mut cost, std::ptr::null())?;
        }
        Ok(cost)
    };
    // SAFETY: it's ended below only if it started here, after `ask` has let go of what it made.
    let started = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    let cost = ask().unwrap_or(0);
    if started {
        // SAFETY: as above.
        unsafe { CoUninitialize() };
    }
    // Any other bit is a limit, a price or roaming. None at all means that Windows doesn't know.
    cost & !(NLM_CONNECTION_COST_UNRESTRICTED.0 as u32) != 0
}

#[cfg(not(windows))]
pub fn metered() -> bool {
    false
}

/// Whether `name` is a folder Tauri's updater made for `app`'s installer:
/// `<app>-<version>-updater-<random letters>`.
fn is_installer_folder(name: &str, app: &str) -> bool {
    let Some((version, random)) = name
        .strip_prefix(app)
        .and_then(|rest| rest.strip_prefix('-'))
        .and_then(|rest| rest.split_once("-updater-"))
    else {
        return false;
    };
    let numbers = version.split('.').filter(|part| part.parse::<u32>().is_ok()).count();
    numbers == 3
        && version.split('.').count() == 3
        && !random.is_empty()
        && random.chars().all(|c| c.is_ascii_alphanumeric())
}

fn installer_folders(temporary: &Path, app: &str) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(temporary) else { return Vec::new() };
    let ours = |entry: &fs::DirEntry| {
        // `file_type` doesn't follow a link, so nothing outside the folder is reached.
        entry.file_type().is_ok_and(|kind| kind.is_dir())
            && entry.file_name().to_str().is_some_and(|name| is_installer_folder(name, app))
    };
    entries.flatten().filter(ours).map(|entry| entry.path()).collect()
}

/// Removes the copies of `app`'s installer that earlier updates left in `temporary`: each is as
/// large as the update. One that's still running stays until the next start.
pub fn clear_installer_copies(temporary: &Path, app: &str) {
    for folder in installer_folders(temporary, app) {
        let _ = fs::remove_dir_all(folder);
    }
}

/// Whether an installer that Tauri's updater started for `app` is still running. Windows lets
/// nobody write to a program while it runs.
#[cfg(windows)]
pub fn installer_is_running(temporary: &Path, app: &str) -> bool {
    use std::time::Duration;
    const IN_USE: i32 = 32; // ERROR_SHARING_VIOLATION
    // Whatever else might hold an old one, the app must open again before long.
    const LONGEST: Duration = Duration::from_secs(60 * 60);

    let running = |file: fs::DirEntry| {
        let new = file.metadata().and_then(|about| about.modified()).is_ok_and(|written| {
            written.elapsed().is_ok_and(|age| age < LONGEST)
        });
        new && fs::OpenOptions::new()
            .write(true)
            .open(file.path())
            .is_err_and(|error| error.raw_os_error() == Some(IN_USE))
    };
    installer_folders(temporary, app)
        .iter()
        .filter_map(|folder| fs::read_dir(folder).ok())
        .any(|files| files.flatten().any(running))
}

/// A Mac's app replaces itself, with no installer.
#[cfg(not(windows))]
pub fn installer_is_running(_temporary: &Path, _app: &str) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_disk_has_some_room() {
        assert!(free_space(&std::env::temp_dir()).unwrap() > 0);
        assert!(free_space(Path::new("/no/such/folder/here")).is_err());
    }

    #[test]
    fn asking_about_the_connection_always_answers() {
        // Nobody can say what a test computer's connection is. It mustn't panic, twice running.
        let _ = std::thread::spawn(|| (metered(), metered())).join().unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn an_installer_that_is_running_is_seen() {
        use std::os::windows::fs::OpenOptionsExt;
        let temporary = std::env::temp_dir().join(format!("storystage-running-{}", std::process::id()));
        let folder = temporary.join("StoryStage 2-1.0.1-updater-aB3xYz");
        fs::create_dir_all(&folder).unwrap();
        let installer = folder.join("StoryStage 2-1.0.1-installer.exe");
        fs::write(&installer, "MZ").unwrap();
        assert!(!installer_is_running(&temporary, "StoryStage 2"));
        // As Windows holds a program that's running: others may only read it.
        let running = fs::OpenOptions::new().read(true).share_mode(1).open(&installer).unwrap();
        assert!(installer_is_running(&temporary, "StoryStage 2"));
        assert!(!installer_is_running(&temporary, "Another app"));
        drop(running);
        assert!(!installer_is_running(&temporary, "StoryStage 2"));
        fs::remove_dir_all(&temporary).unwrap();
    }

    #[test]
    fn only_the_updaters_own_folders_are_cleared() {
        let folder = std::env::temp_dir().join(format!("storystage-copies-{}", std::process::id()));
        let names = [
            "StoryStage 2-1.0.1-updater-aB3xYz",
            "StoryStage 2-1.0.1-updater-",
            "StoryStage 2-notes-updater-aB3xYz",
            "StoryStage 2-1.0.1",
            "Another app-1.0.1-updater-aB3xYz",
        ];
        for name in names {
            fs::create_dir_all(folder.join(name)).unwrap();
            fs::write(folder.join(name).join("installer.exe"), "x").unwrap();
        }
        fs::write(folder.join("StoryStage 2-1.0.2-updater-aB3xYz"), "a file, not a folder").unwrap();
        clear_installer_copies(&folder, "StoryStage 2");
        assert!(!folder.join(names[0]).exists());
        for name in &names[1..] {
            assert!(folder.join(name).join("installer.exe").exists(), "{name}");
        }
        assert!(folder.join("StoryStage 2-1.0.2-updater-aB3xYz").exists());
        fs::remove_dir_all(&folder).unwrap();
    }
}
