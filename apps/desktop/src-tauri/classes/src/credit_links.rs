//! The links the app may open in the system's browser: the shipped credits' (spec 05 section
//! 7b; spec 07 section 9.6a), Help and guides' two pages and About's privacy notice. About lists
//! each shipped model's and shelf sound's credit, with a link to its licence's deed and to its own
//! page, and the voices' credits with their licences (decision 0083); Settings, Help and guides
//! links to the teacher guide and the teacher pack (workplan 12.6), and About to the privacy
//! notice (the stores ask for it inside the app; D's store review, #993). The native layer opens a
//! link only if it is exactly one of those, so the webview can't use the app to open anything
//! else.

use std::collections::BTreeSet;

/// Each licence's deed, as `LICENCE_LINKS` in `packages/backstage/src/credits.ts` gives it. A test
/// reads that file and keeps the two the same.
pub const LICENCE_PAGES: [&str; 7] = [
    "https://creativecommons.org/publicdomain/zero/1.0/",
    "https://creativecommons.org/licenses/by/3.0/",
    "https://creativecommons.org/licenses/by/4.0/",
    "https://creativecommons.org/licenses/by-sa/4.0/",
    "https://creativecommons.org/licenses/by-nc/4.0/",
    "https://vrm.dev/licenses/1.0/",
    "https://github.com/TheAliceProject/alice3/blob/develop/License.txt",
];

/// The voices' links not already in `LICENCE_PAGES`: Kokoro's Apache 2.0, as `VOICES_CREDIT`
/// in `packages/export/src/film/credits.ts` gives it, and the pages of the two sets of recordings
/// it was trained on in part, Koniwa's repository and the SIWIS database's DOI, as
/// `VOICE_TRAINING_CREDITS` give them in `source` (decision 0083). A test reads that file: every
/// link written there in quotes, in any field (a licence's `url`, a credit's `source`), must be here
/// or in `LICENCE_PAGES`, and each of these must be written there.
pub const VOICE_PAGES: [&str; 3] = [
    "https://www.apache.org/licenses/LICENSE-2.0",
    // Where the voices' CC BY training recordings came from, About's links (the owner's card of
    // 4 Dec 2026, decision 0083): Koniwa's repository and the SIWIS database's DOI.
    "https://github.com/koniwa/koniwa",
    "https://doi.org/10.7488/ds/1705",
];

/// Settings' pages on storystage.org: Help and guides' teacher guide and teacher pack, and About's
/// privacy notice, as `apps/studio/src/settings/help-links.json` gives them. A test reads that file
/// and keeps the two the same, so a change there opens nothing new until it is made here too.
pub const HELP_PAGES: [&str; 3] = [
    "https://storystage.org/teacher-guide/",
    "https://storystage.org/teacher-pack/",
    "https://storystage.org/privacy-policy/",
];

/// The longest link opened. The manifest's are far shorter.
const LONGEST: usize = 2048;

/// A plain `https` link: printable ASCII with none of the characters a URL never has unescaped,
/// so nothing in it can be read as anything but one address.
pub fn is_plain_https(url: &str) -> bool {
    url.len() <= LONGEST
        && url.starts_with("https://")
        && url.len() > "https://".len()
        && url.bytes().all(|b| (0x21..=0x7e).contains(&b) && !b"\"<>\\^`{|}".contains(&b))
}

/// Every link About and Help and guides show: each licence's deed, the voices' links, Help and
/// guides' two pages, and the `source.url` of each item and shelf sound in the shipped
/// `backstage.json`. Only plain `https` links count. A manifest that can't be read gives the
/// licences and the help pages alone.
pub fn shipped_links(manifest: &[u8]) -> BTreeSet<String> {
    let mut links: BTreeSet<String> = LICENCE_PAGES
        .iter()
        .chain(VOICE_PAGES.iter())
        .chain(HELP_PAGES.iter())
        .map(|page| page.to_string())
        .collect();
    let Ok(manifest) = serde_json::from_slice::<serde_json::Value>(manifest) else { return links };
    for list in ["items", "sounds"] {
        let Some(entries) = manifest[list].as_array() else { continue };
        for entry in entries {
            if let Some(url) = entry["source"]["url"].as_str() {
                if is_plain_https(url) {
                    links.insert(url.to_string());
                }
            }
        }
    }
    links
}

