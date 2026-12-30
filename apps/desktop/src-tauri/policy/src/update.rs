//! Which build a device should be on (spec 05 section 4.3). Decisions only, so every row of the
//! table can be tested: fetching and installing are in the app's `updates` module.

use std::cmp::Ordering;
use std::collections::HashMap;

use serde::Deserialize;
use serde_json::{json, Value};

use crate::{is_version, UpdateChannel, UpdatePolicy};

/// Update files are static: there is no StoryStage server (4.2).
const UPDATE_HOST: &str = "https://github.com/storystage/storystage2/releases/download";

/// Our own fields in a manifest, beside Tauri's (4.3).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Rollout {
    /// The percentage of devices offered this build.
    #[serde(default = "every_device")]
    pub rollout: u8,
    /// Versions pulled from the channel.
    #[serde(default)]
    pub withdrawn: Vec<String>,
    /// Why each of them was, for the person using it. Not signed: see `plain_text`.
    #[serde(default, rename = "withdrawnReasons")]
    pub reasons: HashMap<String, String>,
}

impl Rollout {
    /// Why the installed version was withdrawn, or `None` if it wasn't. Empty if nobody said.
    pub fn why_withdrawn(&self, installed: &str) -> Option<String> {
        self.withdrawn.iter().any(|version| version == installed).then(|| {
            self.reasons.get(installed).map(|reason| plain_text(reason)).unwrap_or_default()
        })
    }
}

fn every_device() -> u8 {
    100
}

impl Default for Rollout {
    fn default() -> Self {
        Self { rollout: every_device(), withdrawn: Vec::new(), reasons: HashMap::new() }
    }
}

/// The file to read for this policy, or `None` if the device shouldn't check at all.
pub fn manifest_url(policy: &UpdatePolicy) -> Option<String> {
    if let Some(pin) = &policy.pin {
        if policy.channel == UpdateChannel::Off {
            return None;
        }
        return Some(format!("{UPDATE_HOST}/v{pin}/latest.json"));
    }
    match policy.channel {
        UpdateChannel::Stable => Some(format!("{UPDATE_HOST}/channel-stable/latest.json")),
        UpdateChannel::Pilot => Some(format!("{UPDATE_HOST}/channel-pilot/latest.json")),
        UpdateChannel::Off => None,
    }
}

fn parts(version: &str) -> Option<[u64; 3]> {
    if !is_version(version) {
        return None;
    }
    let mut numbers = version.split('.').map(|part| part.parse().unwrap_or(0));
    Some([numbers.next()?, numbers.next()?, numbers.next()?])
}

/// `UPDATE_TEXT_LIMIT` in `packages/host/src/updates.ts`.
const TEXT_LIMIT: usize = 600;

/// Words from the manifest, which isn't signed (4.5): cut short, with no control characters and
/// none that turn the direction of text round to disguise it.
pub fn plain_text(text: &str) -> String {
    let turns_text = |c: char| {
        matches!(c, '\u{061C}' | '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
    };
    text.chars()
        .map(|c| if c == '\n' || c == '\t' { ' ' } else { c })
        .filter(|c| !c.is_control() && !turns_text(*c))
        .take(TEXT_LIMIT)
        .collect()
}

/// What the manifest's build is to this device.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Offer {
    /// Stay on this version.
    Stay,
    /// A newer build that the rollout hasn't brought here yet. Never called "up to date".
    OnItsWay,
    /// A newer build, or the one the school holds this device on.
    Move,
    /// The build to use instead of this one, which was withdrawn.
    Replace,
}

/// The table in 4.3, for the daily look and the buttons alike.
pub fn offer(
    policy: &UpdatePolicy,
    installed: &str,
    offered: &str,
    fields: &Rollout,
    bucket: u8,
) -> Offer {
    if should_move(policy, installed, offered, fields, bucket) {
        let withdrawn = fields.withdrawn.iter().any(|version| version == installed);
        return if withdrawn && policy.pin.is_none() { Offer::Replace } else { Offer::Move };
    }
    // Would every device have been offered it?
    let everywhere = Rollout { rollout: 100, ..fields.clone() };
    if fields.rollout <= 100 && should_move(policy, installed, offered, &everywhere, 0) {
        return Offer::OnItsWay;
    }
    Offer::Stay
}

