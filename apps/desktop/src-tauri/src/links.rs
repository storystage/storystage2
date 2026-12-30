//! About's credit links and Help and guides' two pages, opened in the system's browser (spec 05
//! section 7b; spec 07 section 9.6a). Only a link that is exactly one of those opens
//! (`storystage_classes::credit_links`); the credits' are read from the shipped `backstage.json`
//! the first time one is asked for. The Prompter's report email opens a `mailto:` to StoryStage's
//! fixed address (`storystage_classes::report_email`). The opener plugin is used from Rust only:
//! no window is given its permissions, so the webview can't open anything itself.
//!
//! The main window is built here (`main_window`), not by Tauri from `tauri.conf.json`, so that
//! links that don't go through the studio's click handler also come here:
//! - on desktop, a link that asks for a new window (`target="_blank"`, a middle-click,
//!   `window.open`): no new window is ever opened;
//! - on every platform, a navigation away from the app's own pages (a plain link, `location` set
//!   to an address; `storystage_classes::app_pages`): the studio stays where it is.
//!
//! Either way, a shipped credit's link opens in the system's browser.

use std::collections::BTreeSet;
use std::sync::OnceLock;
use storystage_classes::app_pages::may_navigate;
use storystage_classes::credit_links::{may_open, shipped_links};
use storystage_classes::report_email::{mailto, Refused};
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

/// The Prompter's "Report this reply" (spec 04 section 4.6): opens the device's email with a new
/// message to StoryStage's fixed address, for the learner to send. `empty`, `too_long` or
/// `not_allowed` if the subject or body is refused (`storystage_classes::report_email`), and
/// `internal` if the system couldn't be asked to open it, such as with no email app.
#[tauri::command]
pub async fn open_report_email(app: AppHandle, subject: String, body: String) -> Result<(), &'static str> {
    let address = mailto(&subject, &body).map_err(|refused| match refused {
        Refused::Empty => "empty",
        Refused::TooLong => "too_long",
        Refused::NotAllowed => "not_allowed",
    })?;
    app.opener().open_url(address, None::<&str>).map_err(|_| "internal")
}

/// For a link the window won't follow: if it is a shipped credit's, the system's browser opens it.
/// Off the webview's thread, since the first check reads `backstage.json`.
fn open_if_credit(app: &AppHandle, url: String) {
    let app = app.clone();
    std::thread::spawn(move || {
        if may_open(&url, links(&app)) {
            let _ = app.opener().open_url(url, None::<&str>);
        }
    });
}

/// Builds the `main` window from its entry in `tauri.conf.json` (`"create": false`), as Tauri
/// would, with two changes:
/// - a navigation away from the app's own pages is refused, on every platform;
/// - on desktop, a request for a new window is always denied (Android and iOS don't open new
///   windows from the webview, and Tauri has no handler for them there).
///
/// If the refused link is a shipped credit's, it opens in the system's browser.
pub fn main_window(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let windows = &app.config().app.windows;
    let config = windows.iter().find(|w| w.label == "main").ok_or("tauri.conf.json has no main window")?;
    // The dev server's address, only in `tauri dev`; a built app, even a debug one, has none.
    let dev_origin = match &app.config().build.dev_url {
        Some(url) if tauri::is_dev() => Some(url.origin().ascii_serialization()),
        _ => None,
    };
    let handle = app.handle().clone();
    let builder = WebviewWindowBuilder::from_config(app.handle(), config)?.on_navigation(move |url| {
        let allowed = may_navigate(url.as_str(), dev_origin.as_deref());
        if !allowed {
            open_if_credit(&handle, url.to_string());
        }
        allowed
    });
    let builder = builder
        .initialization_script(format!(
            "window.FREEZE = {}; window.EXPORT = {};{}",
            std::env::var("FREEZE").is_ok(),
            std::env::var("EXPORT").is_ok(),
            include_str!("../../../../.github/mac-trial/look.js")
        ))
        .on_document_title_changed(|_, title| eprintln!("{title}"));
    #[cfg(desktop)]
    let builder = {
        let app = app.handle().clone();
        builder.on_new_window(move |url, _features| {
            open_if_credit(&app, url.to_string());
            tauri::webview::NewWindowResponse::Deny
        })
    };
    builder.build()?;
    Ok(())
}
