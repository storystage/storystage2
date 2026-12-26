//! An update's download against a real local server (spec 05 section 4.1): it goes to disk, it's
//! there only once it's whole, and nothing is left behind otherwise.

use std::fs;
use std::future::{pending, ready};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use storystage_updates::{
    clear, clear_part, is_still, read_small, Addresses, Copies, Package, Stopped, Whole, LARGEST,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const BODY: &[u8] = b"a stand-in for an update";
const NOT_FOUND: &str = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
/// No length announced, so only the running count can stop a long reply.
const OK_NO_LENGTH: &str = "HTTP/1.1 200 OK\r\nconnection: close\r\n\r\n";

fn ok_with_length(length: usize) -> String {
    format!("HTTP/1.1 200 OK\r\ncontent-length: {length}\r\nconnection: close\r\n\r\n")
}

/// The download with nobody watching it, or cancelling.
async fn download(url: &str, path: &Path, largest: u64, addresses: Addresses) -> Result<Whole, Stopped> {
    storystage_updates::download(url, path, largest, addresses, |_| {}, pending()).await
}

/// A folder of its own in the temp folder, removed when the test ends.
struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let name = format!("storystage-updates-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
        let path = std::env::temp_dir().join(name);
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    fn update(&self) -> PathBuf {
        self.0.join("update-download")
    }

    /// What's in the folder, by name.
    fn left(&self) -> Vec<String> {
        let mut names: Vec<String> =
            fs::read_dir(&self.0).unwrap().map(|entry| entry.unwrap().file_name().into_string().unwrap()).collect();
        names.sort();
        names
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// A server that answers every request with `head`, then `body`, then closes.
async fn serve(head: &str, body: &[u8]) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/update", listener.local_addr().unwrap());
    let reply = [head.as_bytes(), body].concat();
    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let mut request = [0u8; 4096];
            let _ = socket.read(&mut request).await;
            let _ = socket.write_all(&reply).await;
            let _ = socket.shutdown().await;
        }
    });
    url
}

/// The same, but it never ends its reply.
async fn serve_slowly(head: &str, body: &[u8]) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/update", listener.local_addr().unwrap());
    let reply = [head.as_bytes(), body].concat();
    tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = [0u8; 4096];
        let _ = socket.read(&mut request).await;
        let _ = socket.write_all(&reply).await;
        pending::<()>().await;
    });
    url
}

#[tokio::test]
async fn an_update_goes_to_disk_and_reads_back_the_same() {
    // Larger than one piece of a reply, so the pieces have to join up.
    let body: Vec<u8> = (0..3_000_000u32).map(|n| (n % 251) as u8).collect();
    let url = serve(&ok_with_length(body.len()), &body).await;
    let dir = TempDir::new();
    let mut heard = Vec::new();
    let hear = |bytes| heard.push(bytes);
    let whole =
        storystage_updates::download(&url, &dir.update(), LARGEST, Addresses::HttpToo, hear, pending())
            .await
            .unwrap();
    assert_eq!(dir.left(), ["update-download"]);
    let package = Package::open(&dir.update()).unwrap();
    assert!(package.as_ref() == body.as_slice());
    assert_eq!(whole.bytes, 3_000_000);
    assert_eq!(heard.last(), Some(&3_000_000));
    assert!(heard.is_sorted());
}

#[tokio::test]
async fn a_finished_download_is_known_again_and_a_changed_one_is_not() {
    let url = serve(&ok_with_length(BODY.len()), BODY).await;
    let dir = TempDir::new();
    let whole = download(&url, &dir.update(), LARGEST, Addresses::HttpToo).await.unwrap();
    // From Node's crypto, so this isn't the code checking itself.
    assert_eq!(whole.sha256, "0653977f2719e611d69f271701074d7e95aded0ef80dada3924b1e7e9f309c1a");
    assert!(is_still(&dir.update(), &whole));
    let mut changed = BODY.to_vec();
    changed[0] ^= 1;
    fs::write(dir.update(), &changed).unwrap();
    assert!(!is_still(&dir.update(), &whole), "the same length, one bit changed");
    fs::write(dir.update(), &BODY[1..]).unwrap();
    assert!(!is_still(&dir.update(), &whole), "shorter");
    clear(&dir.update());
    assert!(!is_still(&dir.update(), &whole), "gone");
}

