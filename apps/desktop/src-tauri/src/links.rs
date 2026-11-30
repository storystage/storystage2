//! About's credit links, opened in the system's browser (spec 05 section 7b; spec 07 section 9.6a).
//! Only a link that is exactly one of the shipped credits' opens (`storystage_classes::credit_links`),
//! read from the shipped `backstage.json` the first time one is asked for. The opener plugin is
//! used from Rust only: no window is given its permissions, so the webview can't open anything
//! itself.

use std::collections::BTreeSet;
use std::sync::OnceLock;
use storystage_classes::credit_links::{may_open, shipped_links};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

static LINKS: OnceLock<BTreeSet<String>> = OnceLock::new();

fn links(app: &AppHandle) -> &'static BTreeSet<String> {
    LINKS.get_or_init(|| shipped_links(&crate::backstage::read(app, "backstage.json").unwrap_or_default()))
}

/// Opens a shipped credit's link in the system's browser. `not_allowed` for any other link, and
/// `internal` if the system couldn't be asked to open it.
#[tauri::command]
pub async fn open_link(app: AppHandle, url: String) -> Result<(), &'static str> {
    if !may_open(&url, links(&app)) {
        return Err("not_allowed");
    }
    app.opener().open_url(url, None::<&str>).map_err(|_| "internal")
}
