# @storystage/a3p-import

Alice 3 worlds (`.a3p`), and Alice Player exports (`.a3w`), into StoryStage (WP9).

- **Owner:** S6
- **Workplan:** WP9 (9.1 to 9.4 are built)
- **Spec:** `docs/spec/19-alice-import.md`, and `docs/spec/15-security.md`, section 3 (the rules for imported files)

## Reading a file: `readA3p` (9.1)

`readA3p(bytes)` reads an Alice 3 world, or a class saved on its own (`.a3c`, with `type.xml`), and gives its version, the program as Alice's own XML tree (`programType.xml`), its pictures and sounds with their bytes (`resources.xml` and `resources/`), and its thumbnail. Or it says in plain words why it can't, never quoting the file.

It's written for untrusted files, to run in the import worker:

- **One archive reader:** `readArchive` from `@storystage/production` (WP8.4), with spec 15's limits on sizes, names and unpacking. Only the entries Alice's format names are unpacked.
- **Its own XML reader** (`xml.ts`), since a worker has no `DOMParser`. A `<!DOCTYPE` or any other declaration is refused before parsing, so no entity can be declared and none expands (threat model F3, the billion laughs). Nesting stops at 256. It's linear in the length of the text, and fetches nothing.
- **Text:** UTF-8 before Alice 3.7, UTF-16 from 3.7, either byte order. The encoding is read from the bytes, not from what the file says about itself.

## Importing a world: `importAliceWorld` (9.2, 9.3)

`importAliceWorld(bytes, { fileName, findModel, modelHeight })` gives a one-scene production marked `origin: 'alice'`, and a report of every gap in plain words, counted by kind (spec 19, sections 7 and 8; decision 0069). Or it says why it can't, never quoting the file. The production always passes `checkReferences`, so it saves and opens again. The caller passes Backstage's lookups (`findModel` by Alice's gallery key, `modelHeight`); grounds come from `@storystage/backstage`'s `ALICE_GROUNDS`. In a worker, which can't call back to the page, pass Backstage's models as data instead: `models`, a map from Alice gallery key (or key and variant, `Prop/MangoTree/DEFAULT`) to `{ id, height }`. The import reads untrusted files, so it runs in a worker (`./worker`, started by `./worker-client`'s `importAliceInWorker`, spec 15 §3). For `models`, `aliceModelsFrom(backstage)` (`@storystage/a3p-import/models`, which loads nothing) keys every Backstage item that is an Alice gallery model the way the import asks, `Quadruped/Cat/AbyssinianCat` as `Quadruped/AbyssinianCat`, with its `defaultSize.height`.

In steps, for the tests and anything that needs one part: `readA3p` (9.1), `decodeAlice` (Alice's XML as one graph), `importSetUp` (the scene, objects and start), `buildProgram` (the code), and `importDecodedWorld` (the production).

## Alice Player exports: `importAlicePlayerWorld` (9.4)

An `.a3w` (Alice's File > Export) holds the code as Tweedle, with the world's 3D models and sounds. `importAlicePlayerWorld(bytes, { fileName, models, tools, taken, onModel })` (`@storystage/a3p-import/a3w`) gives what `importAliceWorld` gives, and:

- **`modelFiles`:** the files of the models it brought, for the film. `taken` is the ids they can't have: those the class's Backstage has used.
- **`broughtModels`:** those models, by id and name, for the report. One with `origin: 'own'` was added to Alice by somebody, so its licence is asked, with its `maker` to show.
- **`sounds`:** the world's sounds. A worker can't decode them, so the page finishes with `addAliceSounds(result, measure)` (`@storystage/a3p-import/sounds`).

The Sims 2's models are never unpacked. In both formats, each gets Backstage's closest from the owner's table (`src/sims-swaps.ts`, one line each), and `report.swaps` lists them; `aliceModelsFrom` gives the worker those models too (decision 0095, spec 19 section 11). The worker tells an `.a3w` from an `.a3p` by its contents, loads this part only then, and says as each model is checked. Each model has 60 seconds of its own.

In steps: `parseTweedle` (`tweedle.ts`), `decodeTweedle` (the graph `decodeAlice` gives), `readA3w` (the archive), then the same `importSetUp` and `buildProgram` as an `.a3p`.

**Never commit a real `.a3w`:** it holds Carnegie Mellon's models. `@storystage/a3p-import/testing-a3w` makes some up: `smallPlayerWorld()` has a tiger, a robot of the learner's own, a sound, and no gaps.

## Alice's starter projects

WP9's done-when names Alice's 34 starter projects. They're Carnegie Mellon's files, so they aren't kept here while the licence audit (WP17.1) is open. `starters.json` pins them in StoryStage 1 (`storystage/storystage`) by commit and SHA-256, and CI fetches them before the tests:

```bash
node packages/a3p-import/scripts/fetch-starters.ts <folder>
```

With `ALICE_STARTERS=<folder>` set, `src/starters.test.ts` reads all 34; without it, that test is skipped.

A file already in the folder with the right SHA-256 is kept rather than fetched again, so CI caches the folder by `starters.json` and a cache hit needs no network, with every hash still checked.

## A real `.a3p` for other tests

The starters can't be committed, so `@storystage/a3p-import/testing` writes Alice files instead: `smallAliceWorld()` is the bytes of a small world (a camera, the ground and a cat that says Hello, turns and moves) that imports with three gaps, one each of model, value and block, and saves and opens again. `encodeAlice` writes any decoded graph back as Alice's XML (the inverse of `decodeAlice`), and `aliceArchive` packs it as an `.a3p`. For tests only: the studio's tests and e2e use it.