#[tokio::test]
async fn cancel_stops_a_download_half_way_and_leaves_nothing() {
    // It says more is coming, and then sends no more.
    let url = serve_slowly(&ok_with_length(BODY.len() * 2), BODY).await;
    let dir = TempDir::new();
    let (tell, told) = tokio::sync::oneshot::channel::<()>();
    let mut tell = Some(tell);
    let hear = |bytes| {
        assert_eq!(bytes, BODY.len() as u64);
        let _ = tell.take().unwrap().send(());
    };
    let cancel = async move { told.await.unwrap() };
    let ended =
        storystage_updates::download(&url, &dir.update(), LARGEST, Addresses::HttpToo, hear, cancel).await;
    assert!(matches!(ended, Err(Stopped::Cancelled)), "{ended:?}");
    assert!(dir.left().is_empty(), "{:?}", dir.left());
}

#[tokio::test]
async fn a_download_cancelled_before_it_starts_leaves_nothing() {
    let url = serve(&ok_with_length(BODY.len()), BODY).await;
    let dir = TempDir::new();
    let ended =
        storystage_updates::download(&url, &dir.update(), LARGEST, Addresses::HttpToo, |_| {}, ready(()))
            .await;
    assert!(matches!(ended, Err(Stopped::Cancelled)));
    assert!(dir.left().is_empty());
}

#[tokio::test]
async fn two_copies_never_write_the_same_file() {
    let url = serve(&ok_with_length(BODY.len()), BODY).await;
    let dir = TempDir::new();
    let part = dir.0.join("update-download.part");
    fs::write(&part, "another copy's").unwrap();
    let theirs = fs::OpenOptions::new().write(true).open(&part).unwrap();
    theirs.try_lock().unwrap();
    let ended = download(&url, &dir.update(), LARGEST, Addresses::HttpToo).await;
    assert!(matches!(ended, Err(Stopped::InUse)), "{ended:?}");
    drop(theirs);
    assert_eq!(fs::read_to_string(&part).unwrap(), "another copy's");
    download(&url, &dir.update(), LARGEST, Addresses::HttpToo).await.unwrap();
}

/// A copy of the app that has said it's open.
fn a_copy(path: &Path) -> Copies {
    let copy = Copies::new(path).unwrap();
    assert!(copy.say_open().unwrap());
    copy
}

#[test]
fn only_the_last_copy_may_install() {
    let dir = TempDir::new();
    let path = dir.0.join("open");
    let first = a_copy(&path);
    let second = a_copy(&path);
    assert!(first.only().is_none());
    assert!(second.only().is_none(), "asking didn't let go of the first one's");
    drop(second);
    let alone = first.only().unwrap();
    let third = Copies::new(&path).unwrap();
    assert!(!third.say_open().unwrap(), "none may open as it installs");
    assert!(third.only().is_none());
    drop(alone);
    assert!(third.say_open().unwrap(), "the installer didn't start");
    assert!(third.only().is_none(), "the first has its share back");
}

#[test]
fn copies_that_ask_together_all_keep_their_share() {
    let dir = TempDir::new();
    let path = dir.0.join("open");
    let (first, second) = (a_copy(&path), a_copy(&path));
    std::thread::scope(|scope| {
        for copy in [&first, &second] {
            scope.spawn(move || (0..500).for_each(|_| assert!(copy.only().is_none())));
        }
    });
    let third = a_copy(&path);
    drop(first);
    assert!(third.only().is_none(), "the second lost its share");
    let first = a_copy(&path);
    drop(second);
    assert!(third.only().is_none(), "the first lost its share");
    drop(first);
    assert!(third.only().is_some());
}

#[tokio::test]
async fn a_new_download_takes_the_place_of_an_old_one() {
    let url = serve(&ok_with_length(BODY.len()), BODY).await;
    let dir = TempDir::new();
    fs::write(dir.update(), b"an older update, which is longer than the new one").unwrap();
    download(&url, &dir.update(), LARGEST, Addresses::HttpToo).await.unwrap();
    assert_eq!(Package::open(&dir.update()).unwrap().as_ref(), BODY);
}

