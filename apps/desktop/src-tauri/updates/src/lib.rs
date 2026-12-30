//! An update's file, and what the computer has to say about it (spec 05 section 4.1). An update is
//! more than 600 MB, and Tauri's updater downloads into memory, which a 4 GB computer can't spare
//! in a lesson. So this fetches to disk in pieces, and opens the file so that Windows or macOS
//! reads it from there as it's needed.
//!
//! Nothing here decides whether an update is genuine: that is the updater's signature check
//! (4.5), which the app's `updates` module runs on what `Package::open` gives.

mod computer;
mod copies;
mod kept;

use std::error::Error;
use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::future::Future;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::pin::pin;
use std::time::Duration;

use futures_util::future::{select, Either};
use futures_util::StreamExt;
use memmap2::Mmap;
use reqwest::Response;
use sha2::{Digest, Sha256};
use tokio::time::timeout;

pub use computer::{clear_installer_copies, free_space, installer_is_running, metered};
pub use copies::{Alone, Copies};
pub use kept::KeptFiles;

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

/// Why a download isn't there.
#[derive(Debug)]
pub enum Stopped {
    /// Someone chose Cancel.
    Cancelled,
    /// The disk filled up on the way.
    Full,
    /// Another copy of the app is downloading to the same file.
    InUse,
    /// The connection stopped, or gave something that can't be an update.
    Failed(Failure),
}

impl From<reqwest::Error> for Stopped {
    fn from(error: reqwest::Error) -> Self {
        Self::Failed(error.into())
    }
}

impl From<io::Error> for Stopped {
    fn from(error: io::Error) -> Self {
        if error.kind() == io::ErrorKind::StorageFull {
            Self::Full
        } else {
            Self::Failed(error.into())
        }
    }
}

/// A whole download: enough to know at the next start that it's still the same file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Whole {
    pub bytes: u64,
    /// In lower-case hexadecimal.
    pub sha256: String,
}

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const SILENCE_TIMEOUT: Duration = Duration::from_secs(120);

/// Where a download is kept until all of it has arrived.
fn partial(path: &Path) -> PathBuf {
    let mut name = OsString::from(path);
    name.push(".part");
    PathBuf::from(name)
}

fn hex(hash: Sha256) -> String {
    hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Asks for `url`, and gives the answer once it has begun to arrive.
async fn ask(url: &str, addresses: Addresses) -> Result<Response, Failure> {
    // `reqwest` is built with no crypto provider of its own. Installing twice is harmless.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .https_only(addresses == Addresses::HttpsOnly)
        .build()?;
    Ok(timeout(SILENCE_TIMEOUT, client.get(url).send()).await??.error_for_status()?)
}

/// Reads a small file, such as a manifest, into memory: at most `largest` bytes, all of it
/// `within` that time.
pub async fn read_small(
    url: &str,
    largest: usize,
    within: Duration,
    addresses: Addresses,
) -> Result<Vec<u8>, Failure> {
    let reading = async {
        let mut stream = ask(url, addresses).await?.bytes_stream();
        let mut bytes = Vec::new();
        while let Some(chunk) = stream.next().await {
            bytes.extend_from_slice(&chunk?);
            if bytes.len() > largest {
                return Err("the file is too large".into());
            }
        }
        Ok::<Vec<u8>, Failure>(bytes)
    };
    timeout(within, reading).await?
}

async fn fetch(
    url: &str,
    mut file: File,
    largest: u64,
    addresses: Addresses,
    mut progress: impl FnMut(u64),
) -> Result<Whole, Stopped> {
    let response = ask(url, addresses).await.map_err(Stopped::Failed)?;
    let too_large = || Stopped::Failed("the update is too large".into());
    if response.content_length().is_some_and(|length| length > largest) {
        return Err(too_large());
    }

    let mut hash = Sha256::new();
    let mut received = 0u64;
    let mut stream = response.bytes_stream();
    while let Some(chunk) =
        timeout(SILENCE_TIMEOUT, stream.next()).await.map_err(|error| Stopped::Failed(error.into()))?
    {
        let chunk = chunk?;
        received += chunk.len() as u64;
        if received > largest {
            return Err(too_large());
        }
        file.write_all(&chunk)?;
        hash.update(&chunk);
        progress(received);
    }
    file.sync_all()?;
    Ok(Whole { bytes: received, sha256: hex(hash) })
}

/// Opens the part file for this copy of the app alone. Another copy's is left as it is.
fn open_part(part: &Path) -> Result<File, Stopped> {
    let file = OpenOptions::new().write(true).create(true).truncate(false).open(part)?;
    if file.try_lock().is_err() {
        return Err(Stopped::InUse);
    }
    file.set_len(0)?;
    Ok(file)
}

/// Downloads `url` to `path`, holding only the piece that has just arrived in memory. `path`
/// appears only once all of it is there. After a failure, or once `cancel` is ready, nothing is
/// left behind. `progress` hears how many bytes have arrived, after each piece.
pub async fn download(
    url: &str,
    path: &Path,
    largest: u64,
    addresses: Addresses,
    progress: impl FnMut(u64),
    cancel: impl Future<Output = ()>,
) -> Result<Whole, Stopped> {
    let part = partial(path);
    let file = open_part(&part)?;
    let ended = {
        let fetching = pin!(fetch(url, file, largest, addresses, progress));
        let cancel = pin!(cancel);
        let first = select(cancel, fetching).await;
        match first {
            Either::Left(((), _)) => Err(Stopped::Cancelled),
            Either::Right((whole, _)) => whole,
        }
    };
    // The file is closed by now, whichever came first.
    let result = ended.and_then(|whole| {
        fs::rename(&part, path)?;
        Ok(whole)
    });
    if result.is_err() {
        let _ = fs::remove_file(&part);
    }
    result
}

/// Whether the file at `path` is still the download that was `whole`.
pub fn is_still(path: &Path, whole: &Whole) -> bool {
    let same = || -> io::Result<bool> {
        let mut file = File::open(path)?;
        if file.metadata()?.len() != whole.bytes {
            return Ok(false);
        }
        let mut hash = Sha256::new();
        let mut piece = vec![0u8; 1024 * 1024];
        loop {
            let read = file.read(&mut piece)?;
            if read == 0 {
                return Ok(hex(hash) == whole.sha256);
            }
            hash.update(&piece[..read]);
        }
    };
    same().unwrap_or(false)
}

/// Removes a download, whole or part.
pub fn clear(path: &Path) {
    let _ = fs::remove_file(path);
    clear_part(path);
}

/// Removes only what a computer switched off half-way through a download left.
pub fn clear_part(path: &Path) {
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

    /// Whether this is a Windows program, as the setup .exe is and the .msi isn't.
    pub fn is_program(&self) -> bool {
        self.bytes.starts_with(b"MZ")
    }
}

impl AsRef<[u8]> for Package {
    fn as_ref(&self) -> &[u8] {
        &self.bytes
    }
}
