# A real update of the Windows app

The update code never runs in a test build, which has no update key, and no unit test can start an installer. So `.github/workflows/update-test.yml` builds the app twice from one commit, as 0.0.1 and 0.0.2, installs the first and updates it, on one of GitHub's Windows computers. Run it by hand before each release, on the commit the release will be built from: **Actions, Update test, Run workflow**.

**Never run it on a PC.** It installs and removes StoryStage 2, ends every copy that's open, writes a school's policy and changes Windows' settings. The tests stop unless GitHub runs them.

## How it works

- **The app isn't changed.** Only the version, the update key and the DevTools port of `../desktop/tauri.conf.json` differ from a release, and all three come from outside the code.
- **The keys** are made in the run and go with the computer. The `release` environment and our own update key aren't used, so no copy of StoryStage that anyone has could install these builds.
- **GitHub** is `pretendGitHub.ts`, on that computer alone. The app's update address is fixed, so the hosts file sends `github.com` there, with a certificate only that computer trusts. It sends each request on to a second name, as GitHub does.
- **Nothing is published.** The installers open a debugging port, so each job builds its own and never uploads them. The report holds pictures, `updates.json` and the list of requests.
- `theApp.ts` drives the installed app, through its DevTools port and Windows itself, and `steps.ts` holds what the tests share. The tests are in four files, run side by side: `stays.update.ts` (cancelled, lost and refused), `now.update.ts` (Close and update now), `closing.update.ts` (as the window closes, a school's version, and the .msi) and `removed.update.ts` (the app removed, with the films kept or deleted). Each test starts with one film and nothing known of an update. One in `now.update.ts` adds two films made in 0.1.1 (`../made-in-0.1.1/`): one with a model and a sound of the person's own, and one with a scene set up from its storyboard. It opens, changes and saves them after the update.
- **Small updates** (spec 05, 4.10) are tried as far as the app goes: it chooses one, downloads it and checks it, and opens again if one stops. A small file signed with the thrown-away key stands in for the installer, which doesn't exist yet, and is never run.

## What it doesn't show

- **A small update installing**, until there's an installer for it.
- **An ordinary user.** GitHub's computers run everything as an administrator, so this can't say how an update goes for someone who isn't one.
- **Windows shutting down or restarting** with an update waiting or an installer running.
- **Antivirus programs and SmartScreen**, and what they say of a new installer.
- **The real GitHub**: its addresses, redirects and speed. Look once with the first public build, before the Download page links to it.
- **A slow computer or disk**, a connection paid for by the amount, and a full disk.
- **A Mac.**
