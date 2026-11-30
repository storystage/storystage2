//! About's credit links, opened in the system's browser (spec 05 section 7b; spec 07 section 9.6a).
//! Only a link that is exactly one of the shipped credits' opens (`storystage_classes::credit_links`),
//! read from the shipped `backstage.json` the first time one is asked for. The opener plugin is
//! used from Rust only: no window is given its permissions, so the webview can't open anything
//! itself.
//!
//! The main window is built here (`main_window`), not by Tauri from `tauri.conf.json`, so that on
//! desktop a link that asks for a new window (`target="_blank"` reached without the studio's
//! click handler, a middle-click, `window.open`) also comes here: a shipped credit's link opens in
//! the system's browser, and no new window is ever opened.

use std::collections::BTreeSet;
use std::sync::OnceLock;
use storystage_classes::credit_links::{may_open, shipped_links};
use tauri::{App, AppHandle, WebviewWindowBuilder};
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

/// Builds the `main` window from its entry in `tauri.conf.json` (`"create": false`), as Tauri
/// would, with one change on desktop: a request for a new window is always denied, and if its
/// link is a shipped credit's, the link opens in the system's browser. Android and iOS don't
/// open new windows from the webview, and Tauri has no handler for them there.
pub fn main_window(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let windows = &app.config().app.windows;
    let config = windows.iter().find(|w| w.label == "main").ok_or("tauri.conf.json has no main window")?;
    let builder = WebviewWindowBuilder::from_config(app.handle(), config)?;
    #[cfg(desktop)]
    let builder = {
        let app = app.handle().clone();
        builder.on_new_window(move |url, _features| {
            // Off the webview's thread: the first check reads `backstage.json`.
            let app = app.clone();
            let url = url.to_string();
            std::thread::spawn(move || {
                if may_open(&url, links(&app)) {
                    let _ = app.opener().open_url(url, None::<&str>);
                }
            });
            tauri::webview::NewWindowResponse::Deny
        })
    };
    builder.build()?;
    Ok(())
}
