//! Closing the window keeps the learner's last change (spec 05 section 6.7). A page's own
//! `beforeunload` question never comes when the window is closed, so the app holds the close and
//! tells the studio, which saves and answers. If it doesn't answer, the app asks the person in a
//! dialog of its own: the page may have stopped. The rules are `storystage_classes::closing`.
//!
//! Desktop only: iPad and Android don't close a window. There the commands answer an error, and
//! the studio is told nothing.

use tauri::ipc::Channel;
use tauri::AppHandle;

#[cfg(desktop)]
mod desktop {
    use std::sync::{Mutex, MutexGuard, PoisonError};

    use storystage_classes::closing::{Answer, Asked, Waiting, ANSWER_WITHIN};
    use tauri::ipc::Channel;
    use tauri::{AppHandle, CloseRequestApi, Manager, Window};
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    // D's words. The last save that finished is still there: only the latest changes are at risk.
    const TITLE: &str = "Still saving your film";
    const MESSAGE: &str = "This is taking longer than usual. If you close StoryStage now, you \
                           could lose your latest changes.";
    const WAIT: &str = "Wait, then close";
    const CLOSE: &str = "Close anyway";
    const STAY: &str = "Go back to my film";

    #[derive(Default)]
    struct Inner {
        waiting: Waiting,
        studio: Option<Channel<u64>>,
    }

    #[derive(Default)]
    pub struct Closing(Mutex<Inner>);

    impl Closing {
        /// A panic elsewhere mustn't keep the window open for ever. Not called `inner`: `State` has one.
        fn lock(&self) -> MutexGuard<'_, Inner> {
            self.0.lock().unwrap_or_else(PoisonError::into_inner)
        }
    }

    pub fn watch(app: &AppHandle, channel: Channel<u64>) {
        let closing = app.state::<Closing>();
        let mut inner = closing.lock();
        inner.waiting.listen();
        inner.studio = Some(channel);
    }

    pub fn answer(app: &AppHandle, turn: u64, name: &str) -> Result<(), &'static str> {
        let answer = Answer::from_name(name).ok_or("internal")?;
        let answered = app.state::<Closing>().lock().waiting.answered(turn, answer);
        match answered {
            Some(Answer::Close) => close_window(app),
            Some(Answer::Stay) => bring_back(app),
            // Too late to count: the window stays as it is.
            None => {}
        }
        Ok(())
    }

    /// A minimised window can be closed from the taskbar. A question in it must be seen.
    pub fn bring_back(app: &AppHandle) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }

    /// The window, without asking the studio: `destroy` doesn't ask again, as `close` would.
    pub fn close_window(app: &AppHandle) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.destroy();
        }
    }

    pub fn requested(window: &Window, api: &CloseRequestApi) {
        if window.label() != "main" {
            return;
        }
        let app = window.app_handle();
        let asked = app.state::<Closing>().lock().waiting.close_requested();
        if asked == Asked::CloseNow {
            return;
        }
        api.prevent_close();
        ask(app, asked);
    }

    fn ask(app: &AppHandle, asked: Asked) {
        let Asked::AskStudio(turn) = asked else { return };
        let studio = app.state::<Closing>().lock().studio.clone();
        if let Some(studio) = studio {
            // A page that can't be reached is asked about below, as one that doesn't answer.
            let _ = studio.send(turn);
        }
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(ANSWER_WITHIN);
            if app.state::<Closing>().lock().waiting.late(turn) {
                ask_person(&app, turn);
            }
        });
    }

    /// On a thread of its own, so the window keeps drawing. **Wait, then close** is first, so Enter
    /// never loses work. **Go back to my film** is last, because Esc is always the last button.
    fn ask_person(app: &AppHandle, turn: u64) {
        bring_back(app);
        let mut dialog = app
            .dialog()
            .message(MESSAGE)
            .title(TITLE)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::YesNoCancelCustom(
                WAIT.into(),
                CLOSE.into(),
                STAY.into(),
            ));
        if let Some(window) = app.get_webview_window("main") {
            dialog = dialog.parent(&window);
        }
        let chosen = dialog.blocking_show_with_result();
        let closing = app.state::<Closing>();
        // The studio may have answered while the dialog was open: then there's nothing to do.
        if !closing.lock().waiting.late(turn) {
            return;
        }
        match chosen {
            MessageDialogResult::Yes => {
                let again = closing.lock().waiting.ask();
                ask(app, again);
            }
            MessageDialogResult::Custom(label) if label == WAIT => {
                let again = closing.lock().waiting.ask();
                ask(app, again);
            }
            MessageDialogResult::No => finish(app, turn, Answer::Close),
            MessageDialogResult::Custom(label) if label == CLOSE => {
                finish(app, turn, Answer::Close);
            }
            _ => finish(app, turn, Answer::Stay),
        }
    }

    /// Asks the studio to save because the session is ending. The number to wait for, or `None` if
    /// there's nothing to lose.
    #[cfg(any(windows, target_os = "macos"))]
    pub fn session_ending(app: &AppHandle) -> Option<u64> {
        let closing = app.state::<Closing>();
        let (turn, studio) = {
            let mut inner = closing.lock();
            (inner.waiting.session_ending()?, inner.studio.clone())
        };
        if let Some(studio) = studio {
            let _ = studio.send(turn);
        }
        Some(turn)
    }

    #[cfg(any(windows, target_os = "macos"))]
    pub fn session_answer(app: &AppHandle, turn: u64) -> Option<Answer> {
        app.state::<Closing>().lock().waiting.session_answer(turn)
    }

    #[cfg(any(windows, target_os = "macos"))]
    pub fn session_gave_up(app: &AppHandle, turn: u64) {
        app.state::<Closing>().lock().waiting.session_gave_up(turn);
    }

    fn finish(app: &AppHandle, turn: u64, answer: Answer) {
        let answered = app.state::<Closing>().lock().waiting.answered(turn, answer);
        if answered == Some(Answer::Close) {
            close_window(app);
        }
    }
}

#[cfg(desktop)]
pub use desktop::{requested, Closing};
#[cfg(target_os = "macos")]
pub use desktop::bring_back;
#[cfg(any(windows, target_os = "macos"))]
pub use desktop::{session_answer, session_ending, session_gave_up};

/// The studio starts listening. It hears a number each time the window is asked to close, and
/// gives it back with `close_answer`.
#[tauri::command]
pub fn close_watch(app: AppHandle, channel: Channel<u64>) -> Result<(), &'static str> {
    #[cfg(desktop)]
    {
        desktop::watch(&app, channel);
        Ok(())
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, channel);
        Err("not_here")
    }
}

/// Closes without saving, after the person chose that in the studio's own question.
#[tauri::command]
pub fn close_now(app: AppHandle) -> Result<(), &'static str> {
    #[cfg(desktop)]
    {
        desktop::close_window(&app);
        Ok(())
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Err("not_here")
    }
}

/// The studio's answer to the close with that number: `close` once nothing is left to lose, or
/// `stay`. An answer to an earlier close does nothing.
#[tauri::command]
pub fn close_answer(app: AppHandle, turn: u64, answer: String) -> Result<(), &'static str> {
    #[cfg(desktop)]
    {
        desktop::answer(&app, turn, &answer)
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, turn, answer);
        Err("not_here")
    }
}
