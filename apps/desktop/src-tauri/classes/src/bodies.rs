//! A file's bytes where the webview can't send them raw (spec 05 section 6.4). Android's web view
//! doesn't show an app the body of a request, so there the studio sends Base64 text, and a big
//! body in parts (`packages/host/src/bodies.ts`).

use std::sync::{Mutex, PoisonError};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde_json::Value;

use crate::{Code, FILE_LIMIT};

/// The largest body: an exported film with its captions beside it, or any one file.
pub const BODY_LIMIT: usize = FILE_LIMIT + 16 * 1024 * 1024;

/// The most bodies held at once. A page that went away half-way leaves its own, and the oldest
/// goes first.
const HELD: usize = 4;

struct Held {
    id: String,
    total: usize,
    bytes: Vec<u8>,
}

/// The bodies whose parts are still arriving.
#[derive(Default)]
pub struct Parts(Mutex<Vec<Held>>);

impl Parts {
    fn held(&self) -> std::sync::MutexGuard<'_, Vec<Held>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// One part, in order. The first, at 0, starts the body again if there's one of that name.
    pub fn add(&self, id: &str, at: usize, total: usize, text: &str) -> Result<(), Code> {
        if total > BODY_LIMIT {
            return Err(Code::TooBig);
        }
        let part = decode(text)?;
        let mut held = self.held();
        if at == 0 {
            held.retain(|body| body.id != id);
            if held.len() >= HELD {
                held.remove(0);
            }
            let mut bytes = Vec::new();
            // Asked for once and whole: refused, rather than ending the app, if there's no room.
            bytes.try_reserve_exact(total).map_err(|_| Code::TooBig)?;
            held.push(Held { id: id.to_owned(), total, bytes });
        }
        let body = held.iter_mut().find(|body| body.id == id).ok_or(Code::Internal)?;
        if body.bytes.len() != at || body.total != total || part.len() > total - at {
            return Err(Code::Internal);
        }
        body.bytes.extend_from_slice(&part);
        Ok(())
    }

    pub fn forget(&self, id: &str) {
        self.held().retain(|body| body.id != id);
    }

    /// The whole body, once every part is here. It isn't held any more either way.
    fn take(&self, id: &str) -> Result<Vec<u8>, Code> {
        let mut held = self.held();
        let at = held.iter().position(|body| body.id == id).ok_or(Code::Internal)?;
        let body = held.remove(at);
        if body.bytes.len() == body.total { Ok(body.bytes) } else { Err(Code::Internal) }
    }

    /// A body that came as JSON: `{ "text": … }` for a small one, `{ "parts": id }` for a big one.
    pub fn body(&self, json: &Value) -> Result<Vec<u8>, Code> {
        if let Some(text) = json.get("text").and_then(Value::as_str) {
            return decode(text);
        }
        self.take(json.get("parts").and_then(Value::as_str).ok_or(Code::Internal)?)
    }
}

fn decode(text: &str) -> Result<Vec<u8>, Code> {
    STANDARD.decode(text).map_err(|_| Code::Internal)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn part(bytes: &[u8]) -> String {
        STANDARD.encode(bytes)
    }

    #[test]
    fn a_small_body_is_its_text() {
        let parts = Parts::default();
        assert_eq!(parts.body(&json!({ "text": "AP8Q" })), Ok(vec![0, 255, 16]));
        assert_eq!(parts.body(&json!({ "text": "" })), Ok(vec![]));
        assert_eq!(parts.body(&json!({ "text": "not base64" })), Err(Code::Internal));
        // What Tauri makes of raw bytes on Android, which would be many times their size.
        assert_eq!(parts.body(&json!([0, 255, 16])), Err(Code::Internal));
    }

    #[test]
    fn a_big_body_is_its_parts_in_order_and_taken_once() {
        let parts = Parts::default();
        parts.add("a", 0, 5, &part(&[1, 2, 3])).unwrap();
        parts.add("b", 0, 1, &part(&[9])).unwrap();
        parts.add("a", 3, 5, &part(&[4, 5])).unwrap();
        assert_eq!(parts.body(&json!({ "parts": "a" })), Ok(vec![1, 2, 3, 4, 5]));
        assert_eq!(parts.body(&json!({ "parts": "a" })), Err(Code::Internal));
        assert_eq!(parts.body(&json!({ "parts": "b" })), Ok(vec![9]));
    }

    #[test]
    fn a_body_with_a_part_missing_out_of_order_or_too_long_is_refused() {
        let parts = Parts::default();
        parts.add("a", 0, 5, &part(&[1, 2, 3])).unwrap();
        assert_eq!(parts.add("a", 4, 5, &part(&[5])), Err(Code::Internal));
        assert_eq!(parts.add("a", 3, 6, &part(&[4])), Err(Code::Internal));
        assert_eq!(parts.add("a", 3, 5, &part(&[4, 5, 6])), Err(Code::Internal));
        assert_eq!(parts.add("never started", 3, 5, &part(&[4])), Err(Code::Internal));
        assert_eq!(parts.body(&json!({ "parts": "a" })), Err(Code::Internal));
        assert_eq!(parts.add("a", 0, BODY_LIMIT + 1, ""), Err(Code::TooBig));
    }

    #[test]
    fn what_a_page_left_behind_goes_and_a_body_can_be_forgotten() {
        let parts = Parts::default();
        for id in ["a", "b", "c", "d", "e"] {
            parts.add(id, 0, 1, &part(&[7])).unwrap();
        }
        assert_eq!(parts.body(&json!({ "parts": "a" })), Err(Code::Internal));
        parts.forget("b");
        assert_eq!(parts.body(&json!({ "parts": "b" })), Err(Code::Internal));
        assert_eq!(parts.body(&json!({ "parts": "e" })), Ok(vec![7]));
    }
}
