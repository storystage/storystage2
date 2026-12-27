# 0106 A Mac app, for a tester first and for everyone once Apple has checked it

- **Status:** settled
- **Decided:** 27 Dec 2026, by the owner
- **Source:** the owner's message to S1, their answers to S1's cards, and their later answer to session D, all the same day
- **Changes:** 0080, point 3 (a Mac app only if schools ask), and the same line in 0105

## Decision

1. **StoryStage 2 comes to the Mac,** as one universal app that runs on Apple silicon (M1 onwards) and on older Intel Macs (Tauri's `--target universal-apple-darwin`).
2. **Until Apple has checked it, only a tester gets it.** The owner had first said that it could be downloaded from storystage.org if their Apple developer account wasn't live yet. Asked whether to offer it to everyone before Apple's check, they said: "Keep it discrete. Put it on a Github page I can share with my volunteer Mac tester."
3. **The website offers it once Apple has checked it.** Until then it says that a Mac app is planned.
4. **It holds nothing up, and it isn't in 0.1.2.** Its code goes in after that version is built.
5. **No helper programs.** The app needs neither FFmpeg nor Rhubarb today: films are made with the device's own encoder, and lip sync isn't built. If one is ever added, it has to be universal too.

## What follows

- **Built already:** `desktop.yml` makes the universal app on every push to main, as a `.dmg` of about 730 MB. The models and sounds are in it once; only the program itself is there twice.
- **Signing:** with a paid Apple developer account, the app is signed with a Developer ID and checked by Apple (notarised), and opens like any other. Without one, Apple can't check it: the Mac refuses to open it at first, and from macOS 15 the only way past is System Settings, Privacy & Security, Open Anyway, with a password. Apple advises people not to do that for an app it hasn't checked. The tester's page says so, and never tells anyone to turn a security setting off.
- **The tester's page** is a pre-release on GitHub that nothing links to. This repository is public, so anyone who looks through its releases can find it. The test copy has no update key, and a version that can't be taken for a released one.
- **Checked before it's public** (S8): the oldest macOS it runs on, films with their sound, the microphone for Talk to type, the key in the Keychain and an update from one version to the next, Cmd+Q (spec 05), and both kinds of processor. The owner tries it on an Apple silicon Mac and an Intel Mac.
- **The browser version still works on a Mac,** without the Prompter.
- **The Mac App Store isn't part of this.** It has rules of its own and would be a separate decision.
- **Publishing it needs the owner's own yes,** like every public step.

## Options set aside

- **Two downloads, one for each kind of processor:** smaller, but people would have to know which Mac they have.
- **Holding 0.1.2 until the Mac app is ready:** its fixes would reach everyone else later.
