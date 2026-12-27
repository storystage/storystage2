//! The Mac's menu bar: Tauri's own, but with a Quit that closes the window, so the film is saved
//! first (closing.rs, spec 05 section 6.7). The system's own Quit item ends the app at once.
//!
//! Quit in the Dock, and shutting down, don't come this way: macOS ends the app itself.

use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind};
use tauri::{AppHandle, Manager, Wry};

const QUIT: &str = "quit";

pub fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    // The first menu is the app's, and Quit is last in it.
    if let Some(MenuItemKind::Submenu(first)) = menu.items()?.first() {
        first.remove_at(first.items()?.len() - 1)?;
        let name = format!("Quit {}", app.package_info().name);
        first.append(&MenuItem::with_id(app, QUIT, name, true, Some("Cmd+Q"))?)?;
    }
    Ok(menu)
}

pub fn chosen(app: &AppHandle, event: MenuEvent) {
    if event.id() != QUIT {
        return;
    }
    match app.get_webview_window("main") {
        Some(window) => drop(window.close()),
        None => app.exit(0),
    }
}