/// Whether updates install without being asked for, and whether the school chose that (4.1).
/// `kept` is what the person chose in Settings.
pub fn automatic(policy: &UpdatePolicy, kept: bool) -> (bool, bool) {
    match policy.automatic {
        Some(chosen) => (chosen, true),
        None => (kept, false),
    }
}

/// The table in 4.3. `bucket` is this install's random number from 0 to 99. Anything that
/// can't be understood means stay where you are.
pub fn should_move(
    policy: &UpdatePolicy,
    installed: &str,
    offered: &str,
    fields: &Rollout,
    bucket: u8,
) -> bool {
    if policy.channel == UpdateChannel::Off || fields.rollout > 100 {
        return false;
    }
    let (Some(installed_parts), Some(offered_parts)) = (parts(installed), parts(offered)) else {
        return false;
    };
    if let Some(pin) = &policy.pin {
        return offered == pin && offered != installed;
    }
    let withdrawn = fields.withdrawn.iter().any(|version| version == installed);
    match offered_parts.cmp(&installed_parts) {
        // A version known to be bad isn't kept waiting. 0 still holds a build back from everyone.
        Ordering::Greater => bucket < fields.rollout || (withdrawn && fields.rollout > 0),
        Ordering::Less => withdrawn,
        Ordering::Equal => false,
    }
}

/// The manifest's entry for the setup .exe on Windows.
const SETUP: &str = "windows-x86_64-nsis";

/// The small installer in that entry (4.10). Tauri's updater ignores it.
#[derive(Deserialize)]
struct Small {
    url: String,
    signature: String,
    bytes: u64,
    /// The kept number it was built for.
    kept: String,
}

/// The manifest with the build's small installer in the full one's place, if it has one for the
/// kept files this app has.
pub fn with_small(manifest: &Value, kept: &str) -> Option<Value> {
    let small = manifest.get("platforms")?.get(SETUP)?.get("small")?;
    let small: Small = serde_json::from_value(small.clone()).ok()?;
    if small.kept != kept {
        return None;
    }
    let mut manifest = manifest.clone();
    manifest["platforms"][SETUP] =
        json!({ "url": small.url, "signature": small.signature, "bytes": small.bytes });
    Some(manifest)
}

