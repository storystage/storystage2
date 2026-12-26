//! Whether another copy of the app is open (spec 05 section 4.1). The installer would end it with
//! its film unsaved. Each copy shares a lock on one small file for as long as it runs, so the lock
//! is there for one copy alone only once the others have closed. The system lets go of it however
//! a copy ends.

use std::fs::{File, OpenOptions, TryLockError};
use std::io;
use std::path::Path;

pub struct Copies(File);

impl Copies {
    /// Says that this copy is open. `None` if another copy has the lock for itself, which means it
    /// is about to start the installer.
    pub fn open(path: &Path) -> io::Result<Option<Self>> {
        let file = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(path)?;
        match file.try_lock_shared() {
            Ok(()) => Ok(Some(Self(file))),
            Err(TryLockError::WouldBlock) => Ok(None),
            Err(TryLockError::Error(error)) => Err(error),
        }
    }

    /// Takes the lock for this copy alone, if it's the only one open. It then keeps others from
    /// opening until this copy ends, or calls `share`.
    pub fn only(&self) -> bool {
        let _ = self.0.unlock();
        if self.0.try_lock().is_ok() {
            return true;
        }
        let _ = self.0.try_lock_shared();
        false
    }

    /// Lets others open again, after `only`.
    pub fn share(&self) {
        let _ = self.0.unlock();
        let _ = self.0.try_lock_shared();
    }
}
