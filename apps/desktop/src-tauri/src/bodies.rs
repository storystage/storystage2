//! The bytes of a file the studio sends (spec 05 section 6.4): a raw body, or on Android, where
//! Tauri can't give one, Base64 text in parts. The rules are in `storystage_classes::bodies`.

use std::borrow::Cow;

use storystage_classes::bodies::Parts;
use storystage_classes::Code;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;

/// The body's bytes, however they came.
pub fn bytes<'a>(request: &'a Request<'_>, parts: &Parts) -> Result<Cow<'a, [u8]>, &'static str> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(Cow::Borrowed(bytes)),
        InvokeBody::Json(json) => parts.body(json).map(Cow::Owned).map_err(Code::name),
    }
}

/// How bytes arrive here. The studio asks once, with a body of one byte.
#[tauri::command]
pub fn body_kind(request: Request<'_>) -> &'static str {
    match request.body() {
        InvokeBody::Raw(_) => "raw",
        InvokeBody::Json(_) => "text",
    }
}

/// One part of a big body, where bytes arrive as text.
#[tauri::command(async)]
pub fn body_part(
    parts: State<'_, Parts>,
    id: String,
    at: usize,
    total: usize,
    text: String,
) -> Result<(), &'static str> {
    parts.add(&id, at, total, &text).map_err(Code::name)
}

/// Forgets a body that won't be sent after all.
#[tauri::command]
pub fn body_drop(parts: State<'_, Parts>, id: String) {
    parts.forget(&id);
}
