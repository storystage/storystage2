//! Whether the app is writing one of the person's files: a film, a copy or an export (spec 05
//! section 4.1). An update never starts then, as the installer ends the app.

use std::sync::atomic::{AtomicUsize, Ordering};

#[derive(Default)]
pub struct Writing(AtomicUsize);

/// A file is being written for as long as this is kept.
pub struct Guard<'a>(&'a AtomicUsize);

impl Writing {
    pub fn start(&self) -> Guard<'_> {
        self.0.fetch_add(1, Ordering::SeqCst);
        Guard(&self.0)
    }

    #[cfg_attr(mobile, allow(dead_code))] // The stores update the apps there.
    pub fn now(&self) -> bool {
        self.0.load(Ordering::SeqCst) > 0
    }
}

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_ends_with_the_last_file_even_after_an_error() {
        let writing = Writing::default();
        assert!(!writing.now());
        let film = writing.start();
        let failed = (|| {
            let _copy = writing.start();
            Err::<(), _>("the disk is full")
        })();
        assert!(failed.is_err() && writing.now());
        drop(film);
        assert!(!writing.now());
    }
}
