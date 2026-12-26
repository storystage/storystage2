//! Whether the app is writing one of the person's files: a film, a copy or an export (spec 05
//! section 4.1). An update never starts then, as the installer ends the app. And once one is
//! starting, no file can begin, unless the installer doesn't start after all.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

/// What a command answers while an update is starting.
const BUSY: &str = "busy";

#[derive(Default)]
struct Files {
    open: usize,
    shut: bool,
}

#[derive(Default)]
pub struct Writing(Arc<Mutex<Files>>);

/// A file is being written for as long as this is kept.
pub struct Guard(Arc<Mutex<Files>>);

/// No file can begin for as long as this is kept.
#[cfg_attr(mobile, allow(dead_code))] // The stores update the apps there.
pub struct Shut(Arc<Mutex<Files>>);

fn lock(files: &Mutex<Files>) -> MutexGuard<'_, Files> {
    files.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Writing {
    pub fn start(&self) -> Result<Guard, &'static str> {
        let mut files = lock(&self.0);
        if files.shut {
            return Err(BUSY);
        }
        files.open += 1;
        Ok(Guard(self.0.clone()))
    }

    /// `None` while a file is being written.
    #[cfg_attr(mobile, allow(dead_code))]
    pub fn shut(&self) -> Option<Shut> {
        let mut files = lock(&self.0);
        if files.shut || files.open > 0 {
            return None;
        }
        files.shut = true;
        Some(Shut(self.0.clone()))
    }
}

impl Drop for Guard {
    fn drop(&mut self) {
        lock(&self.0).open -= 1;
    }
}

impl Drop for Shut {
    fn drop(&mut self) {
        lock(&self.0).shut = false;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_ends_with_the_last_file_even_after_an_error() {
        let writing = Writing::default();
        let film = writing.start().unwrap();
        let failed = (|| {
            let _copy = writing.start().unwrap();
            Err::<(), _>("the disk is full")
        })();
        assert!(failed.is_err() && writing.shut().is_none());
        drop(film);
        assert!(writing.shut().is_some());
    }

    #[test]
    fn no_file_begins_as_an_update_starts() {
        let writing = Writing::default();
        let shut = writing.shut().unwrap();
        assert_eq!(writing.start().err(), Some("busy"));
        assert!(writing.shut().is_none());
        drop(shut);
        assert!(writing.start().is_ok(), "the installer didn't start");
    }
}
