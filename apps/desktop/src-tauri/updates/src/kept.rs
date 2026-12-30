//! The files a small update leaves alone (spec 05 section 4.10): everything in the app's
//! `backstage` and `speech` folders. The build lists them (`scripts/kept-files.mjs`).

use std::fs;
use std::path::Path;

/// The app's own list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeptFiles<'a> {
    number: &'a str,
    files: Vec<(&'a str, u64)>,
}

impl<'a> KeptFiles<'a> {
    /// `None` for a build with no list, or one that isn't whole. It then takes full updates only.
    pub fn read(list: &'a str) -> Option<Self> {
        let mut lines = list.lines();
        let number = lines.next()?;
        if number.len() != 64 || !number.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return None;
        }
        let files = lines
            .map(|line| {
                let (bytes, path) = line.split_once(' ')?;
                Some((path, bytes.parse().ok()?))
            })
            .collect::<Option<Vec<_>>>()?;
        (!files.is_empty()).then_some(Self { number, files })
    }

    /// The kept number: the same for two builds only if their kept files are the same.
    pub fn number(&self) -> &'a str {
        self.number
    }

    /// Whether every one is in the app's `folder`, at its right size.
    pub fn all_in(&self, folder: &Path) -> bool {
        self.files.iter().all(|(path, bytes)| {
            fs::metadata(folder.join(path)).is_ok_and(|file| file.is_file() && file.len() == *bytes)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NUMBER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    #[test]
    fn a_list_is_whole_or_it_is_not_used() {
        let list = format!("{NUMBER}\n3 backstage/an owl/model.glb\n0 speech/empty.bin\n");
        let kept = KeptFiles::read(&list).unwrap();
        assert_eq!(kept.number(), NUMBER);
        assert_eq!(kept.files, [("backstage/an owl/model.glb", 3), ("speech/empty.bin", 0)]);
        for bad in ["", "\n", "3 backstage/a.glb\n", NUMBER] {
            assert_eq!(KeptFiles::read(bad), None, "{bad:?}");
        }
        assert_eq!(KeptFiles::read(&format!("{NUMBER}\n3 a\nx b\n")), None);
    }

    #[test]
    fn every_file_has_to_be_there_at_its_size() {
        let folder = std::env::temp_dir().join(format!("storystage-kept-{}", std::process::id()));
        fs::create_dir_all(folder.join("backstage/an owl")).unwrap();
        fs::create_dir_all(folder.join("speech")).unwrap();
        fs::write(folder.join("backstage/an owl/model.glb"), "owl").unwrap();
        fs::write(folder.join("speech/voice.bin"), "voice").unwrap();
        let list = format!("{NUMBER}\n3 backstage/an owl/model.glb\n5 speech/voice.bin\n");
        let kept = KeptFiles::read(&list).unwrap();
        assert!(kept.all_in(&folder));
        fs::write(folder.join("speech/voice.bin"), "voic").unwrap();
        assert!(!kept.all_in(&folder), "cut short");
        fs::remove_file(folder.join("speech/voice.bin")).unwrap();
        assert!(!kept.all_in(&folder), "gone");
        fs::create_dir(folder.join("speech/voice.bin")).unwrap();
        assert!(!kept.all_in(&folder), "a folder in its place");
        fs::remove_dir_all(&folder).unwrap();
    }
}
