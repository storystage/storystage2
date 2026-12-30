//! Every way of quitting on a Mac keeps the learner's last change (spec 05 section 6.7; issue
//! 1489). Quit in the Dock, another program's request, signing out, restarting and shutting down
//! all come to the app as one question, `applicationShouldTerminate:`. tao's delegate has no answer
//! to it, which macOS takes as yes. So this adds one. Cmd+Q closes the window itself (mac_menu.rs).
//!
//! **Quitting only the app** closes its window instead, so the film is saved and any question is
//! asked as for the window's own close button (closing.rs). The app ends once the window has closed.
//!
//! **When the session is ending** macOS waits for the answer, so the studio is asked to save first.
//! With work that isn't saved or finished the answer is no: macOS stops there and names the app, and
//! the question is in the window. macOS has no reason to show, or "anyway" of its own, as Windows has.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{class, ffi, msg_send, sel, MainThreadMarker};
use objc2_app_kit::NSApplication;
use storystage_classes::closing::{Answer, ANSWER_WITHIN};
use tauri::{AppHandle, Manager};

use crate::closing;

/// tao's own class for the app's delegate.
const DELEGATE: &std::ffi::CStr = c"TaoAppDelegateParent";

// NSApplicationTerminateReply.
const CANCEL: usize = 0;
const NOW: usize = 1;
const LATER: usize = 2;

/// Why the app is asked to quit (`kAEQuitReason`). There's no reason when only the app is quit.
const REASON: u32 = u32::from_be_bytes(*b"why?");
/// Every app is quit, and the session goes on (`kAEQuitAll`).
const QUIT_ALL: u32 = u32::from_be_bytes(*b"quia");

static APP: OnceLock<AppHandle> = OnceLock::new();
/// macOS has been told "later", and hasn't had its answer yet. It gets one, however often it asks.
static WAITING: AtomicBool = AtomicBool::new(false);

/// Adds the answer to tao's delegate, once it's there. If a later tao has its own, or another name
/// for the class, this leaves it alone: the Mac quit test in CI fails then.
pub fn watch(app: &AppHandle) {
    let Some(delegate) = AnyClass::get(DELEGATE) else {
        return eprintln!("StoryStage can't save before quitting: there's no {DELEGATE:?}.");
    };
    let question = sel!(applicationShouldTerminate:);
    if delegate.instance_method(question).is_some() {
        return eprintln!("StoryStage can't save before quitting: tao has an answer of its own.");
    }
    if APP.set(app.clone()).is_err() {
        return;
    }
    let answer: extern "C-unwind" fn(&AnyObject, Sel, &AnyObject) -> usize = should_terminate;
    // SAFETY: the types are the ones the method has: an `NSUInteger`, from the delegate, the
    // selector and the app. The class is registered, and stays for as long as the app runs.
    let added = unsafe {
        let answer: Imp = std::mem::transmute(answer);
        let delegate = std::ptr::from_ref(delegate).cast_mut();
        ffi::class_addMethod(delegate, question, answer, c"Q@:@".as_ptr())
    };
    if !added.as_bool() {
        eprintln!("StoryStage can't save before quitting: the answer wasn't added.");
    }
}

extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: &AnyObject) -> usize {
    let Some(app) = APP.get() else { return NOW };
    let Some(window) = app.get_webview_window("main") else { return NOW };
    if !session_is_ending() {
        eprintln!("quit: only the app");
        let _ = window.close();
        return CANCEL;
    }
    if WAITING.swap(true, Ordering::SeqCst) {
        return LATER;
    }
    let Some(turn) = closing::session_ending(app) else {
        WAITING.store(false, Ordering::SeqCst);
        return NOW;
    };
    // On a thread of its own: macOS runs the main one in a mode of its own until it's answered.
    std::thread::spawn(move || {
        let start = Instant::now();
        let answer = wait(app, turn);
        eprintln!("quit: the session is ending, and the studio said {answer:?} after {:?}", start.elapsed());
        if let Err(error) = app.run_on_main_thread(move || reply(app, answer)) {
            eprintln!("StoryStage couldn't answer macOS, which waits to quit it: {error}");
        }
    });
    LATER
}

/// The studio's answer, or `None` if there's none in time.
fn wait(app: &AppHandle, turn: u64) -> Option<Answer> {
    let until = Instant::now() + ANSWER_WITHIN;
    loop {
        if let Some(answer) = closing::session_answer(app, turn) {
            return Some(answer);
        }
        if Instant::now() >= until {
            closing::session_gave_up(app, turn);
            // It may have come just before that. From now on, none counts for this turn.
            return closing::session_answer(app, turn);
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// The one answer to macOS's one wait. On the main thread, where AppKit must be told.
fn reply(app: &AppHandle, answer: Option<Answer>) {
    let Some(main) = MainThreadMarker::new() else { return };
    if !WAITING.swap(false, Ordering::SeqCst) {
        return;
    }
    eprintln!("quit: answered macOS");
    NSApplication::sharedApplication(main)
        .replyToApplicationShouldTerminate(answer == Some(Answer::Close));
    match answer {
        Some(Answer::Close) => {}
        // The studio's own question is there.
        Some(Answer::Stay) => closing::bring_back(app),
        // The page may have stopped. Closing the window asks the person in the app's own dialog.
        None => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.close();
            }
        }
    }
}

/// Whether macOS is signing out, restarting or shutting down, from the event that asked. Any reason
/// but `QUIT_ALL` counts, one this can't read too: the film is saved, and then macOS has its yes.
/// Taken for the app's own quit, it would stop the sign-out with nothing left to save.
fn session_is_ending() -> bool {
    // SAFETY: each is a method of that class, with these types. An event with no such attribute
    // gives nothing.
    let codes: [u32; 2] = unsafe {
        let manager: Retained<AnyObject> =
            msg_send![class!(NSAppleEventManager), sharedAppleEventManager];
        let event: Option<Retained<AnyObject>> = msg_send![&*manager, currentAppleEvent];
        let Some(event) = event else { return false };
        let why: Option<Retained<AnyObject>> =
            msg_send![&*event, attributeDescriptorForKeyword: REASON];
        let Some(why) = why else {
            eprintln!("quit: no reason");
            return false;
        };
        let kind: u32 = msg_send![&*why, descriptorType];
        let (e, t): (u32, u32) = (msg_send![&*why, enumCodeValue], msg_send![&*why, typeCodeValue]);
        eprintln!("quit: a reason of kind {:?}, enum {e:#x}, type {t:#x}", String::from_utf8_lossy(&kind.to_be_bytes()));
        // Apple doesn't say which kind of code it is. The other kind reads as 0.
        [msg_send![&*why, enumCodeValue], msg_send![&*why, typeCodeValue]]
    };
    !codes.contains(&QUIT_ALL)
}