/// Whether `offered` is a newer version than `installed`. Going back always takes the full
/// installer (4.10).
pub fn is_newer(installed: &str, offered: &str) -> bool {
    matches!((parts(installed), parts(offered)), (Some(from), Some(to)) if to > from)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy(channel: UpdateChannel, pin: Option<&str>) -> UpdatePolicy {
        UpdatePolicy { channel, pin: pin.map(str::to_string), automatic: None }
    }

    fn fields(rollout: u8, withdrawn: &[&str]) -> Rollout {
        let withdrawn = withdrawn.iter().map(|v| v.to_string()).collect();
        Rollout { rollout, withdrawn, ..Rollout::default() }
    }

    const STABLE: UpdateChannel = UpdateChannel::Stable;

    #[test]
    fn a_small_installer_takes_the_full_ones_place_only_for_the_same_kept_files() {
        let full = json!({ "url": "https://a/full.exe", "signature": "F", "bytes": 600 });
        let mut entry = full.clone();
        entry["small"] =
            json!({ "url": "https://a/small.exe", "signature": "S", "bytes": 16, "kept": "ab" });
        let manifest = json!({
            "version": "1.0.1",
            "rollout": 10,
            "platforms": { "windows-x86_64": full, SETUP: entry },
        });
        let small = with_small(&manifest, "ab").unwrap();
        let mut expected = manifest.clone();
        expected["platforms"][SETUP] =
            json!({ "url": "https://a/small.exe", "signature": "S", "bytes": 16 });
        assert_eq!(small, expected, "nothing else changes");
        assert_eq!(with_small(&manifest, "cd"), None);
        assert_eq!(with_small(&small, "ab"), None, "a build with no small one");
        let mut broken = manifest;
        broken["platforms"][SETUP]["small"]["bytes"] = json!("16");
        assert_eq!(with_small(&broken, "ab"), None);
        assert_eq!(with_small(&json!([]), "ab"), None);
    }

    #[test]
    fn a_newer_version_is_known_by_its_numbers() {
        assert!(is_newer("1.0.9", "1.0.10"));
        assert!(!is_newer("1.0.1", "1.0.1") && !is_newer("1.0.10", "1.0.9"));
        assert!(!is_newer("1.0.0", "1.0") && !is_newer("", "1.0.0"));
    }

    #[test]
    fn each_channel_has_its_own_file() {
        let url = |channel| manifest_url(&policy(channel, None));
        assert_eq!(
            url(UpdateChannel::Stable).as_deref(),
            Some("https://github.com/storystage/storystage2/releases/download/channel-stable/latest.json")
        );
        assert_eq!(
            url(UpdateChannel::Pilot).as_deref(),
            Some("https://github.com/storystage/storystage2/releases/download/channel-pilot/latest.json")
        );
        assert_eq!(url(UpdateChannel::Off), None);
    }

    #[test]
    fn a_pin_reads_that_version_on_any_channel() {
        for channel in [UpdateChannel::Stable, UpdateChannel::Pilot] {
            assert_eq!(
                manifest_url(&policy(channel, Some("1.4.2"))).as_deref(),
                Some("https://github.com/storystage/storystage2/releases/download/v1.4.2/latest.json")
            );
        }
    }

    #[test]
    fn off_means_no_check_even_with_a_pin() {
        let off = policy(UpdateChannel::Off, Some("1.4.2"));
        assert_eq!(manifest_url(&off), None);
        assert!(!should_move(&off, "1.0.0", "1.4.2", &Rollout::default(), 0));
    }

    #[test]
    fn a_pin_moves_up_or_down_to_exactly_that_build() {
        let pinned = policy(STABLE, Some("1.4.2"));
        let all = Rollout::default();
        assert!(should_move(&pinned, "1.3.0", "1.4.2", &all, 99));
        assert!(should_move(&pinned, "1.5.0", "1.4.2", &all, 99));
        assert!(!should_move(&pinned, "1.4.2", "1.4.2", &all, 99));
        assert!(!should_move(&pinned, "1.3.0", "1.5.0", &all, 99), "not the pinned build");
    }

    #[test]
    fn a_newer_build_follows_the_rollout() {
        let stable = policy(STABLE, None);
        assert!(should_move(&stable, "1.0.0", "1.0.1", &Rollout::default(), 99));
        assert!(should_move(&stable, "1.0.0", "1.0.1", &fields(25, &[]), 24));
        assert!(!should_move(&stable, "1.0.0", "1.0.1", &fields(25, &[]), 25));
        assert!(!should_move(&stable, "1.0.0", "1.0.1", &fields(0, &[]), 0));
    }

    #[test]
    fn versions_compare_as_numbers() {
        let stable = policy(STABLE, None);
        assert!(should_move(&stable, "1.9.0", "1.10.0", &Rollout::default(), 0));
        assert!(!should_move(&stable, "1.10.0", "1.9.0", &Rollout::default(), 0));
    }

    #[test]
    fn an_older_build_is_a_rollback_only_if_this_one_was_withdrawn() {
        let stable = policy(STABLE, None);
        assert!(should_move(&stable, "1.0.1", "1.0.0", &fields(100, &["1.0.1"]), 0));
        assert!(should_move(&stable, "1.0.1", "1.0.0", &fields(0, &["1.0.1"]), 99), "rollout ignored");
        assert!(!should_move(&stable, "1.0.1", "1.0.0", &fields(100, &["1.0.2"]), 0));
        assert!(!should_move(&stable, "1.0.1", "1.0.0", &Rollout::default(), 0));
    }

    #[test]
    fn the_same_build_stays() {
        assert!(!should_move(&policy(STABLE, None), "1.0.0", "1.0.0", &Rollout::default(), 0));
    }

    #[test]
    fn anything_not_understood_stays() {
        let stable = policy(STABLE, None);
        let all = Rollout::default();
        assert!(!should_move(&stable, "1.0.0", "latest", &all, 0));
        assert!(!should_move(&stable, "unknown", "1.0.1", &all, 0));
        assert!(!should_move(&stable, "1.0.0", "1.0.1", &fields(101, &[]), 0));
    }

    #[test]
    fn a_manifest_with_no_fields_of_ours_goes_to_every_device() {
        let fields: Rollout = serde_json::from_str(r#"{"version": "1.0.1"}"#).unwrap();
        assert_eq!(fields, Rollout::default());
    }

    #[test]
    fn a_newer_build_not_here_yet_is_on_its_way() {
        let stable = policy(STABLE, None);
        assert_eq!(offer(&stable, "1.0.0", "1.0.1", &fields(25, &[]), 25), Offer::OnItsWay);
        assert_eq!(offer(&stable, "1.0.0", "1.0.1", &fields(25, &[]), 24), Offer::Move);
        assert_eq!(offer(&stable, "1.0.1", "1.0.1", &fields(0, &[]), 99), Offer::Stay);
        assert_eq!(offer(&stable, "1.0.1", "1.0.0", &fields(0, &[]), 99), Offer::Stay);
        assert_eq!(offer(&stable, "1.0.0", "1.0.1", &fields(101, &[]), 0), Offer::Stay);
        let off = policy(UpdateChannel::Off, None);
        assert_eq!(offer(&off, "1.0.0", "1.0.1", &fields(25, &[]), 25), Offer::Stay);
    }

    #[test]
    fn a_withdrawn_version_is_replaced_by_an_older_or_a_newer_one() {
        let stable = policy(STABLE, None);
        let bad = fields(100, &["1.0.1"]);
        assert_eq!(offer(&stable, "1.0.1", "1.0.0", &bad, 99), Offer::Replace);
        assert_eq!(offer(&stable, "1.0.1", "1.0.2", &bad, 99), Offer::Replace);
        assert_eq!(offer(&stable, "1.0.0", "1.0.2", &bad, 99), Offer::Move);
        // Nobody on a bad version waits for the rollout of its replacement, but 0 stops everyone.
        assert_eq!(offer(&stable, "1.0.1", "1.0.2", &fields(10, &["1.0.1"]), 99), Offer::Replace);
        assert_eq!(offer(&stable, "1.0.0", "1.0.2", &fields(10, &["1.0.1"]), 99), Offer::OnItsWay);
        assert_eq!(offer(&stable, "1.0.1", "1.0.2", &fields(0, &["1.0.1"]), 0), Offer::OnItsWay);
        let held = policy(STABLE, Some("1.0.2"));
        assert_eq!(offer(&held, "1.0.1", "1.0.2", &bad, 99), Offer::Move, "the school asked");
    }

    #[test]
    fn a_withdrawn_version_says_why() {
        let manifest = r#"{"withdrawn": ["1.0.1", "1.0.2"], "withdrawnReasons": {"1.0.1": "Films lost their music."}}"#;
        let fields: Rollout = serde_json::from_str(manifest).unwrap();
        assert_eq!(fields.why_withdrawn("1.0.1").as_deref(), Some("Films lost their music."));
        assert_eq!(fields.why_withdrawn("1.0.2").as_deref(), Some(""));
        assert_eq!(fields.why_withdrawn("1.0.0"), None);
    }

    #[test]
    fn words_from_the_manifest_are_cut_and_cleaned() {
        assert_eq!(plain_text("Longer films.\nNew\tsounds."), "Longer films. New sounds.");
        assert_eq!(plain_text("exe\u{202E}fdp\u{0007}\u{2066}"), "exefdp");
        let owls = "\u{1F989}".repeat(TEXT_LIMIT + 5);
        assert_eq!(plain_text(&owls).chars().count(), TEXT_LIMIT);
    }

    #[test]
    fn the_school_decides_first_and_then_the_person() {
        let mut chosen = policy(STABLE, None);
        assert_eq!(automatic(&chosen, false), (false, false));
        assert_eq!(automatic(&chosen, true), (true, false));
        chosen.automatic = Some(false);
        assert_eq!(automatic(&chosen, true), (false, true));
        chosen.automatic = Some(true);
        assert_eq!(automatic(&chosen, false), (true, true));
    }

    #[test]
    fn a_manifest_with_bad_fields_is_refused() {
        assert!(serde_json::from_str::<Rollout>(r#"{"rollout": "most"}"#).is_err());
        assert!(serde_json::from_str::<Rollout>(r#"{"rollout": 300}"#).is_err());
        assert!(serde_json::from_str::<Rollout>(r#"{"withdrawn": "1.0.0"}"#).is_err());
        assert!(serde_json::from_str::<Rollout>(r#"{"withdrawnReasons": "why"}"#).is_err());
    }
}
