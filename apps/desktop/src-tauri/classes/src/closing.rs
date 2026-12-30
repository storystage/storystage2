//! Closing the window keeps the learner's last change (spec 05 section 6.7). The app holds a close
//! while the studio saves. This is only who is being waited for, with no window in it, so every
//! order of events can be tested; the app's `closing` module holds the window and the dialog.

use std::time::Duration;

/// How long the studio has to answer. After that the app asks the person itself, so a page that
/// has stopped, or a save to a folder that never answers, can't keep the app open.
pub const ANSWER_WITHIN: Duration = Duration::from_secs(5);

/// The studio's answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// Nothing is left to lose: the film is saved, or none needs saving.
    Close,
    /// It couldn't save, or the person chose to stay. The studio says why.
    Stay,
}

impl Answer {
    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "close" => Some(Self::Close),
            "stay" => Some(Self::Stay),
            _ => None,
        }
    }
}

/// What to do when the window is asked to close.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Asked {
    /// The studio never started listening, so there is no work to lose.
    CloseNow,
    /// Hold the window, tell the studio, and call `late` with this number after `ANSWER_WITHIN`.
    AskStudio(u64),
    /// Already waiting for an answer: hold the window and do nothing more.
    Waiting,
}

#[derive(Debug, Default)]
pub struct Waiting {
    listening: bool,
    turn: u64,
    open: bool,
    /// The turn that asks because the session is ending, and its answer.
    session: Option<(u64, Option<Answer>)>,
}

impl Waiting {
    /// The studio has started, or started again after a reload, which ends any earlier wait.
    pub fn listen(&mut self) {
        self.listening = true;
        self.open = false;
        self.session = None;
    }

    pub fn close_requested(&mut self) -> Asked {
        if !self.listening {
            return Asked::CloseNow;
        }
        if self.open {
            return Asked::Waiting;
        }
        self.ask()
    }

    /// Asks the studio once more, after the person chose to keep waiting.
    pub fn ask(&mut self) -> Asked {
        self.turn += 1;
        self.open = true;
        Asked::AskStudio(self.turn)
    }

    /// The answer to the close numbered `turn`: the studio's, or the person's in the app's own
    /// dialog. `None` if nobody is waiting for it, and then it does nothing. A slow save may finish
    /// long after its close was given up, when there's newer work in the window.
    pub fn answered(&mut self, turn: u64, answer: Answer) -> Option<Answer> {
        if !self.late(turn) {
            return None;
        }
        self.open = false;
        match &mut self.session {
            // For whoever is ending the session, who asks for it: the window isn't closed.
            Some((asked, answered)) if *asked == turn => {
                *answered = Some(answer);
                None
            }
            _ => Some(answer),
        }
    }

    /// The computer is shutting down or signing out, so the studio is asked to save. `None` if it
    /// never started listening: then there's nothing to lose. Any close being waited for is given up.
    pub fn session_ending(&mut self) -> Option<u64> {
        if !self.listening {
            return None;
        }
        self.ask();
        self.session = Some((self.turn, None));
        Some(self.turn)
    }

    /// The answer to `session_ending`'s `turn`, once there is one.
    pub fn session_answer(&self, turn: u64) -> Option<Answer> {
        self.session.and_then(|(asked, answer)| if asked == turn { answer } else { None })
    }

    /// Nobody waits for that turn any longer, so the window can be closed as usual again.
    pub fn session_gave_up(&mut self, turn: u64) {
        if self.late(turn) {
            self.open = false;
        }
    }

