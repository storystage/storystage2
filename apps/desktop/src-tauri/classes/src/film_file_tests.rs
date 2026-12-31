//! On the real file system, on Windows and a Mac (the `policy` jobs in desktop.yml).

use std::sync::atomic::{AtomicU64, Ordering};

use super::*;

struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Self {
        static COUNT: AtomicU64 = AtomicU64::new(0);
        let name = format!("storystage-film-{}-{}", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed));
        let path = std::env::temp_dir().join(name);
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(path.join("films")).unwrap();
        Self(path)
    }

    fn films(&self) -> PathBuf {
        self.0.join("films")
    }

    fn at(&self, name: &str) -> PathBuf {
        self.films().join(name)
    }

    fn notes(&self) -> PartNotes {
        PartNotes::new(self.0.join("notes"))
    }

    fn start(&self, name: &str) -> Result<FilmFile, Code> {
        FilmFile::start(&self.at(name), &self.notes())
    }

    fn names(&self, folder: &str) -> Vec<String> {
        let Ok(items) = fs::read_dir(self.0.join(folder)) else { return Vec::new() };
        let mut names: Vec<String> =
            items.map(|item| item.unwrap().file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        names
    }

    fn text(&self, name: &str) -> String {
        fs::read_to_string(self.at(name)).unwrap()
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

const BODY: &[u8] = b"WEBVTT1";

fn captions() -> Vec<FilmPart> {
    picked::film_parts("vtt:6,srt:1", BODY.len()).unwrap()
}

#[test]
fn goes_back_over_its_start_and_is_there_only_once_it_is_finished() {
    let scratch = Scratch::new();
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.write(0, b"----").unwrap();
    film.write(4, b"pictures").unwrap();
    film.write(0, b"size").unwrap();
    assert!(film.is_being_made() && !film.is_in_place());
    assert_eq!(scratch.names("films"), [part_name(&film.id)]);
    assert_eq!(scratch.names("notes"), [film.id.clone()]);

    assert_eq!(film.finish(BODY, &captions()), Ok(("Our film".to_string(), true)));
    assert!(film.is_in_place() && !film.is_being_made());
    assert_eq!(film.write(0, b"x"), Err(Code::Invalid));
    film.discard();
    assert_eq!(scratch.names("films"), ["Our film.mp4", "Our film.srt", "Our film.vtt"]);
    assert_eq!(scratch.text("Our film.mp4"), "sizepictures");
    assert_eq!(scratch.text("Our film.vtt"), "WEBVTT");
    assert!(scratch.names("notes").is_empty());
}

#[test]
fn leaves_no_gap_and_takes_no_more_than_the_limits() {
    let scratch = Scratch::new();
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.limit = WRITE_LIMIT as u64 + 1;
    assert_eq!(film.write(1, b"x"), Err(Code::Invalid));
    assert_eq!(film.write(0, &vec![0; WRITE_LIMIT + 1]), Err(Code::Invalid));
    film.write(0, &vec![7; WRITE_LIMIT]).unwrap();
    assert_eq!(film.write(WRITE_LIMIT as u64, b"xy"), Err(Code::TooBig));
    assert_eq!(film.write(u64::MAX, b"x"), Err(Code::Invalid));
    film.write(WRITE_LIMIT as u64, b"x").unwrap();
    film.finish(b"", &[]).unwrap();
    assert_eq!(fs::metadata(scratch.at("Our film.mp4")).unwrap().len(), WRITE_LIMIT as u64 + 1);
}

#[test]
fn taken_away_it_leaves_nothing_and_the_old_film() {
    let scratch = Scratch::new();
    fs::write(scratch.at("Our film.mp4"), "old").unwrap();
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.write(0, b"new").unwrap();
    film.discard();
    assert_eq!(scratch.names("films"), ["Our film.mp4"]);
    assert_eq!(scratch.text("Our film.mp4"), "old");
    assert!(scratch.names("notes").is_empty());
}

#[test]
fn replaces_the_film_the_person_agreed_to_replace() {
    let scratch = Scratch::new();
    fs::write(scratch.at("Our film.mp4"), "a longer old film").unwrap();
    let mut film = scratch.start("Our film.MP4").unwrap();
    film.write(0, b"new").unwrap();
    assert_eq!(film.finish(BODY, &captions()), Ok(("Our film".to_string(), true)));
    assert_eq!(scratch.text("Our film.mp4"), "new");
    assert_eq!(scratch.names("films").len(), 3);
}

#[test]
fn never_replaces_anything_else() {
    let scratch = Scratch::new();
    // Typed without the ending, so the window asked about another file.
    fs::write(scratch.at("Notes.txt.mp4"), "theirs").unwrap();
    assert_eq!(scratch.start("Notes.txt").err(), Some(Code::Invalid));
    fs::create_dir(scratch.at("Folder.mp4")).unwrap();
    assert_eq!(scratch.start("Folder.mp4").err(), Some(Code::Unreadable));
    assert_eq!(scratch.start("con.mp4").err(), Some(Code::Invalid));

    // One that turned up while the film was being made.
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.write(0, b"new").unwrap();
    fs::write(scratch.at("Our film.mp4"), "theirs").unwrap();
    fs::write(scratch.at("Our film (2).vtt"), "theirs").unwrap();
    assert_eq!(film.finish(BODY, &captions()), Ok(("Our film (3)".to_string(), true)));
    assert_eq!(scratch.text("Our film.mp4"), "theirs");
    assert_eq!(scratch.text("Our film (3).mp4"), "new");
    assert_eq!(scratch.text("Our film (3).vtt"), "WEBVTT");
    assert!(scratch.names("notes").is_empty());
}

#[test]
fn says_when_the_captions_are_not_there_and_tries_those_alone_again() {
    let scratch = Scratch::new();
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.write(0, b"new").unwrap();
    fs::create_dir(scratch.at("Our film.srt")).unwrap();
    assert_eq!(film.finish(BODY, &captions()), Ok(("Our film".to_string(), false)));
    fs::remove_dir(scratch.at("Our film.srt")).unwrap();
    // The one that's saved isn't written again.
    fs::write(scratch.at("Our film.vtt"), "changed since").unwrap();
    assert_eq!(film.finish(BODY, &captions()), Ok(("Our film".to_string(), true)));
    assert_eq!(scratch.text("Our film.srt"), "1");
    assert_eq!(scratch.text("Our film.vtt"), "changed since");
}

#[test]
fn takes_only_captions_beside_it() {
    let scratch = Scratch::new();
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.write(0, b"new").unwrap();
    let video = picked::film_parts("mp4:7", BODY.len()).unwrap();
    assert_eq!(film.finish(BODY, &video), Err(Code::Invalid));
    assert_eq!(film.finish(b"short", &captions()), Err(Code::Invalid));
    // Neither ended it.
    assert!(film.finish(BODY, &captions()).is_ok());
}

#[test]
fn clears_up_what_was_left_behind_and_nothing_else() {
    let scratch = Scratch::new();
    let notes = scratch.notes();
    // Ended part-way: the file is let go, and stays with its note.
    let mut film = scratch.start("Left.mp4").unwrap();
    film.write(0, b"half").unwrap();
    drop(film);
    assert_eq!((scratch.names("films").len(), scratch.names("notes").len()), (1, 1));

    // Another StoryStage is still making this one.
    let mut held = scratch.start("Held.mp4").unwrap();
    held.write(0, b"half").unwrap();
    // Notes that lead somewhere they shouldn't, and one whose disk isn't there.
    fs::write(scratch.at("Mine.mp4"), "mine").unwrap();
    let [wrong, folder, away] = [(); 3].map(|()| random_id().unwrap());
    notes.write(&wrong, &scratch.at("Mine.mp4")).unwrap();
    fs::create_dir(scratch.at(&part_name(&folder))).unwrap();
    notes.write(&folder, &scratch.at(&part_name(&folder))).unwrap();
    notes.write(&away, &scratch.0.join("no-disk").join(part_name(&away))).unwrap();
    fs::write(scratch.0.join("notes").join("readme.txt"), "not a note").unwrap();

    notes.clear_left_behind();
    let mut films = vec![part_name(&held.id), part_name(&folder), "Mine.mp4".to_string()];
    films.sort();
    assert_eq!(scratch.names("films"), films);
    let mut kept = vec![held.id.clone(), away, "readme.txt".to_string()];
    kept.sort();
    assert_eq!(scratch.names("notes"), kept);
    assert!(held.finish(BODY, &captions()).is_ok());
}

/// As on a disk that won't rename it through its handle.
#[test]
fn goes_into_its_place_by_its_path_once_it_is_let_go() {
    let scratch = Scratch::new();
    fs::write(scratch.at("Our film.mp4"), "old").unwrap();
    for (name, used) in [("Our film.mp4", "Our film"), ("New.mp4", "New")] {
        let mut film = scratch.start(name).unwrap();
        film.write(0, b"new").unwrap();
        film.let_go();
        assert_eq!(film.finish(BODY, &captions()), Ok((used.to_string(), true)));
        assert_eq!(scratch.text(name), "new");
    }
    // One that turned up isn't replaced this way either.
    let mut film = scratch.start("Later.mp4").unwrap();
    film.write(0, b"new").unwrap();
    film.let_go();
    fs::write(scratch.at("Later.mp4"), "theirs").unwrap();
    assert_eq!(film.finish(b"", &[]), Ok(("Later (2)".to_string(), true)));
    assert_eq!(scratch.text("Later.mp4"), "theirs");

    let mut film = scratch.start("Gone.mp4").unwrap();
    film.write(0, b"new").unwrap();
    film.let_go();
    film.discard();
    assert!(!scratch.names("films").iter().any(|name| name.ends_with(ENDING)));
    assert!(scratch.names("notes").is_empty());
}

#[cfg(unix)]
#[test]
fn never_follows_a_link() {
    let scratch = Scratch::new();
    fs::write(scratch.at("Mine.txt"), "mine").unwrap();
    std::os::unix::fs::symlink(scratch.at("Mine.txt"), scratch.at("Link.mp4")).unwrap();
    assert_eq!(scratch.start("Link.mp4").err(), Some(Code::Unreadable));

    // Something put in the part-file's place is neither renamed nor taken away.
    let mut film = scratch.start("Our film.mp4").unwrap();
    film.write(0, b"new").unwrap();
    fs::remove_file(&film.part).unwrap();
    std::os::unix::fs::symlink(scratch.at("Mine.txt"), &film.part).unwrap();
    assert!(film.finish(BODY, &captions()).is_err());
    let part = film.part.clone();
    film.discard();
    assert!(fs::symlink_metadata(part).is_ok());
    assert_eq!(scratch.text("Mine.txt"), "mine");
}

#[cfg(windows)]
mod on_windows {
    use std::os::windows::fs::OpenOptionsExt;

    use super::*;

    #[test]
    fn no_other_program_can_change_it_while_it_is_made() {
        let scratch = Scratch::new();
        let mut film = scratch.start("Our film.mp4").unwrap();
        film.write(0, b"new").unwrap();
        assert!(fs::OpenOptions::new().write(true).open(&film.part).is_err());
        assert!(fs::remove_file(&film.part).is_err());
        assert!(fs::rename(&film.part, scratch.at("moved")).is_err());
        // A virus checker may read it, if it lets StoryStage go on writing.
        let reading = fs::OpenOptions::new().read(true).share_mode(7).open(&film.part);
        assert!(reading.is_ok());
        assert!(film.finish(BODY, &captions()).is_ok(), "read while it was put in place");
        assert_eq!(scratch.text("Our film.mp4"), "new");
    }

    #[test]
    fn waits_for_a_player_that_has_the_old_film_open() {
        let scratch = Scratch::new();
        fs::write(scratch.at("Our film.mp4"), "old").unwrap();
        let mut film = scratch.start("Our film.mp4").unwrap();
        film.write(0, b"new").unwrap();
        for share in [1, 7] {
            let player =
                fs::OpenOptions::new().read(true).share_mode(share).open(scratch.at("Our film.mp4")).unwrap();
            assert_eq!(film.finish(BODY, &captions()), Err(Code::Locked), "shared as {share}");
            assert!(!film.is_being_made() && !film.is_in_place());
            drop(player);
        }
        // Moved by its path, it waits for a player too, and still says so in the end.
        assert!(!film.went_by_path());
        film.let_go();
        let player = fs::OpenOptions::new().read(true).share_mode(1).open(scratch.at("Our film.mp4")).unwrap();
        assert_eq!(film.finish(BODY, &captions()), Err(Code::Locked));
        drop(player);
        assert_eq!(film.finish(BODY, &captions()), Ok(("Our film".to_string(), true)));
        assert!(film.went_by_path());
        assert_eq!(scratch.text("Our film.mp4"), "new");
    }

    #[test]
    fn a_read_only_film_is_kept_and_the_new_one_goes_beside_it() {
        let scratch = Scratch::new();
        let old = scratch.at("Our film.mp4");
        fs::write(&old, "old").unwrap();
        let mut film = scratch.start("Our film.mp4").unwrap();
        film.write(0, b"new").unwrap();
        let mut permissions = fs::metadata(&old).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&old, permissions.clone()).unwrap();
        assert_eq!(film.finish(BODY, &captions()), Ok(("Our film (2)".to_string(), true)));
        assert_eq!(scratch.text("Our film.mp4"), "old");
        #[allow(clippy::permissions_set_readonly_false)]
        permissions.set_readonly(false);
        fs::set_permissions(&old, permissions).unwrap();
    }

    #[test]
    fn goes_into_a_deep_folder() {
        let scratch = Scratch::new();
        let deep = scratch.films().join("a".repeat(120)).join("b".repeat(120));
        fs::create_dir_all(&deep).unwrap();
        let mut film = FilmFile::start(&deep.join("Our film.mp4"), &scratch.notes()).unwrap();
        film.write(0, b"new").unwrap();
        assert_eq!(film.finish(BODY, &captions()), Ok(("Our film".to_string(), true)));
        assert_eq!(fs::read_to_string(deep.join("Our film.mp4")).unwrap(), "new");
    }
}
