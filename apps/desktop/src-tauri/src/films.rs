//! An exported film written to the disk as it's made (11.11; spec 05 section 6.5), in the Windows
//! and Mac apps. The Save window opens from Rust, as `picker.rs`'s do, so the webview never holds a
//! path: it gets a session, and sends pieces. The rules are in `storystage_classes::film_file`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::Serialize;
use storystage_classes::bodies::Parts;
use storystage_classes::film_file::{random_id, FilmFile, PartNotes};
use storystage_classes::{picked, Code};
use tauri::ipc::Request;
use tauri::{AppHandle, Manager, State};

use crate::bodies;
use crate::picker::{header, CANCELLED, FILES_HEADER, NAME_HEADER, SESSION_HEADER};
use crate::writing::{Guard, Writing};

/// The header with where a piece goes, in bytes from the film's start.
const AT_HEADER: &str = "x-storystage-at";

struct Film {
    /// None once it's been taken away.
    file: Option<FilmFile>,
    /// Until the film is in its place, no update starts.
    writing: Option<Guard>,
}

/// The films under way: one being made, and perhaps an earlier one that waits for its place, as the
/// old film is open in a player, or for its captions.
#[derive(Default)]
pub struct Films(Mutex<HashMap<String, Arc<Mutex<Film>>>>);

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Waits for what's under way, so a Cancel never cuts in while the film goes into its place.
fn discard(film: &Mutex<Film>) {
    let mut film = lock(film);
    if let Some(file) = film.file.take() {
        file.discard();
    }
    film.writing = None;
}

impl Films {
    fn get(&self, session: &str) -> Result<Arc<Mutex<Film>>, &'static str> {
        lock(&self.0).get(session).cloned().ok_or(Code::Invalid.name())
    }

    /// Whether one is still being made.
    fn busy(films: &HashMap<String, Arc<Mutex<Film>>>) -> bool {
        films.values().any(|film| lock(film).file.as_ref().is_some_and(FilmFile::is_being_made))
    }

    /// The studio's page has just started, so no film of an earlier page can go on.
    pub fn forget_all(&self) {
        let films = std::mem::take(&mut *lock(&self.0));
        films.values().for_each(|film| discard(film));
    }
}

fn notes(app: &AppHandle) -> Result<PartNotes, Code> {
    let folder = app.path().app_local_data_dir().map_err(|_| Code::Internal)?;
    Ok(PartNotes::new(folder.join("film-parts")))
}

/// Takes away the part-files left behind when the app was ended part-way. On its own thread, as a
/// disk may be slow to answer.
#[cfg(desktop)]
pub fn clear_left_behind(app: &AppHandle) {
    if let Ok(notes) = notes(app) {
        std::thread::spawn(move || notes.clear_left_behind());
    }
}

/// `None` when the person closed the Save window.
#[cfg(desktop)]
fn choose(app: &AppHandle, name: &str) -> Option<std::path::PathBuf> {
    use tauri_plugin_dialog::DialogExt;

    let window = app.dialog().file().add_filter("Film", &["mp4"]).set_file_name(format!("{name}.mp4"));
    window.blocking_save_file().and_then(|path| path.into_path().ok())
}

/// `picker_kind` doesn't offer it there (spec 05 section 6.5).
#[cfg(mobile)]
fn choose(_: &AppHandle, _: &str) -> Option<std::path::PathBuf> {
    None
}

/// The room where the film is going, for this person, if the system says.
#[cfg(desktop)]
fn free(file: &FilmFile) -> Option<u64> {
    storystage_updates::free_space(file.folder()).ok()
}

#[cfg(mobile)]
fn free(_: &FilmFile) -> Option<u64> {
    None
}

#[derive(Serialize)]
pub struct Started {
    session: String,
    free: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    name: String,
    captions: bool,
    /// The disk refused to move it through its handle, so it went by its path.
    by_path: bool,
}

/// The person picks where the film goes; `cancelled` if they close the window. `invalid` while
/// another film is being made.
#[tauri::command]
pub async fn picker_film_start(
    app: AppHandle,
    request: Request<'_>,
    films: State<'_, Films>,
    writing: State<'_, Writing>,
) -> Result<Started, &'static str> {
    let guard = writing.start()?;
    let name = header(&request, NAME_HEADER)?;
    if !picked::is_plain_name(&name) || !picked::is_plain_name(&format!("{name}.mp4")) {
        return Err(Code::Invalid.name());
    }
    if Films::busy(&lock(&films.0)) {
        return Err(Code::Invalid.name());
    }
    let chosen = choose(&app, &name).ok_or(CANCELLED)?;
    // Again, as another window may have been open meanwhile. Held until this one is among them.
    let mut films = lock(&films.0);
    if Films::busy(&films) {
        return Err(Code::Invalid.name());
    }
    let session = random_id().map_err(Code::name)?;
    let file = FilmFile::start(&chosen, &notes(&app).map_err(Code::name)?).map_err(Code::name)?;
    let free = free(&file);
    let film = Film { file: Some(file), writing: Some(guard) };
    films.insert(session.clone(), Arc::new(Mutex::new(film)));
    Ok(Started { session, free })
}

/// A piece of the film, as the raw body.
#[tauri::command]
pub async fn picker_film_write(
    request: Request<'_>,
    films: State<'_, Films>,
    parts: State<'_, Parts>,
) -> Result<(), &'static str> {
    let bytes = bodies::bytes(&request, &parts)?;
    let at = header(&request, AT_HEADER)?.parse::<u64>().map_err(|_| Code::Invalid.name())?;
    let film = films.get(&header(&request, SESSION_HEADER)?)?;
    let mut film = lock(&film);
    film.file.as_mut().ok_or(Code::Invalid).and_then(|file| file.write(at, &bytes)).map_err(Code::name)
}

/// Puts the film in its place and its captions, the raw body, beside it. `locked`, as the old film
/// is open in a player, can be asked again, and so can captions that aren't all there.
#[tauri::command]
pub async fn picker_film_finish(
    request: Request<'_>,
    films: State<'_, Films>,
    writing: State<'_, Writing>,
    parts: State<'_, Parts>,
) -> Result<Finished, &'static str> {
    // For the captions, if the film is in its place already.
    let _writing = writing.start()?;
    let body = bodies::bytes(&request, &parts)?;
    // A film may have none, and then there's no list.
    let list = header(&request, FILES_HEADER).unwrap_or_default();
    let captions = if list.is_empty() {
        Vec::new()
    } else {
        picked::film_parts(&list, body.len()).map_err(Code::name)?
    };
    let body: &[u8] = if captions.is_empty() { &[] } else { &body };
    let session = header(&request, SESSION_HEADER)?;
    let found = films.get(&session)?;
    let (name, captions, by_path) = {
        let mut film = lock(&found);
        let file = film.file.as_mut().ok_or(Code::Invalid.name())?;
        let done = file.finish(body, &captions);
        let by_path = file.went_by_path();
        if file.is_in_place() {
            film.writing = None;
        }
        let (name, captions) = done.map_err(Code::name)?;
        (name, captions, by_path)
    };
    if captions {
        lock(&films.0).remove(&session);
    }
    Ok(Finished { name, captions, by_path })
}

/// Takes away what was written, unless the film is in its place. A session that's done with, or was
/// taken away before, is nothing to do.
#[tauri::command(async)]
pub fn picker_film_discard(films: State<'_, Films>, session: String) {
    let taken = lock(&films.0).remove(&session);
    if let Some(film) = taken {
        discard(&film);
    }
}