/// Whether the app may open `url`: a plain `https` link, exactly one of `links`.
pub fn may_open(url: &str, links: &BTreeSet<String>) -> bool {
    is_plain_https(url) && links.contains(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    const MANIFEST: &str = r#"{
        "items": [
            { "id": "a", "source": { "url": "https://kenney.nl/assets/animal-pack" } },
            { "id": "b" },
            { "id": "c", "source": { "url": "file:///C:/Windows/System32/calc.exe" } },
            { "id": "d", "source": { "url": "https://example.org/a b" } }
        ],
        "sounds": [
            { "id": "s", "source": { "url": "https://freesound.org/s/12345/", "retrieved": "2026-11-22" } }
        ]
    }"#;

    #[test]
    fn opens_the_shipped_credits_links() {
        let links = shipped_links(MANIFEST.as_bytes());
        for url in [
            "https://kenney.nl/assets/animal-pack",
            "https://freesound.org/s/12345/",
            "https://creativecommons.org/licenses/by/4.0/",
            "https://vrm.dev/licenses/1.0/",
            "https://www.apache.org/licenses/LICENSE-2.0",
            "https://github.com/koniwa/koniwa",
            "https://doi.org/10.7488/ds/1705",
            "https://storystage.org/teacher-guide/",
            "https://storystage.org/teacher-pack/",
            "https://storystage.org/privacy-policy/",
        ] {
            assert!(may_open(url, &links), "{url}");
        }
    }

    #[test]
    fn opens_nothing_else() {
        let links = shipped_links(MANIFEST.as_bytes());
        for url in [
            "https://example.com/",
            "https://kenney.nl/assets/animal-pack/../../evil",
            "https://kenney.nl/assets/animal-pack ",
            "http://kenney.nl/assets/animal-pack",
            "HTTPS://kenney.nl/assets/animal-pack",
            "file:///C:/Windows/System32/calc.exe",
            "https://example.org/a b",
            "https://storystage.org/",
            "https://storystage.org/teacher-guide",
            "https://storystage.org/teacher-guide/../../evil",
            "https://www.apache.org/licenses/LICENSE-2.0/",
            "http://www.apache.org/licenses/LICENSE-2.0",
            "https://www.apache.org/",
            "http://storystage.org/teacher-pack/",
            "https://storystage.org/privacy-policy",
            "",
        ] {
            assert!(!may_open(url, &links), "{url:?}");
        }
    }

    #[test]
    fn a_manifest_that_cant_be_read_leaves_the_licences_and_help_pages() {
        let links = shipped_links(b"not json");
        assert_eq!(links.len(), LICENCE_PAGES.len() + VOICE_PAGES.len() + HELP_PAGES.len());
        assert!(may_open("https://www.apache.org/licenses/LICENSE-2.0", &links));
        assert!(may_open("https://creativecommons.org/publicdomain/zero/1.0/", &links));
        assert!(may_open("https://storystage.org/teacher-pack/", &links));
    }

    #[test]
    fn only_plain_https_links_count() {
        assert!(is_plain_https("https://creativecommons.org/licenses/by-sa/4.0/"));
        assert!(is_plain_https("https://freesound.org/people/a_b-c/sounds/1/?x=%20"));
        for url in [
            "https://",
            "javascript:alert(1)",
            "https://a.org/\"onclick",
            "https://a.org/\n",
            "https://a.org/é",
            "https://a.org/`calc`",
            "https://a.org/a|b",
        ] {
            assert!(!is_plain_https(url), "{url:?}");
        }
        assert!(!is_plain_https(&format!("https://a.org/{}", "a".repeat(LONGEST))));
    }

    #[test]
    fn the_licence_pages_match_the_studios() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../../packages/backstage/src/credits.ts");
        let source = std::fs::read_to_string(path).expect("packages/backstage/src/credits.ts");
        let start = source.find("export const LICENCE_LINKS").expect("LICENCE_LINKS");
        let block = &source[start..start + source[start..].find("};").expect("its end")];
        let studio: BTreeSet<&str> = block
            .split("url: '")
            .skip(1)
            .map(|rest| &rest[..rest.find('\'').expect("a closing quote")])
            .collect();
        let native: BTreeSet<&str> = LICENCE_PAGES.into_iter().collect();
        assert_eq!(studio, native);
    }

    #[test]
    fn the_voice_pages_match_the_film_credits() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../../packages/export/src/film/credits.ts");
        let source = std::fs::read_to_string(path).expect("packages/export/src/film/credits.ts");
        // Every link written in the file in quotes, whatever its field; the others come from
        // `LICENCE_LINKS`. An `http` link is caught too, and fails: the app opens none.
        let mut written: BTreeSet<&str> = BTreeSet::new();
        for quote in ['\'', '"', '`'] {
            for scheme in ["https://", "http://"] {
                let opening = format!("{quote}{scheme}");
                for (at, _) in source.match_indices(&opening) {
                    let rest = &source[at + 1..];
                    written.insert(&rest[..rest.find(quote).expect("a closing quote")]);
                }
            }
        }
        assert!(!written.is_empty(), "VOICES_CREDIT's licence link");
        for url in &written {
            assert!(LICENCE_PAGES.contains(url) || VOICE_PAGES.contains(url), "{url} isn't one the app opens");
        }
        for page in VOICE_PAGES {
            assert!(written.contains(page), "{page} isn't in the film credits any more");
            assert!(is_plain_https(page), "{page}");
        }
    }

    #[test]
    fn the_help_pages_match_the_studios() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../studio/src/settings/help-links.json");
        let source = std::fs::read_to_string(path).expect("apps/studio/src/settings/help-links.json");
        let json: serde_json::Value = serde_json::from_str(&source).expect("help-links.json is JSON");
        let entries = json.as_object().expect("an object");
        let studio: BTreeSet<&str> =
            entries.values().map(|url| url.as_str().expect("each value a string")).collect();
        assert_eq!(studio.len(), entries.len(), "no address twice");
        let native: BTreeSet<&str> = HELP_PAGES.into_iter().collect();
        assert_eq!(studio, native);
        for page in HELP_PAGES {
            assert!(is_plain_https(page) && page.starts_with("https://storystage.org/"), "{page}");
        }
    }
}
