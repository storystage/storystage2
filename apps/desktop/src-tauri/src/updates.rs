//! Updates people choose, on Windows and macOS (15.10, spec 05 section 4): the studio's commands.
//! None takes a version, an address or a file, so it can only ask for *the* update. The work is in
//! `desktop`. The stores update the iPad and Android apps, so there every command answers an error,
//! as it does in a build with no update key, and the studio shows the version only.

#[cfg(desktop)]
mod desktop;

#[cfg(desktop)]
pub use desktop::{install_on_exit, start, window_closed};

use tauri::ipc::Channel;
use tauri::AppHandle;

/// Runs a command's work on desktop, and answers with its error's name.
macro_rules! on_desktop {
    ($app:ident $(, $argument:ident)* => $work:expr) => {{
        #[cfg(desktop)]
        {
            $work.map_err(storystage_policy::flow::Code::name)
        }
        #[cfg(not(desktop))]
        {
            let _ = ($app, $($argument),*);
            Err("internal")
        }
    }};
}

/// Gives the state, then sends each new one on `channel`.
#[tauri::command]
pub fn update_watch(
    app: AppHandle,
    channel: Channel<storystage_policy::flow::State>,
) -> Result<storystage_policy::flow::State, &'static str> {
    on_desktop!(app, channel => desktop::watch(&app, channel))
}

/// Looks now, whenever the last look was.
#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<(), &'static str> {
    on_desktop!(app => desktop::check(&app).await)
}

/// Starts the download. The state says how it goes.
#[tauri::command]
pub fn update_download(app: AppHandle) -> Result<(), &'static str> {
    on_desktop!(app => desktop::download(&app, true))
}

#[tauri::command]
pub fn update_cancel(app: AppHandle) -> Result<(), &'static str> {
    on_desktop!(app => desktop::cancel(&app))
}

#[tauri::command]
pub fn update_not_now(app: AppHandle) -> Result<(), &'static str> {
    on_desktop!(app => desktop::not_now(&app))
}

/// Closes, installs and opens again. It answers only if it couldn't start.
#[tauri::command(async)]
pub fn update_install_now(app: AppHandle) -> Result<(), &'static str> {
    on_desktop!(app => desktop::install_now(&app))
}

#[tauri::command]
pub fn update_install_on_close(app: AppHandle, on: bool) -> Result<(), &'static str> {
    on_desktop!(app, on => desktop::install_on_close(&app, on))
}

#[tauri::command]
pub fn update_automatic(app: AppHandle, on: bool) -> Result<(), &'static str> {
    on_desktop!(app, on => desktop::set_automatic(&app, on))
}