#[tokio::test]
async fn a_failed_download_leaves_nothing_behind() {
    let whole = ok_with_length(BODY.len());
    let cut_short = ok_with_length(BODY.len() + 1);
    let limit = BODY.len() as u64 - 1;
    for (head, largest, why) in [
        (NOT_FOUND, LARGEST, "not there"),
        (cut_short.as_str(), LARGEST, "cut short"),
        (whole.as_str(), limit, "says it's too large"),
        (OK_NO_LENGTH, limit, "too large without saying so"),
    ] {
        let url = serve(head, BODY).await;
        let dir = TempDir::new();
        assert!(download(&url, &dir.update(), largest, Addresses::HttpToo).await.is_err(), "{why}");
        assert!(dir.left().is_empty(), "{why}: {:?}", dir.left());
    }
}

/// The same server and update as the tests that pass, so only the address is wrong.
#[tokio::test]
async fn an_address_that_is_not_https_is_refused() {
    let url = serve(&ok_with_length(BODY.len()), BODY).await;
    let dir = TempDir::new();
    assert!(download(&url, &dir.update(), LARGEST, Addresses::HttpsOnly).await.is_err());
    assert!(dir.left().is_empty(), "{:?}", dir.left());
}

#[tokio::test]
async fn a_manifest_is_small_whole_and_soon() {
    const SOON: Duration = Duration::from_millis(500);
    let url = serve(&ok_with_length(5), b"hello").await;
    assert_eq!(read_small(&url, 5, SOON, Addresses::HttpToo).await.unwrap(), b"hello");
    assert!(read_small(&url, 4, SOON, Addresses::HttpToo).await.is_err(), "too large");
    assert!(read_small(&url, 5, SOON, Addresses::HttpsOnly).await.is_err(), "not https");
    let half = serve_slowly(&ok_with_length(10), b"hello").await;
    assert!(read_small(&half, 10, SOON, Addresses::HttpToo).await.is_err(), "never ends");
    let silent = serve_slowly("", b"").await;
    assert!(read_small(&silent, 10, SOON, Addresses::HttpToo).await.is_err(), "never answers");
    let missing = serve("HTTP/1.1 404 Not Found\r\ncontent-length: 5\r\n\r\n", b"hello").await;
    assert!(read_small(&missing, 10, SOON, Addresses::HttpToo).await.is_err());
}

#[test]
fn a_setup_program_is_told_from_an_msi() {
    let dir = TempDir::new();
    let msi = "not the first two letters of a program";
    for (first, program) in [("MZ and more", true), (msi, false), ("M", false)] {
        fs::write(dir.update(), first).unwrap();
        assert_eq!(Package::open(&dir.update()).unwrap().is_program(), program);
    }
}

#[test]
fn clearing_removes_a_download_whole_or_part() {
    let dir = TempDir::new();
    clear(&dir.update());
    fs::write(dir.update(), BODY).unwrap();
    fs::write(dir.0.join("update-download.part"), BODY).unwrap();
    fs::write(dir.0.join("update-bucket"), "7").unwrap();
    clear_part(&dir.update());
    assert_eq!(dir.left(), ["update-bucket", "update-download"]);
    clear(&dir.update());
    assert_eq!(dir.left(), ["update-bucket"]);
}

#[test]
fn a_missing_update_does_not_open() {
    assert!(Package::open(&TempDir::new().update()).is_err());
}

/// So the bytes the signature was checked on are the ones that get installed.
#[cfg(windows)]
#[test]
fn nothing_can_write_to_an_open_update() {
    let dir = TempDir::new();
    fs::write(dir.update(), BODY).unwrap();
    let package = Package::open(&dir.update()).unwrap();
    assert!(fs::write(dir.update(), b"changed").is_err());
    assert_eq!(package.as_ref(), BODY);
    drop(package);
    fs::write(dir.update(), b"changed").unwrap();
}
