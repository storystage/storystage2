# 0104 Updates that people choose, in the Windows app, before its public installer

- **Status:** settled
- **Decided:** 26 Dec 2026, by the owner
- **Source:** the owner's question in the S8 session on how people will approve updates, and their answers to S8's cards the same day

## Decision

1. **Nobody gets an update without choosing it,** unless they turn on Update automatically or their school looks after updates. Until now the app was to download and install updates by itself.
2. **The public Windows installer waits for this** (15.10). The web app and the Google Play test don't, as neither uses this updater.
3. **Settings, under About, shows the version and a Check for updates button.** A small notice on My films gives the size and what's new, with Download or Not now. It never shows while someone is working on a film.
4. **A download shows its progress and can be cancelled.** Then the person chooses Close and update now, or Update when I close. Their film is saved first.
5. **A school's own settings always win.**
6. **The app looks for a new version once a day, with Update automatically off too.** It then only looks.
7. **A version that turns out to have a fault gets a stronger notice.** It says what the fault is. Not now still works, and it asks again the next time the app opens.
8. **On a class's computers the notice shows only on the teacher's pages:** in Settings, and where the teacher manages the class. A faulty version's notice too.

## Why

- **A choice:** an update is over 600 MB. It shouldn't use someone's connection, or change the app they're working in, without their yes.
- **Before the installer:** a copy already on people's computers would keep the old way until it had updated itself once.
- **Teachers, not pupils:** a pupil can't decide this for the class.

## What follows

- The rules are in spec 05, section 4, and the contract is `packages/host/src/updates.ts`. S8 builds the native side, S5 the screens, and D writes the words.
- **Schools:** `update.automatic` is a new policy key. A school that names the `stable` or `pilot` channel gets updates by itself unless it sets the key to false, as nobody there may press a button.
- **The .msi never updates itself,** as before.
- **The website's pages for schools and IT, the privacy notice and the DPIA** change when the installer goes out, not before.
- **The real test:** a signed copy updates itself, once from the notice and once on closing, before the installer is public.
