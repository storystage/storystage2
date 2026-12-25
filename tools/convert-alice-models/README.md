# tools/convert-alice-models

Offline converter: Alice 3 gallery models (.a3r and .a3t) to glTF. Not shipped.

- **Owner:** S4
- **Workplan:** WP3.2 (the converter); WP3.1 (the gallery list for the licence audit)
- **Spec:** `docs/spec/17-backstage.md`, section 3

## The converter

`java/ConvertAliceModels.java` drives Alice 3.9's own loader and glTF exporter. That is the model-loading code StoryStage 1 forked, so StoryStage 1 need not be built.

It runs from an Alice 3.9 installation with Alice's bundled Java 21, which includes the compiler the source launcher needs:

```
"C:\Program Files\Alice 3\jre\bin\java.exe" -Djava.awt.headless=true "-Dorg.alice.ide.rootDirectory=C:\Program Files\Alice 3\application" -cp "C:\Program Files\Alice 3\lib\*" tools/convert-alice-models/java/ConvertAliceModels.java --names <storystage1>/core/i18n/src/main/resources/org/lgna/story/resources/GalleryNames.properties --out <folder> [--only Biped/Alice,Quadruped/AbyssinianCat] [--list]
```

- It writes `<Folder>/<Name>/<Name>_<VARIANT>.glb` and `conversion-report.json`.
- Variants Alice marks `SIMS2` (The Sims 2's art) are never converted.
- `--list` lists every model and variant without converting anything, for the licence audit.
- It names each mesh uniquely before exporting. Alice's exporter finds a mesh's skin by its name, so unnamed meshes would all get the last skin and fall apart.

Then finish the output:

```
node tools/convert-alice-models/src/finish-cli.ts <folder>
```

- It turns every model to face +Z (Alice's face -Z), once, however often it runs.
- It writes `alice-models.json` and `conversion-report.md`: each variant's class, home section, triangles, largest texture, and whether its skeleton maps onto the joint map.

**The converted files stay private.** Carnegie Mellon allows its models in Backstage (decision 0096), so the shipped copies are public, but the files this tool writes are never committed, released or linked to. One never ships (`HELD_BACK`), and some have marks that are painted out of the shipped copy (`src/repaint.ts`). The snowman's pipe is taken off (`src/take-off.ts`), as app stores count any sign of tobacco in an age rating.

## The shipped models

```
node tools/convert-alice-models/src/shipped-cli.ts <converted folder> <backstage folder>
node tools/backstage-sources/src/cli.ts <backstage folder> --only alice
```

- **The first** writes `sources/alice.json`, one item for each look, and copies the converted files it names into `generated/alice/`. It lists what it held back and why (`src/shipped.ts`).
- **Never commit `generated/`.** Stage `sources/`, `models/`, `thumbnails/`, `sketches/` and the build's records by name.
- **Makers:** `src/makers.json` gives each model's maker and year as Alice's own files do, read from the models Alice 3.9.1 exports.

- **Both sides:** `src/both-sides.json` lists the looks Alice draws from both sides, such as a net, leaves or a coat, as its exporter leaves that out of a `.glb` and the stage would then draw one side only. `ConvertAliceModels.java --sides` writes the list, from Alice's own models.

- **See-through:** Alice's exporter marks a surface as see-through whenever its picture has a transparency channel. The rule, `@storystage/backstage/see-through`, which the import uses too, looks at the part of the picture the model uses, and makes the surface solid, cut out (leaves, nets), or leaves it as it is (smoke, and thin strands such as grass, which would vanish in the distance if cut out).

## The private test packs

```
node tools/convert-alice-models/src/test-packs-cli.ts <converted folder> <output folder> [pack]
```

- **What it does:** it puts the converted models in model packs, for a teacher to open in Settings (**Open models…**) and test with. With no pack named, it lists the packs.
- **The packs:** bipeds, quadrupeds, birds, sea and slithering, vehicles, then props and set in packs of 120.
- **Each item:**
  - It has licence "not sure" and the CMU note in its description.
  - It says which Alice model and variant it is, in `alice` (`{ "key": "Biped/Alice", "variant": "WONDERLAND" }`; the owner's choice of 4 Dec 2026, spec 19 section 4.2), so an Alice world opened with the packs finds its models.
- **Checks:** it opens each pack again as the studio does. The run fails if any item lost its `alice`, its "not sure" licence or the CMU note: "not sure" is what stops a film using one being exported for distribution. It writes each pack's import report and a sheet of its thumbnails to look at.
- **Output folder:** it refuses one inside any repository, meaning any folder with a `.git` at or above it, a worktree's included. The plan, without the models, is `src/test-packs.ts`.

## The gallery list (licence audit, appendix A)

```
node tools/convert-alice-models/src/list-gallery-cli.ts <storystage1> --jars <--list report> --write docs/legal/licence-audit.md --csv docs/legal/letters
```

`--csv` also writes the two spreadsheets attached to the CMU letter: `cmu-models.csv` (the 340 Alice models) and `cmu-sims2-models-left-out.csv` (the 95 Sims 2 models).
