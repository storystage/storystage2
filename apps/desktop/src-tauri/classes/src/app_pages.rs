//! The pages the app's window may show: the app's own (spec 05 section 7b). The studio is served
//! from the app itself, so a navigation anywhere else (a plain link, or `location` set to an
//! address) would put an outside page where the studio was. The shell refuses it instead.

/// Where Tauri serves the studio: `tauri://localhost` on a Mac, an iPad and Linux, and
/// `http://tauri.localhost` on Windows and Android (`https` if a build ever turns that on).
pub const APP_ORIGINS: [&str; 3] = ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"];

/// Whether the window may go to `url`, as the webview gives it: parsed, so `http://tauri.localhost`
/// comes as `http://tauri.localhost/`. `tauri://localhost` comes as it is, with no `/`, because
/// only addresses like `http` are given one, and that's how the app's first page is asked for on a
/// Mac and an iPad.
///
/// It may go to:
/// - a page of the app itself, or of the dev server at `dev_origin` (only in `tauri dev`);
/// - a `blob:` of one of those, such as the problem report's Save;
/// - `about:blank` or `about:srcdoc`, which a frame inside the page may load on a Mac, an iPad or
///   Linux, where the check is asked for frames as well.
///
/// The origin must be the whole address or be followed by `/`, so a port, a longer host or a user
/// name (as in `http://tauri.localhost@example.org/`) isn't the app's.
pub fn may_navigate(url: &str, dev_origin: Option<&str>) -> bool {
    if url == "about:blank" || url == "about:srcdoc" {
        return true;
    }
    let page = url.strip_prefix("blob:").unwrap_or(url);
    APP_ORIGINS
        .iter()
        .copied()
        .chain(dev_origin)
        .any(|origin| page.strip_prefix(origin).is_some_and(|rest| rest.is_empty() || rest.starts_with('/')))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_apps_own_pages() {
        for url in [
            "tauri://localhost",
            "tauri://localhost/",
            "tauri://localhost/index.html?example",
            "http://tauri.localhost/",
            "http://tauri.localhost/?example#scene",
            "https://tauri.localhost/index.html",
            "blob:http://tauri.localhost/0b0c3f1e-6e7d-4a59-9a43-6a0f5d2a7f10",
            "blob:tauri://localhost/0b0c3f1e-6e7d-4a59-9a43-6a0f5d2a7f10",
            "about:blank",
            "about:srcdoc",
        ] {
            assert!(may_navigate(url, None), "{url}");
        }
    }

    #[test]
    fn anywhere_else() {
        for url in [
            "https://example.org/",
            "https://creativecommons.org/licenses/by/4.0/",
            "http://tauri.localhost@example.org/",
            "http://tauri.localhost.example.org/",
            "http://tauri.localhost:8080/",
            "tauri://localhostx/",
            "tauri://localhostx",
            "tauri://localhost.example.org",
            "tauri://localhost@example.org",
            "tauri://localhost:8080",
            "tauri://localhost%2f@example.org",
            "tauri://LOCALHOST.example.org",
            "tauri://user@localhost",
            "http://localhost",
            "http://localhost/",
            "tauri://example.org/",
            "blob:https://example.org/0b0c3f1e",
            "http://localhost:5173/",
            "data:text/html,<p>hi</p>",
            "file:///C:/Windows/",
            "javascript:alert(1)",
            "about:config",
            "",
        ] {
            assert!(!may_navigate(url, None), "{url}");
        }
    }

    #[test]
    fn the_dev_server_only_when_given() {
        let dev = Some("http://localhost:5173");
        assert!(may_navigate("http://localhost:5173/", dev));
        assert!(may_navigate("http://localhost:5173/src/main.tsx?example", dev));
        assert!(may_navigate("blob:http://localhost:5173/0b0c3f1e", dev));
        assert!(!may_navigate("http://localhost:5174/", dev));
        assert!(!may_navigate("http://localhost:5173.example.org/", dev));
        assert!(!may_navigate("https://example.org/", dev));
        assert!(!may_navigate("http://localhost:5173/", None));
    }
}
