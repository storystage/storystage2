//! An update's download against a real local server (spec 05 section 4.1): it goes to disk, it's
//! there only once it's whole, and nothing is left behind otherwise.

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

use storystage_updates::{clear, download, Addresses, Package, LARGEST};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const BODY: &[u8] = b"a stand-in for an update";
const NOT_FOUND: &str = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
/// No length announced, so only the running count can stop a long reply.
const OK_NO_LENGTH: &str = "HTTP/1.1 200 OK\r\nconnection: close\r\n\r\n";

fn ok_with_length(length: usize) -> String {
    format!("HTTP/1.1 200 OK\r\ncontent-length: {length}\r\nconnection: close\r\n\r\n")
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

#[tokio::test]
async fn an_update_goes_to_disk_and_reads_back_the_same() {
    // Larger than one piece of a reply, so the pieces have to join up.
    let body: Vec<u8> = (0..3_000_000u32).map(|n| (n % 251) as u8).collect();
    let url = serve(&ok_with_length(body.len()), &body).await;
    let dir = TempDir::new();
    download(&url, &dir.update(), LARGEST, Addresses::HttpToo).await.unwrap();
    assert_eq!(dir.left(), ["update-download"]);
    let package = Package::open(&dir.update()).unwrap();
    assert!(package.as_ref() == body.as_slice());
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

#[test]
fn clearing_removes_a_download_whole_or_part() {
    let dir = TempDir::new();
    clear(&dir.update());
    fs::write(dir.update(), BODY).unwrap();
    fs::write(dir.0.join("update-download.part"), BODY).unwrap();
    fs::write(dir.0.join("update-bucket"), "7").unwrap();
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
