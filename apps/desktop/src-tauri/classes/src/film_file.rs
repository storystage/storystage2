//! An exported film written to the disk as it's made (11.11; spec 05 section 6.5), as one of 15
//! minutes can't be held in memory. It's written to a part-file beside the place the person picked,
//! and put there once it's whole.
//!
//! - **The part-file is held while it's written.** On Windows no other program may write to it, move
//!   it or delete it, and it's renamed, or deleted, through the handle that holds it. A Mac can't
//!   refuse other programs, so there the path is first checked to be still the file held.
//! - **A disk that refuses to rename it through its handle,** as some school's file server may, gets
//!   it by its path instead, once it's let go, rather than the film being lost at its very end.
//! - **No film is replaced but the one the person agreed to replace.** Captions of the film's name
//!   are replaced without asking, as `picked::save_film` does.
//! - **One left behind,** when the app is ended part-way, is taken away as the app next starts. A
//!   note of each is made before the file is, in the app's own folder: folders aren't searched.

use std::fs::{self, File};
use std::io::{self, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use crate::picked::{self, film_stem, FilmPart};
use crate::{code_of, entry, Code, Entry};

/// The most written at once: `FILM_WRITE_LIMIT` in `packages/host/src/files.ts`.
pub const WRITE_LIMIT: usize = 8 * 1024 * 1024;
/// The largest film, as a USB stick's FAT32 takes no more: `FILM_DISK_LIMIT` there.
pub const DISK_LIMIT: u64 = 4 * 1024 * 1024 * 1024 - 1;

const VIDEO: &str = "mp4";
const CAPTIONS: [&str; 2] = ["vtt", "srt"];
const ENDING: &str = ".storystage-part";
/// Past this many of one name, something else is wrong.
const TRIES: usize = 1000;

/// 32 characters nobody can guess: a part-file's name, or a session's.
pub fn random_id() -> Result<String, Code> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| Code::Internal)?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn is_id(name: &str) -> bool {
    name.len() == 32 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn part_name(id: &str) -> String {
    format!(".{id}{ENDING}")
}

/// The notes of the part-files there are, one small file each in a folder of the app's own, so two
/// StoryStages never write to the same one. A note is named by the part-file's id, and says where
/// it is.
#[derive(Clone)]
pub struct PartNotes(PathBuf);

impl PartNotes {
    pub fn new(folder: PathBuf) -> Self {
        Self(folder)
    }

    fn write(&self, id: &str, part: &Path) -> Result<(), Code> {
        let place = part.to_str().ok_or(Code::Unreadable)?;
        fs::create_dir_all(&self.0).map_err(|error| code_of(&error))?;
        fs::write(self.0.join(id), place).map_err(|error| code_of(&error))
    }

    fn forget(&self, id: &str) {
        let _ = fs::remove_file(self.0.join(id));
    }

    /// Takes away the part-files that were left behind. A note stays while its disk, such as a USB
    /// stick, isn't there, or while another StoryStage holds the file. It may wait for a slow disk,
    /// so call it on a thread of its own.
    pub fn clear_left_behind(&self) {
        let Ok(notes) = fs::read_dir(&self.0) else { return };
        for note in notes.flatten() {
            let Some(id) = note.file_name().to_str().filter(|name| is_id(name)).map(str::to_string) else {
                continue;
            };
            let Ok(place) = fs::read_to_string(note.path()) else { continue };
            if gone(Path::new(&place), &id) {
                self.forget(&id);
            }
        }
    }
}

/// Takes a part-file away if it's there, and says whether its note is done with.
fn gone(part: &Path, id: &str) -> bool {
    // Only ever one of ours, whatever the note says.
    if !part.is_absolute() || part.file_name().and_then(|name| name.to_str()) != Some(part_name(id).as_str()) {
        return true;
    }
    match entry(part) {
        Ok(Entry::File) => take_away(part).is_ok(),
        Ok(Entry::Folder | Entry::Link) => true,
        // Its folder is there and it isn't.
        Ok(Entry::Missing) => part.parent().is_some_and(Path::is_dir),
        Err(_) => false,
    }
}

#[derive(PartialEq, Eq)]
enum State {
    Writing,
    InPlace,
    /// A write or the end has failed: only `discard` is left.
    Over,
}

pub struct FilmFile {
    /// Held until the film is in its place, or until the disk has refused to move it that way.
    file: Option<File>,
    id: String,
    part: PathBuf,
    folder: PathBuf,
    stem: String,
    /// There was a film there, which the person agreed to replace.
    replaces: bool,
    end: u64,
    state: State,
    /// `finish` has been asked.
    asked: bool,
    /// The captions that are beside the film.
    saved: Vec<String>,
    notes: PartNotes,
    limit: u64,
    by_path: bool,
}

impl FilmFile {
    /// Starts a film for `chosen`, the place the person picked in the Save window. A folder or a
    /// link there is refused, and so is a film they weren't asked about: they typed "Our film.txt",
    /// say, and there's an "Our film.txt.mp4".
    pub fn start(chosen: &Path, notes: &PartNotes) -> Result<Self, Code> {
        let folder = chosen.parent().ok_or(Code::Internal)?.to_path_buf();
        let name = chosen.file_name().and_then(|name| name.to_str()).ok_or(Code::Invalid)?;
        let stem = film_stem(name, &every_part()).ok_or(Code::Invalid)?;
        let film = format!("{stem}.{VIDEO}");
        let replaces = match entry(&folder.join(&film))? {
            Entry::Missing => false,
            Entry::File if film.eq_ignore_ascii_case(name) => true,
            Entry::File => return Err(Code::Invalid),
            Entry::Folder | Entry::Link => return Err(Code::Unreadable),
        };
        let (id, part, file) = new_part(&folder, notes)?;
        Ok(Self {
            file: Some(file),
            id,
            part,
            folder,
            stem,
            replaces,
            end: 0,
            state: State::Writing,
            asked: false,
            saved: Vec::new(),
            notes: notes.clone(),
            limit: DISK_LIMIT,
            by_path: false,
        })
    }

    /// The folder it's going to.
    pub fn folder(&self) -> &Path {
        &self.folder
    }

    /// Still being made: not one that waits to be put in its place, nor one that's there.
    pub fn is_being_made(&self) -> bool {
        self.state == State::Writing && !self.asked
    }

    pub fn is_in_place(&self) -> bool {
        self.state == State::InPlace
    }

    /// Whether the disk refused to move it through its handle, so it went by its path.
    pub fn went_by_path(&self) -> bool {
        self.by_path
    }

    /// Writes a piece at `at`. It may go back over what's written, but never leaves a gap.
    pub fn write(&mut self, at: u64, bytes: &[u8]) -> Result<(), Code> {
        if self.state != State::Writing || at > self.end || bytes.len() > WRITE_LIMIT {
            return Err(Code::Invalid);
        }
        let end = at + bytes.len() as u64;
        if end > self.limit {
            return Err(Code::TooBig);
        }
        let file = self.file.as_mut().ok_or(Code::Internal)?;
        let written = file.seek(SeekFrom::Start(at)).and_then(|_| file.write_all(bytes));
        if let Err(error) = written {
            self.state = State::Over;
            return Err(code_of(&error));
        }
        self.end = self.end.max(end);
        Ok(())
    }

    /// Puts the film in its place, and its captions beside it. Gives the name used, and whether all
    /// the captions are there: if not, asking again tries those alone. `Locked`, as the old film is
    /// open in a player, can be asked again too.
    pub fn finish(&mut self, body: &[u8], captions: &[FilmPart]) -> Result<(String, bool), Code> {
        let whole = captions.last().map_or(0, |part| part.end) == body.len();
        if !whole || captions.iter().any(|part| !CAPTIONS.contains(&part.extension.as_str())) {
            return Err(Code::Invalid);
        }
        match self.state {
            State::Over => return Err(Code::Invalid),
            State::Writing => {
                self.asked = true;
                let put = self.put_in_place();
                if put.is_err() && put != Err(Code::Locked) {
                    self.state = State::Over;
                }
                put?;
            }
            State::InPlace => {}
        }
        for part in captions {
            if self.saved.contains(&part.extension) {
                continue;
            }
            let path = self.folder.join(format!("{}.{}", self.stem, part.extension));
            if picked::save(&path, &body[part.start..part.end]).is_ok() {
                self.saved.push(part.extension.clone());
            }
        }
        let all = captions.iter().all(|part| self.saved.contains(&part.extension));
        Ok((self.stem.clone(), all))
    }

    fn put_in_place(&mut self) -> Result<(), Code> {
        if let Some(file) = &self.file {
            file.sync_all().map_err(|error| code_of(&error))?;
        }
        self.stem = match self.move_there() {
            // Let go of it, and try by its path. Only where a handle is what moved it.
            Err(code) if cfg!(windows) && code != Code::Locked && self.file.is_some() => {
                self.let_go();
                self.move_there()?
            }
            moved => moved?,
        };
        self.state = State::InPlace;
        self.file = None;
        self.notes.forget(&self.id);
        Ok(())
    }

    /// From here on it's moved by its path, now or once a player has closed the old film.
    fn let_go(&mut self) {
        self.file = None;
        self.by_path = true;
    }

    /// Moves the part-file to where the film belongs, and gives the name used.
    fn move_there(&self) -> Result<String, Code> {
        let put = |to: &Path, replace| match &self.file {
            Some(file) => put(file, &self.part, to, replace),
            None => put_by_path(&self.part, to, replace),
        };
        let place = |stem: &str| self.folder.join(format!("{stem}.{VIDEO}"));
        let as_agreed = match entry(&place(&self.stem))? {
            Entry::Missing => put(&place(&self.stem), false),
            Entry::File if self.replaces => put(&place(&self.stem), true),
            // Something has turned up there since.
            _ => Err(io::ErrorKind::AlreadyExists.into()),
        };
        match as_agreed.map_err(|error| code_of(&error)) {
            Ok(()) => Ok(self.stem.clone()),
            Err(Code::Locked) => Err(Code::Locked),
            // It can't go there, so it's "Our film (2)": 15 minutes' work isn't thrown away.
            Err(_) => {
                let stem = free_stem(&self.folder, &self.stem)?;
                put(&place(&stem), false).map_err(|error| code_of(&error))?;
                Ok(stem)
            }
        }
    }

    /// Takes away what was written. A film in its place is left there.
    pub fn discard(mut self) {
        if self.state == State::InPlace {
            return;
        }
        let removed = match self.file.take() {
            Some(file) => remove(file, &self.part),
            None => take_away(&self.part),
        };
        if removed.is_ok() {
            self.notes.forget(&self.id);
        }
    }
}

/// A film's three files, for checking the name they'll share.
fn every_part() -> Vec<FilmPart> {
    let part = |extension: &str| FilmPart { extension: extension.to_string(), start: 0, end: 0 };
    vec![part(VIDEO), part(CAPTIONS[0]), part(CAPTIONS[1])]
}

/// The first of "Our film (2)", "Our film (3)"… with no film and no captions in the folder.
fn free_stem(folder: &Path, stem: &str) -> Result<String, Code> {
    for n in 2..TRIES {
        let stem = format!("{stem} ({n})");
        let mut free = true;
        for extension in [VIDEO, CAPTIONS[0], CAPTIONS[1]] {
            free &= matches!(entry(&folder.join(format!("{stem}.{extension}")))?, Entry::Missing);
        }
        if free {
            return Ok(stem);
        }
    }
    Err(Code::Unreadable)
}

/// A new part-file in `folder`, noted first.
fn new_part(folder: &Path, notes: &PartNotes) -> Result<(String, PathBuf, File), Code> {
    for _ in 0..10 {
        let id = random_id()?;
        let part = folder.join(part_name(&id));
        notes.write(&id, &part)?;
        match make(&part) {
            Ok(file) => {
                // Another StoryStage, starting just then, may have found no file and dropped the note.
                let _ = notes.write(&id, &part);
                return Ok((id, part, file));
            }
            Err(error) => {
                notes.forget(&id);
                if error.kind() != io::ErrorKind::AlreadyExists {
                    return Err(code_of(&error));
                }
            }
        }
    }
    Err(Code::Internal)
}

#[cfg(windows)]
use windows::{make, put, put_by_path, remove, take_away};

#[cfg(windows)]
mod windows {
    use std::borrow::Cow;
    use std::ffi::c_void;
    use std::fs::{self, File, OpenOptions};
    use std::io;
    use std::mem::{offset_of, size_of};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use std::path::Path;

    use windows_sys::Win32::Storage::FileSystem::{
        FileDispositionInfo, FileRenameInfo, SetFileInformationByHandle, DELETE, FILE_FLAG_OPEN_REPARSE_POINT,
        FILE_GENERIC_READ, FILE_GENERIC_WRITE, FILE_READ_ATTRIBUTES, FILE_SHARE_READ,
    };

    const ERROR_ACCESS_DENIED: i32 = 5;
    const ERROR_SHARING_VIOLATION: i32 = 32;

    /// `FILE_RENAME_INFO`: its first field is a yes or no in four bytes, and the name runs on.
    #[allow(dead_code)] // `root` stays zero, and the name is written through a pointer.
    #[repr(C)]
    struct Rename {
        replace: u32,
        root: *mut c_void,
        length: u32,
        name: [u16; 1],
    }

    /// Others may read it, and nothing else.
    pub fn make(part: &Path) -> io::Result<File> {
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .access_mode(FILE_GENERIC_READ | FILE_GENERIC_WRITE | DELETE)
            .share_mode(FILE_SHARE_READ)
            .open(part)
    }

    /// Renames the file through its handle. A film there that's open is ERROR_SHARING_VIOLATION:
    /// Windows only says that it's refused, as it does for a read-only one.
    pub fn put(file: &File, _part: &Path, to: &Path, replace: bool) -> io::Result<()> {
        say_if_open(rename(file, to, replace), to, replace)
    }

    /// The same by its path, once nothing holds it.
    pub fn put_by_path(part: &Path, to: &Path, replace: bool) -> io::Result<()> {
        if !fs::symlink_metadata(part)?.is_file() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        if !replace && fs::symlink_metadata(to).is_ok() {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        say_if_open(fs::rename(part, to), to, replace)
    }

    fn say_if_open(done: io::Result<()>, to: &Path, replace: bool) -> io::Result<()> {
        match done {
            Err(error) if replace && error.raw_os_error() == Some(ERROR_ACCESS_DENIED) && is_open(to) => {
                Err(io::Error::from_raw_os_error(ERROR_SHARING_VIOLATION))
            }
            done => done,
        }
    }

    fn rename(file: &File, to: &Path, replace: bool) -> io::Result<()> {
        let name: Vec<u16> = long(to).as_os_str().encode_wide().collect();
        let bytes = offset_of!(Rename, name) + (name.len() + 1) * size_of::<u16>();
        // In eights, so it's aligned for the pointer. All zeros, so the name ends with one.
        let mut buffer = vec![0u64; bytes.max(size_of::<Rename>()).div_ceil(8)];
        let info = buffer.as_mut_ptr().cast::<Rename>();
        // SAFETY: `buffer` is aligned for a `Rename`, and long enough for it with the whole name and
        // a zero after it. It outlives the call.
        let worked = unsafe {
            (*info).replace = u32::from(replace);
            (*info).length = (name.len() * size_of::<u16>()) as u32;
            let start = info.cast::<u8>().add(offset_of!(Rename, name)).cast::<u16>();
            std::ptr::copy_nonoverlapping(name.as_ptr(), start, name.len());
            SetFileInformationByHandle(file.as_raw_handle() as _, FileRenameInfo, info.cast::<c_void>(), bytes as u32)
        };
        if worked == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    /// Windows takes a long path only in its own long form (`\\?\`), as `std` gives it elsewhere.
    fn long(path: &Path) -> Cow<'_, Path> {
        const NEEDS_IT: usize = 240;
        let whole = || Some(path.parent()?.canonicalize().ok()?.join(path.file_name()?));
        if path.as_os_str().len() < NEEDS_IT {
            return Cow::Borrowed(path);
        }
        whole().map_or(Cow::Borrowed(path), Cow::Owned)
    }

    fn is_open(path: &Path) -> bool {
        let alone = OpenOptions::new()
            .access_mode(FILE_READ_ATTRIBUTES | FILE_GENERIC_READ)
            .share_mode(0)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(path);
        alone.err().and_then(|error| error.raw_os_error()) == Some(ERROR_SHARING_VIOLATION)
    }

    /// Deletes the file through its handle: it goes as the handle closes.
    pub fn remove(file: File, _part: &Path) -> io::Result<()> {
        let delete = 1u8;
        // SAFETY: `FILE_DISPOSITION_INFO` is one byte, a yes or no, and it outlives the call.
        let worked = unsafe {
            SetFileInformationByHandle(
                file.as_raw_handle() as _,
                FileDispositionInfo,
                (&delete as *const u8).cast(),
                size_of::<u8>() as u32,
            )
        };
        if worked == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    /// Deletes a plain file that nobody holds. A link isn't followed.
    pub fn take_away(part: &Path) -> io::Result<()> {
        let file = OpenOptions::new()
            .access_mode(DELETE | FILE_READ_ATTRIBUTES)
            .share_mode(0)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(part)?;
        if !file.metadata()?.is_file() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        remove(file, part)
    }
}

#[cfg(unix)]
use unix::{make, put, put_by_path, remove, take_away};

#[cfg(unix)]
mod unix {
    use std::fs::{self, File, OpenOptions};
    use std::io;
    use std::os::unix::fs::MetadataExt;
    use std::path::Path;

    /// Locked, so another StoryStage, clearing up, can tell that it's in use.
    pub fn make(part: &Path) -> io::Result<File> {
        let file = OpenOptions::new().read(true).write(true).create_new(true).open(part)?;
        // Some network disks have no locks. The film can be written all the same.
        let _ = file.try_lock();
        Ok(file)
    }

    /// Whether the path is still the file that's held. A link there is itself, so it isn't.
    fn still(file: &File, part: &Path) -> io::Result<()> {
        let (held, there) = (file.metadata()?, fs::symlink_metadata(part)?);
        if (held.dev(), held.ino()) == (there.dev(), there.ino()) {
            return Ok(());
        }
        Err(io::Error::other("another file is in the part-file's place"))
    }

    pub fn put(file: &File, part: &Path, to: &Path, replace: bool) -> io::Result<()> {
        still(file, part)?;
        put_by_path(part, to, replace)
    }

    pub fn put_by_path(part: &Path, to: &Path, replace: bool) -> io::Result<()> {
        if !fs::symlink_metadata(part)?.is_file() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        if !replace && fs::symlink_metadata(to).is_ok() {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        fs::rename(part, to)
    }

    pub fn remove(file: File, part: &Path) -> io::Result<()> {
        still(&file, part)?;
        fs::remove_file(part)
    }

    /// Deletes a plain file that nobody holds. A disk that can't say whether it's held keeps it.
    pub fn take_away(part: &Path) -> io::Result<()> {
        let file = File::open(part)?;
        file.try_lock().map_err(io::Error::from)?;
        remove(file, part)
    }
}

#[cfg(test)]
#[path = "film_file_tests.rs"]
mod tests;
