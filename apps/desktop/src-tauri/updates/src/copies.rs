//! Whether another copy of the app is open (spec 05 section 4.1). The installer would end it with
//! its film unsaved. Each copy shares a lock on one small file for as long as it runs, so the lock
//! is there for one copy alone only once the others have closed. The system lets go of it however
//! a copy ends.
//!
//! A copy has to let go of its share before it can ask for the lock alone. A second file, the
//! gate, lets one copy at a time do that. So the lock is never another copy's as this one takes
//! its share back, and no open copy is ever left without one.

use std::fs::{File, OpenOptions, TryLockError};
use std::io;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

pub struct Copies {
    open: File,
    gate: File,
    /// The system's locks belong to the file, not to a thread of this copy.
    asking: Mutex<()>,
}

/// This is the only copy open, and no other can finish opening, until this is dropped.
pub struct Alone<'a> {
    copies: &'a Copies,
    _asking: MutexGuard<'a, ()>,
}

impl Copies {
    pub fn new(path: &Path) -> io::Result<Self> {
        let file = |path: &Path| {
            OpenOptions::new().read(true).write(true).create(true).truncate(false).open(path)
        };
        let gate = file(&path.with_extension("gate"))?;
        Ok(Self { open: file(path)?, gate, asking: Mutex::default() })
    }

    /// Says that this copy is open. `false` if another copy has the lock alone, so it hasn't yet.
    pub fn say_open(&self) -> io::Result<bool> {
        match self.open.try_lock_shared() {
            Ok(()) => Ok(true),
            Err(TryLockError::WouldBlock) => Ok(false),
            Err(TryLockError::Error(error)) => Err(error),
        }
    }

    /// The same, waiting for as long as it takes.
    pub fn wait_to_say_open(&self) -> io::Result<()> {
        self.open.lock_shared()
    }

    /// `None` if another copy is open, or is asking the same.
    pub fn only(&self) -> Option<Alone<'_>> {
        let asking = self.asking.lock().unwrap_or_else(PoisonError::into_inner);
        self.gate.try_lock().ok()?;
        let _ = self.open.unlock();
        let alone = self.open.try_lock().is_ok();
        // Made either way: dropping it takes the share back.
        let held = Alone { copies: self, _asking: asking };
        alone.then_some(held)
    }
}

impl Drop for Alone<'_> {
    fn drop(&mut self) {
        let _ = self.copies.open.unlock();
        // Never waits: the lock is only ever one copy's alone behind the gate, which is ours.
        let _ = self.copies.open.lock_shared();
        let _ = self.copies.gate.unlock();
    }
}
