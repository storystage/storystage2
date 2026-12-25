//! An update's file (spec 05 section 4.1). An update is more than 600 MB, and Tauri's updater
//! downloads into memory, which a 4 GB computer can't spare in a lesson. So this fetches to disk
//! in pieces, and opens the file so that Windows or macOS reads it from there as it's needed.
//!
//! Nothing here decides whether an update is genuine: that is the updater's signature check
//! (4.5), which the app's `updates` module runs on what `Package::open` gives.

use std::error::Error;
use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use futures_util::StreamExt;
use memmap2::Mmap;
use tokio::time::timeout;

pub type Failure = Box<dyn Error + Send + Sync>;

/// GitHub's own limit for one file in a release, so no real update is larger. It stops a host
/// that never ends its reply from filling the disk.
pub const LARGEST: u64 = 2 * 1024 * 1024 * 1024;

/// Which addresses a download may use, at the start and after every redirect.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Addresses {
    HttpsOnly,
    /// For the tests, whose server is on this computer.
    HttpToo,
}

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const SILENCE_TIMEOUT: Duration = Duration::from_secs(120);

/// Where a download is kept until all of it has arrived.
fn partial(path: &Path) -> PathBuf {
    let mut name = OsString::from(path);
    name.push(".part");
    PathBuf::from(name)
}

async fn fetch(url: &str, part: &Path, largest: u64, addresses: Addresses) -> Result<(), Failure> {
    // `reqwest` is built with no crypto provider of its own. Installing twice is harmless.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .https_only(addresses == Addresses::HttpsOnly)
        .build()?;
    let response = client.get(url).send().await?.error_for_status()?;
    if response.content_length().is_some_and(|length| length > largest) {
        return Err("the update is too large".into());
    }

    let mut file = File::create(part)?;
    let mut received = 0u64;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = timeout(SILENCE_TIMEOUT, stream.next()).await? {
        let chunk = chunk?;
        received += chunk.len() as u64;
        if received > largest {
            return Err("the update is too large".into());
        }
        file.write_all(&chunk)?;
    }
    file.sync_all()?;
    Ok(())
}

/// Downloads `url` to `path`, holding only the piece that has just arrived in memory. `path`
/// appears only once all of it is there. After a failure, nothing is left behind.
pub async fn download(url: &str, path: &Path, largest: u64, addresses: Addresses) -> Result<(), Failure> {
    let part = partial(path);
    let result = match fetch(url, &part, largest, addresses).await {
        Ok(()) => fs::rename(&part, path).map_err(Failure::from),
        Err(error) => Err(error),
    };
    if result.is_err() {
        let _ = fs::remove_file(&part);
    }
    result
}

/// Removes a download, whole or part. An update waits only for as long as the app is open, so
/// one found at the next start is left over from an install, or from a computer switched off.
pub fn clear(path: &Path) {
    let _ = fs::remove_file(path);
    let _ = fs::remove_file(partial(path));
}

/// A downloaded update, read from disk as it's needed.
pub struct Package {
    // Dropped before the file, which stays open so that Windows keeps others from writing to it.
    bytes: Mmap,
    _file: File,
}

impl Package {
    pub fn open(path: &Path) -> io::Result<Self> {
        let mut options = OpenOptions::new();
        options.read(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            const FILE_SHARE_READ: u32 = 1;
            options.share_mode(FILE_SHARE_READ);
        }
        let file = options.open(path)?;
        // SAFETY: the bytes would change under us only if something else wrote to the file. It's
        // in the app's own folder, `download` writes to another name, and Windows refuses any
        // writer while it's open. Anything else running as this user could replace the app
        // itself, so this gives it nothing new.
        let bytes = unsafe { Mmap::map(&file)? };
        Ok(Self { bytes, _file: file })
    }
}

impl AsRef<[u8]> for Package {
    fn as_ref(&self) -> &[u8] {
        &self.bytes
    }
}
