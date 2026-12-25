# tools/make-sketches

Offline renderer: Backstage glTF models to black-and-white storyboard sketches. Not shipped.

- **Owner:** S4
- **Workplan:** WP10.5
- **Spec:** `docs/spec/17-backstage.md`, section 7

```
node tools/make-sketches/src/cli.ts <backstage folder> [--dry-run] [--all]
```

It reads `backstage.json` and every model it names, and writes three things:

- the sketches, to `sketches/<id>/<facing>[-<pose>].svg`;
- each item's `sketches` list in `backstage.json`;
- the touch-up list, `sketches/touch-up.md`.

**Only what changed is drawn.** The tool remembers each model's drawings on this computer (`node_modules/.cache/make-sketches/drawn.json`, never committed). It draws a model again if its file, name, themes or simplified sketches changed, if a drawing is missing or altered, or if the code that draws changed. `--all` draws everything, as does a computer with no memory yet, such as GitHub's. It draws on half the computer's threads.

If a sketch comes to depend on more of `@storystage/backstage`, a test says to add that file to `DRAWS_WITH` in `src/draw.ts`.

Hand-drawn replacements go in `sketches/touch-up.json`. Re-run it whenever models are added (WP3b).
