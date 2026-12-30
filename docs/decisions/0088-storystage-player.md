# 0088 The StoryStage Player: a play-only app for trails and AR productions

- **Status:** settled. Planned for release 1.3, not 2, since 27 Dec 2026 ([0105](0105-release-plan-of-27-december.md))
- **Decided:** 13 Dec 2026, by the owner
- **Source:** the owner's planning chat in Claude, 13 Dec 2026, handed to S1 as a change set (`trails-WP25-handover.md`, in the owner's working folder, not the repository)

## Decision

1. **A separate play-only app, the StoryStage Player,** for iPhone, iPad and Android, for trails and AR productions (WP25.2). It is built from the same code with every creation feature, the Prompter and the key store left out: no Prompter, no key, no editing.
2. **It works offline.** A trail pack downloads before the visit and plays without a signal. The aim for the App Store and Google Play privacy labels is "no data collected".
3. **An App Clip spike for iPhone and iPad (WP25.3):** a visitor opens the Player from a stop's QR or App Clip code without installing it. Codes scanned in the world have a small size limit (reported at about 15 MB), so the clip downloads each scene after it opens.
4. **Android has no install-free route** (the change set notes that Google Play Instant closed in December 2025): Android visitors install the Player, or use the AR pack's no-app fallback (Scene Viewer), which isn't pinned to the spot and has no taps or branching.
5. The StoryStage apps keep their own AR modes (WP21, WP22); the Player is how the public, who won't install a creation app, watch.
6. **One player** (the owner's card, 13 Dec 2026): WP22.5 builds the AR player once, as a shared part, and the Player app packages it, adding the app itself, markers, GPS zones and downloading a trail pack. WP25a is estimated at 3 weeks rather than 4. WP22's formats table lists the Player.
7. **S1 leads WP25** (the owner's card, 13 Dec 2026), as it already owns `packages/ar` and the AR player; S5 builds the trail editor, S6 the cards, labels, stops and quizzes, and S8 the store listings. The schedule shows WP21, WP22 and WP25 as one strand, "AR and trails".
8. **Run in parallel** (the owner's card, 13 Dec 2026): the trails spike starts after the release candidate rather than after WP21 and the AR baker; the cards, labels, stops and quizzes wait for the shared player and the trail editor, not the Player app, which takes the screen layer (25.8); the hosting guide, public-trail rules and DPIA (D) follow the spike. S8 runs the spike and WP22's mixed-reality film (22.8, 22.9), so S1 is not the only AR session; S1 keeps the Player and the directory.

**Added on 29 Dec 2026** (the owner): a version for Meta's Quest headsets follows in release 2, on the Meta Store, if a trial passes ([0107](0107-watching-in-vr.md)).

## Options set aside (S1's reading of the change set)

- **Trails in the StoryStage apps only:** visitors would install the whole creation app, with the Prompter and the key store, to watch a trail, and its store listing couldn't say "no data collected".
- **A browser player:** WebXR image tracking isn't generally available in browsers (workplan 6b).
