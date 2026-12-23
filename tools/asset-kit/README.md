# The asset kit

A Claude plugin for teachers and trainers. It gets their own scripts, models, drawings and sounds ready for StoryStage to import: Word scripts as Fountain files, drawings as cut-outs, and models tried with StoryStage's own import. `plugin/README.md` is what they read.

It isn't part of the app, and the app doesn't use it.

## Build it

```
pnpm backstage:fetch                          # once; the kit lists what Backstage already has
pnpm --filter @storystage/asset-kit build     # dist/storystage-asset-kit.plugin
```

- `plugin/` holds what Claude reads: the skills and the reference pages.
- `src/` is the tool the skills run, bundled into one file with StoryStage's import code. So the kit says yes to a model exactly when that version of StoryStage would.
- `dist/` isn't kept in git. The build writes `THIRD-PARTY-NOTICES.txt` from the code it bundles.

**Build a new one** when the import's rules or limits change, and when a new Backstage is pinned. Raise `version` in `plugin/.claude-plugin/plugin.json` each time one is handed out.

## Two rules

- **No JPEG or PNG library is linked into StoryStage for this.** jpeg-js (BSD-3-Clause; owner, 23 Dec 2026) is a build dependency of the kit only.
- **The tool never goes on the internet.** Claude finds things, by the rules in `plugin/references/rules.md`; the tool only works on files it is given.
