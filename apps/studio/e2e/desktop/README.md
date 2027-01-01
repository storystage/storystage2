# Gate tests in the desktop app

The parts of a milestone gate that only the real app can show: the studio inside the Windows app, on the app's own native layer, not the browser version's. They run in the `app-gate` job in `.github/workflows/desktop.yml`, on every desktop build.

- `tauri.conf.json` here adds a DevTools port (9223) to the app's window, and is used only with `--config` for the test build. The leak scan's job fails if the shipped config mentions a debugging port, and the release workflow never uses this file. **None of this reaches a release.**
- `m5-desktop.app.ts` starts the test build, connects Playwright to its WebView2 over that port, and checks the M5 gate's app steps: the native layer, the bundled voices and whisper.js, and the Prompter. The suffix `.app.ts` keeps it out of the browser e2e run.
- `starters.app.ts` checks the story starters in the app (decision 0081): New film lists the first starter with its picture, and it opens with every model of its first scene read from the app's Backstage. With no class list the film is saved in the device's own folder. Like `m5-desktop.app.ts`, it runs only against the test build, through its DevTools port: a release build has no debugging port. Its second test checks that Export film finds out whether the computer can make 4K, which only the app offers (decision 0103): it needs the web view to say how much memory there is.
- `closing.app.ts` closes the app by the X, by Alt+F4 and from outside, straight after a change, as an autosave runs and after a save has failed, and reads the film on the disk afterwards. The last change must be saved, or the app must stay open with it. It also ends the app as Windows does at a sign-out, by sending each of its windows the same two messages, and through Restart Manager, Windows' own code for installers. A real sign-out would end the test too, so that's tried by hand.
- `film-writer.app.ts` writes films to the disk piece by piece, as a long export does (spec 05 section 6.5): where Windows' own Save window says, over an old film that a player has open, and with the app ended part-way. It also saves a file of each other kind the studio makes, which must keep its own ending. It works the Save window by its own buttons, found through UI Automation.
- `held.app.ts` has another program hold a film's files, as a virus checker or a backup may. The film must be called busy, not damaged, and open once it's let go. A damaged film's version that's held can be tried again, or another chosen (issue 1496).
- The Prompter never reaches Claude. The test build has the leak scan's `test-endpoint` feature, and the test points it at `tools/fake-claude` on port 8787 with `STORYSTAGE_TEST_ENDPOINT`. Its key is a random test key that the leak scan's helper, `test-key`, stores in the system's store and deletes afterwards; nothing prints it.

To run it on a Windows PC, from the repository's root, after `node apps/desktop/scripts/fetch-models.mjs`, `pnpm backstage:fetch`, `pnpm speech:fetch` and `node apps/desktop/scripts/fetch-whisper.mjs`:

```bash
cd apps/desktop && pnpm tauri build --debug --no-bundle --features test-endpoint --config ../studio/e2e/desktop/tauri.conf.json
```

```bash
cd apps/desktop/src-tauri && cargo build -p storystage-transport --features test-endpoint --bin test-key
```

```bash
pnpm exec playwright test -c apps/studio/e2e/desktop/playwright.config.ts
```

The test build has the installed app's identifier, so it uses the same data folders: on a PC with StoryStage 2 installed and in use, run it on a spare Windows account: the test deletes the stored key before and after. `STORYSTAGE_APP` names another build to test.
