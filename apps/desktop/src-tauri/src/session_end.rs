//! Windows shutting down, restarting or signing out keeps the learner's last change (spec 05
//! section 6.7; issue 1489). Windows doesn't ask the window to close: it asks each app whether the
//! session may end (`WM_QUERYENDSESSION`), and once all have answered it says that it's ending
//! (`WM_ENDSESSION`). Then tao ends the app at once, so `closing.rs` never hears of it.
//!
//! So the film is saved at the question, before the answer. By the time the session is ending, the
//! webview's own processes have been told too, and the page may be gone. Installers that ask apps
//! to close through Windows' Restart Manager send the same two messages.
//!
//! **It can't keep a computer on.** With work that isn't saved or finished, the answer is no, and
//! Windows shows the person `REASON` with its own **Shut down anyway**. A forced shutdown doesn't
//! wait for any app.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use storystage_classes::closing::Answer;
use tauri::{AppHandle, Manager};
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::Shutdown::{ShutdownBlockReasonCreate, ShutdownBlockReasonDestroy};
use windows_sys::Win32::System::Threading::GetCurrentThreadId;
use windows_sys::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, EnumThreadWindows, GetClassNameW, MsgWaitForMultipleObjectsEx, PeekMessageW,
    PostQuitMessage, TranslateMessage, MSG, MWMO_INPUTAVAILABLE, PM_REMOVE, QS_ALLINPUT,
    WM_ENDSESSION, WM_NCDESTROY, WM_QUERYENDSESSION, WM_QUIT,
};

use crate::closing;

/// Windows gives an app 5 seconds for each message, then shows its own screen about it.
const LIMIT: Duration = Duration::from_secs(4);

/// What Windows shows beside the app's name. D's words.
const REASON: &str = "Your film isn't saved or finished yet.";

/// `lParam`: the session ends whatever the app answers.
const CRITICAL: LPARAM = 0x4000_0000;

/// tao's own hidden window, which ends the app when the session does.
const TAO_WINDOW: &str = "Tao Thread Event Target";

const MAIN: usize = 1;
const TAO: usize = 2;

static APP: OnceLock<AppHandle> = OnceLock::new();
/// The session is ending and the film has had its last chance: not once for each window.
static ENDING: AtomicBool = AtomicBool::new(false);

/// Listens for the session's end. On the main thread, once the main window is there.
pub fn watch(app: &AppHandle) {
    let Some(main) = app.get_webview_window("main").and_then(|window| window.hwnd().ok()) else {
        return;
    };
    if APP.set(app.clone()).is_err() {
        return;
    }
    // SAFETY: both windows belong to this thread, and `messages` stops when each one goes.
    unsafe {
        SetWindowSubclass(main.0 as HWND, Some(messages), MAIN, 0);
        EnumThreadWindows(GetCurrentThreadId(), Some(watch_tao), 0);
    }
}

unsafe extern "system" fn watch_tao(window: HWND, _: LPARAM) -> BOOL {
    let mut name = [0u16; 64];
    let length = GetClassNameW(window, name.as_mut_ptr(), name.len() as i32);
    if String::from_utf16_lossy(&name[..length.max(0) as usize]) == TAO_WINDOW {
        SetWindowSubclass(window, Some(messages), TAO, 0);
    }
    1
}

unsafe extern "system" fn messages(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    id: usize,
    _: usize,
) -> LRESULT {
    match message {
        WM_QUERYENDSESSION if id == MAIN => return may_end(window, lparam),
        // Something may have changed since the question, while other apps were being asked.
        WM_ENDSESSION if wparam != 0 => {
            if !ENDING.swap(true, Ordering::SeqCst) {
                save();
            }
        }
        // The person kept the computer on.
        WM_ENDSESSION if id == MAIN => {
            ShutdownBlockReasonDestroy(window);
        }
        WM_NCDESTROY => {
            RemoveWindowSubclass(window, Some(messages), id);
        }
        _ => {}
    }
    DefSubclassProc(window, message, wparam, lparam)
}

/// Saves the film, then answers: 1 if nothing is left to lose.
unsafe fn may_end(window: HWND, lparam: LPARAM) -> LRESULT {
    ShutdownBlockReasonDestroy(window);
    if save() || lparam & CRITICAL != 0 {
        return 1;
    }
    let reason: Vec<u16> = REASON.encode_utf16().chain(Some(0)).collect();
    ShutdownBlockReasonCreate(window, reason.as_ptr());
    0
}

/// Asks the studio to save, and says whether nothing is left to lose. The studio and the files
/// answer through this thread's messages, so it handles them while it waits, for `LIMIT` at most.
unsafe fn save() -> bool {
    let Some(app) = APP.get() else { return true };
    let Some(turn) = closing::session_ending(app) else { return true };
    let until = Instant::now() + LIMIT;
    loop {
        if let Some(answer) = closing::session_answer(app, turn) {
            return answer == Answer::Close;
        }
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() {
            closing::session_gave_up(app, turn);
            return false;
        }
        MsgWaitForMultipleObjectsEx(
            0,
            std::ptr::null(),
            left.as_millis().clamp(1, 50) as u32,
            QS_ALLINPUT,
            MWMO_INPUTAVAILABLE,
        );
        let mut message: MSG = std::mem::zeroed();
        let every = std::ptr::null_mut();
        while Instant::now() < until && PeekMessageW(&mut message, every, 0, 0, PM_REMOVE) != 0 {
            if message.message == WM_QUIT {
                // The app is ending already, so its own loop must hear it.
                PostQuitMessage(message.wParam as i32);
                return true;
            }
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
}
