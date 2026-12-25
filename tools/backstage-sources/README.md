# tools/backstage-sources

Builds a Backstage folder from its source lists. Not shipped.

- **Owner:** S4
- **Workplan:** WP3.7 (CC0 characters, props, sets and backdrops)
- **Spec:** `docs/spec/17-backstage.md`, section 3 (pipelines)

```
node tools/backstage-sources/src/cli.ts <backstage folder> [--only <source or ids>] [--all]
```

**Changing a few models?** Name them, and only they are built, from whichever lists they're in: `--only kaykit/Prop/mug,osa/Biped/mr`. `--only kaykit` builds that whole list. Sketches are drawn only for what changed since the last build on this computer; `--all` draws every one ([tools/make-sketches](../make-sketches/README.md)). A model taken off a list leaves Backstage only when its whole list is built.

The folder is normally the [storystage/backstage-assets](https://github.com/storystage/backstage-assets) repository, built by its **Build Backstage** workflow so nothing large is downloaded locally. For each item in `sources/*.json`, the tool:

1. fetches the item, pinned: a GitHub commit, a SHA-256, or an Arweave address;
2. writes it to `models/`, packing a `.gltf` and its files into one `.glb` and keeping `.glb` and `.vrm` files byte for byte;
3. maps its skeleton onto the joint map, using a VRM's own bone table where there is one;
4. measures it and writes its `backstage.json` item, with the licence, credit line and source from the list;
5. draws its sketches (`@storystage/make-sketches`);
6. writes `provenance.json` and `sources-report.md` for the reviewer.

The lists accept only licences the audit allows to ship (CC0, CC BY 3.0 or 4.0).

## Rigging a found character (`blender/autorig.py`)

A character found with no skeleton, or one the joint map can't read, is rigged first by the assets repository's **Rig found characters** workflow. It runs this script in Blender, headless. Blender is a GPL build tool, never linked into the app.

```
blender -b --python-exit-code 1 --python tools/backstage-sources/blender/autorig.py -- \
  <assets>/originals/autorig/rigs.json <assets>/generated/autorig <assets>/previews/autorig
```

- **What it does:** it finds the joints from the model's shape, as a person standing in a T-pose. It makes a skeleton with our joint names, binds the mesh with automatic weights, and renders the model at rest and posed.
- **What `rigs.json` can say:** each model's `name` and `file`, and only where the finder needs help, its `landmarks` (`hips`, `shoulders`, `knees` and `hand` among them, as fractions), `turn`, `still`, `whole` and `rigid`. The top of the script explains each.
- **What it writes:** `rig-report.json`, giving each joint found and how it was found.
- **Using the result:** the item's source list fetches it as `generated: "autorig/<name>.glb"`.

Spec 17, section 3, has the rules.

### Animals (`blender/animals.py`) and another model's moves (`blender/moves.py`)

The same workflow gives four-legged animals their joints, and then copies one animal's moves to another:

```
blender -b --python-exit-code 1 --python tools/backstage-sources/blender/animals.py -- \
  <assets>/originals/autorig/animals.json <assets>/generated/autorig [names]
blender -b --python-exit-code 1 --python tools/backstage-sources/blender/moves.py -- \
  <assets>/originals/autorig/moves.json <assets>/generated/autorig [names]
```

Run `animals.py` first: `moves.py` adds clips to the files it writes. The top of each script explains what its list can say.

## Skin under clothes (`src/hidden-skin.ts`)

The build paints plain the parts of a MakeHuman person's skin picture that no triangle uses. It leaves a picture alone if that's done already. For people already built, run it over the files:

```
node tools/backstage-sources/src/hidden-skin-cli.ts <assets>/models/makehuman/Biped/*.glb
```

## Characters made from parts (`src/kitbash.ts`)

A source-list item with a `kitbash` recipe is made from its fetched KayKit character (CC0) in the build itself, before its excludes, so no other tool runs:

```json
"kitbash": {
  "trim": [{ "node": "Rogue_Head", "cell": [3, 0] }],
  "recolour": [{ "cells": [[0, 1], [1, 1]], "hue": 350 }],
  "add": [{ "name": "Circlet", "shape": "ring", "joint": "head", "at": [0, 0.6, 0], "radius": 0.53, "thickness": 0.035, "cell": [1, 3] }]
}
```

- **Cells** are `[column, row]` of KayKit's 8 × 4 palette texture. To find which cells a part uses, count its triangles' texture coordinates.
- **Shapes and colours:** `add` takes a `ring`, `tube`, `cap`, `snake`, `disc` or `path` (a tube through `points`), coloured from one `cell` or striped in `bands`; `recolour` takes a `hue` or a `colour` (rrggbb, for a grey cell); `trim` can be limited to a box (`within`).
- **Steps,** in this order: `parts` (from other files at the same commit), `copy`, `trim`, `thin`, `recolour`, `add`. Units are the file's own, before `height` scales it.
- **Checking:** `kitbashProblems` checks a recipe with the rest of the source list; the build fails on a node or joint that isn't there.

Spec 17, section 3, has the rules.

## Blender Studio's characters (`blender/studio.py`)

The assets repository's **Blender Studio characters** workflow fetches each character listed in `originals/blender-studio/studio.json`, checks its sha256, and runs this script in Blender, headless:

```
blender -b <file.blend> --python-exit-code 1 --python tools/backstage-sources/blender/studio.py -- \n  export <assets>/originals/blender-studio/studio.json <name> <assets>/generated/blender-studio <assets>/previews/blender-studio
```

- **What it does:** it reduces the character to the cast's budget, bakes its look (hair and fur included) into one picture, makes our skeleton where the file's own bones are (`bones` names them), binds it, and renders it at rest and posed.
- **Looking first:** `inspect <report.json> <picture.png>` lists what a file holds (collections, meshes before and after their modifiers, skeletons and their deforming bones, materials, hair), so its `studio.json` entry can be written.
- **What it writes:** `<name>-report.json`, giving the triangles before and after, the joints and the meshes used.
- **Using the result:** the item's source list (`sources/blender-studio.json`) fetches it as `generated: "blender-studio/<name>.glb"`.

## What ships, for the licence audit (`src/audit-cli.ts`)

```
pnpm backstage:fetch && node tools/backstage-sources/src/audit-cli.ts [backstage.json]
```

It writes section 4 of `docs/legal/licence-audit.md` (between `<!-- shipped -->` and `<!-- /shipped -->`): the shipped models by source and licence, with a credit line from each, from the Backstage that `backstage.lock.json` pins. It fails if any shipped item breaks the audit's section 2: a licence that may not ship, no credit line, no https link to the item's own page, no date it was retrieved, or a CC BY model whose credit doesn't say it was changed for StoryStage. Run it after each lock update.