    /// Whether the wait that began as `turn` is still going, so the person should be asked.
    pub fn late(&self, turn: u64) -> bool {
        self.open && self.turn == turn
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn listening() -> Waiting {
        let mut waiting = Waiting::default();
        waiting.listen();
        waiting
    }

    #[test]
    fn a_studio_that_never_started_has_nothing_to_lose() {
        assert_eq!(Waiting::default().close_requested(), Asked::CloseNow);
    }

    #[test]
    fn it_closes_once_the_film_is_saved() {
        let mut waiting = listening();
        assert_eq!(waiting.close_requested(), Asked::AskStudio(1));
        assert_eq!(waiting.answered(1, Answer::Close), Some(Answer::Close));
        assert!(!waiting.late(1));
    }

    #[test]
    fn it_stays_open_after_a_failed_save_and_asks_again_next_time() {
        let mut waiting = listening();
        waiting.close_requested();
        assert_eq!(waiting.answered(1, Answer::Stay), Some(Answer::Stay));
        assert!(!waiting.late(1));
        assert_eq!(waiting.close_requested(), Asked::AskStudio(2));
    }

    #[test]
    fn pressing_close_again_while_it_saves_does_nothing_more() {
        let mut waiting = listening();
        waiting.close_requested();
        assert_eq!(waiting.close_requested(), Asked::Waiting);
        assert_eq!(waiting.answered(1, Answer::Close), Some(Answer::Close));
    }

    #[test]
    fn a_studio_that_never_answers_is_late_only_for_its_own_turn() {
        let mut waiting = listening();
        waiting.close_requested();
        assert!(waiting.late(1));
        assert_eq!(waiting.ask(), Asked::AskStudio(2));
        assert!(!waiting.late(1));
        assert!(waiting.late(2));
    }

    #[test]
    fn an_answer_nobody_asked_for_closes_nothing() {
        let mut waiting = listening();
        assert_eq!(waiting.answered(0, Answer::Close), None);
        assert_eq!(waiting.answered(1, Answer::Close), None);
    }

    #[test]
    fn a_slow_answer_never_closes_the_window_on_newer_work() {
        let mut waiting = listening();
        waiting.close_requested();
        // The app's own dialog came, and the person went back to the film and changed it.
        assert_eq!(waiting.answered(1, Answer::Stay), Some(Answer::Stay));
        assert_eq!(waiting.answered(1, Answer::Close), None, "the first save, at last");
        assert_eq!(waiting.close_requested(), Asked::AskStudio(2));
        assert_eq!(waiting.answered(1, Answer::Close), None);
        assert_eq!(waiting.answered(1, Answer::Stay), None);
        assert!(waiting.late(2), "still waiting for the second save");
        assert_eq!(waiting.answered(2, Answer::Close), Some(Answer::Close));
    }

    #[test]
    fn after_wait_then_close_only_the_new_answer_counts() {
        let mut waiting = listening();
        waiting.close_requested();
        waiting.ask();
        assert_eq!(waiting.answered(1, Answer::Close), None);
        assert_eq!(waiting.answered(2, Answer::Close), Some(Answer::Close));
    }

    #[test]
    fn a_reload_ends_the_wait() {
        let mut waiting = listening();
        waiting.close_requested();
        waiting.listen();
        assert!(!waiting.late(1));
        assert_eq!(waiting.answered(1, Answer::Close), None);
        assert_eq!(waiting.close_requested(), Asked::AskStudio(2));
    }

    #[test]
    fn at_the_end_of_the_session_the_answer_goes_to_whoever_ends_it() {
        assert_eq!(Waiting::default().session_ending(), None, "nothing to lose");
        for answer in [Answer::Close, Answer::Stay] {
            let mut waiting = listening();
            let turn = waiting.session_ending().unwrap();
            assert_eq!(waiting.session_answer(turn), None);
            assert_eq!(waiting.answered(turn, answer), None, "the window isn't closed");
            assert_eq!(waiting.session_answer(turn), Some(answer));
        }
    }

    #[test]
    fn a_session_that_ends_while_the_window_closes_asks_again() {
        let mut waiting = listening();
        waiting.close_requested();
        assert_eq!(waiting.session_ending(), Some(2));
        assert!(!waiting.late(1), "no dialog for the close given up");
        assert_eq!(waiting.answered(1, Answer::Close), None);
        assert_eq!(waiting.session_answer(2), None, "the first save isn't the answer");
        waiting.answered(2, Answer::Close);
        assert_eq!(waiting.session_answer(2), Some(Answer::Close));
    }

    #[test]
    fn after_a_session_that_did_not_end_the_window_closes_as_usual() {
        let mut waiting = listening();
        let turn = waiting.session_ending().unwrap();
        waiting.session_gave_up(turn);
        assert_eq!(waiting.answered(turn, Answer::Close), None, "too late to count");
        assert_eq!(waiting.session_answer(turn), None);
        assert_eq!(waiting.close_requested(), Asked::AskStudio(turn + 1));
        assert_eq!(waiting.answered(turn + 1, Answer::Close), Some(Answer::Close));
    }

    #[test]
    fn an_answer_just_before_the_wait_is_given_up_still_counts() {
        let mut waiting = listening();
        let turn = waiting.session_ending().unwrap();
        waiting.answered(turn, Answer::Close);
        waiting.session_gave_up(turn);
        assert_eq!(waiting.session_answer(turn), Some(Answer::Close));
    }

    #[test]
    fn only_the_two_answers_are_known() {
        assert_eq!(Answer::from_name("close"), Some(Answer::Close));
        assert_eq!(Answer::from_name("stay"), Some(Answer::Stay));
        assert_eq!(Answer::from_name("quit"), None);
    }
}
