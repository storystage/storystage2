# 0103 4K films from the Windows app, and stories to play made easier to find, in this release; an 8K trial and a web page pack on the roadmap

- **Status:** settled. Changed on 27 Dec 2026 ([0105](0105-release-plan-of-27-december.md)): games (point 5) and films of up to 15 minutes (point 7) come in the bigger release after the first update, the 8K trial in 1.1 and the web page pack in 1.2
- **Decided:** 25 Dec 2026, by the owner
- **Source:** the owner's answers in the S1 session to slide 22 of the Master deck ("Linear or interactive: how each production reaches its audience"), and to S1's card on interactive stories

## Decision

1. **Films can be exported in 4K (3840 × 2160) in this release, from the Windows app only** (11.10). The browser version, the iPad and the Chromebook keep 720p and 1080p. 720p stays the default.
   - **Added on 27 December 2026** (the owner): a Mac app may offer 4K too, if possible, on Apple silicon with macOS 27 or later ([0106](0106-mac-app.md)).
2. **A trial of 8K goes on the roadmap** (workplan section 6b). It comes before any promise of 8K.
3. **A web page pack goes on the roadmap:** a folder that a school puts on its own website, so an interactive production opens in any browser. It could also offer VR in a headset.
4. **Stories to play are made easier to find in this release** (10.13, 16.12). Choose-your-path stories and click-and-find mysteries already work, but the app hardly says so:
   - **New film** offers a blank linear film and a blank interactive one, with examples of the second, and the starters' cards say which are interactive. The Storyboard's own choice names the same examples;
   - **a seventh story starter** is a choose-your-path story;
   - **the website and the store listings** say so too, when the release goes out.
5. **Quizzes, puzzles, collecting games and train rides stay in release 1.1,** as [0098](0098-games-and-rides.md) has them.
6. **No online multiplayer:** it needs a server, which StoryStage doesn't have.
7. **4K films stop at 2 and a half minutes in this release,** title and credits included. **Films of up to 15 minutes come in the first update after it** (11.11; the owner's card, the same day), in the Windows app.
   - **Changed on 26 December 2026** (the owner, "we plan to increase all video exports from max 10mins to 15mins in next release", then S1's card): the first update brings films of up to 15 minutes to the Windows app, and to Chrome and Edge, including Chromebooks at 720p. Firefox, Safari, the Android app and the iPad stay at 10 minutes for now and follow in a later update. 4K stays in the Windows app only. Each version is announced only after a real 15-minute export passes on it.

## Why

- **Windows only, for 4K:** its computers have the graphics cards to draw and encode it, and one version is quicker to test than four.
- **A trial first, for 8K:** H.264, the format every player opens, usually stops at 4,096 pixels wide on a graphics card. 8K needs HEVC or a folder of still frames, so its licence, the encoder and the time it takes have to be checked. Most models' textures are 1,024 pixels wide, so 8K sharpens edges more than surfaces.

## What follows

- **A limit on length, for 4K.** The apps can't save a file over 512 MB, and the film is held in memory while it's made. At about 23 Mbit/s that's 3 minutes, and S2 took a fifth off, as an encoder can go over its rate. So the Export window says before it starts if a film is too long for 4K, rather than failing at the end (S2, 11.10).
- **Longer films are written to disk as they're made** (11.11). It's a new way for the app to write files, so S8 reviews it. Fifteen minutes of 4K is about 1.6 to 2.6 GB and takes one to two hours to export. The owner could have held this release for it, by 1 to 2 days, or had 5 minutes at a lower quality, and chose the first update. In the browser, Chrome and Edge can write into a folder the learner picks; Firefox and Safari can't, and nothing longer than 5 minutes has been exported on a Chromebook, an Android device or an iPad yet (S2, 26 Dec, from the code and our results).
- **The Windows installer waits** for 11.10, 10.13 and the seventh starter.
- **The StoryStage Player** ([0088](0088-storystage-player.md)) stays for what nothing else plays: interactive films, AR with taps and choices, and trails. Films, projection packages and web page packs open in software that people have.
- **The web page pack** must hold only what the film needs, with its credits and the licence rule of a film that leaves the school (3.12), no Prompter, no key and nothing sent anywhere. Its design comes first.
