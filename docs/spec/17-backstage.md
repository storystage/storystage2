# 17 Backstage

- **Covers:** Manifest, sections, sources and licences, budgets, the import pipeline, licence capture, in-app sketches
- **Work package:** WP3
- **Owner:** S4
- **Status:** sections 2a (the joint map, WP3.3), 3 (sources and licences, WP3.1; pipelines, WP3b, growing with each source) and 7 (sketches, WP10.5) written 25 Oct 2026; sections 1 (the manifest) and 4 (budgets) written with WP3c, 7 Nov 2026. The other sections are written before the code they govern: 2 with 3.10, 2b (the sound shelf, 11.7) on 27 Nov 2026, and 5 and 6 with WP3i.

## 0. Decisions this spec relies on

[0007 3D](../decisions/0007-3d.md), [0008 Models](../decisions/0008-models.md), [0013 Backstage](../decisions/0013-backstage.md), [0025 Licence](../decisions/0025-licence.md); and from the settled table in `docs/decisions.md`: Backstage sources, Import into Backstage, Storyboard sketches (all 18 Oct 2026).

## 1. Manifest

`backstage.json` lists every model in a Backstage folder, and in the shipped one every sound on the shelf (section 2b): the shipped catalogue (built in [storystage/backstage-assets](https://github.com/storystage/backstage-assets)) or a class's imports (3.11). The code is the source of truth: `packages/backstage/src/manifest.ts`, a WP0.8 contract. A change to it is a `contract` pull request, reviewed by S3 (the stage), S5 (the Storyboard), S7 (the Prompter's catalogue) and the export's owner (film credits).

### Each item

| Field | What it holds |
|---|---|
| `id` | The Alice gallery path where there is one (`Quadruped/Cat/AbyssinianCat`), else `source/Class/name` (`kaykit/Biped/knight`). Unique, and never reused for another model |
| `section`, `class` | Its one home section (section 2) and its Story API class |
| `displayName`, `themes` | The name learners see, and words to browse by |
| `description` | Optional. What it looks like in plain words, one line of at most 120 characters, for the Prompter's catalogue, search and screen readers (rule 5) |
| `files.model` | Binary glTF (`.glb`), or VRM (`.vrm`, kept as fetched but for its pictures, section 4) |
| `files.thumbnail` | A colour picture of its front (WebP), or its front sketch until one is made |
| `vrm` | For a VRM file, its version: `"0"` or `"1"` |
| `joints` | Its mapped joints in map order (section 2a), or `prop-only` |
| `defaultSize.height` | Metres at scale 1, to the centimetre; for an item with `alice`, and for every imported model, to a thousandth of a millimetre (25 Dec 2026), as the Alice import sizes an object by it. The Prompter's catalogue and the import's report give every height to the centimetre |
| `alice` | Optional (2.5.0, added 4 Dec 2026 by the owner's choice, agreed with S4). Which of Alice's gallery models and variants it is: `{ "key": "Quadruped/Bear", "variant": "BROWN" }`, the key as the Alice import asks for it (the resource class's folder and name) and Alice's name for the variant. Written by the Alice converter, for a shipped model or a pack's; one item to a key and variant in a manifest. An Alice world's gallery models find their model by it (spec 19, 4.2). `turn` (24 Dec 2026), `-90`, `90` or `180`, is how far the shipped model is turned about Y from the way Alice's faces, so the Alice import can turn the object back; left out where they face the same way, as nearly all do. Carnegie Mellon's Alice models ship with it (decision 0096). `shift` (25 Dec 2026, S6's find) says how far our build moved the model to stand it on the ground, and to centre one whose origin is outside it: `[x, y, z]` in metres, in the shipped model's own axes at the size it ships. Alice places a model by its own origin, which is at minus `shift` in ours, so the Alice import takes it off before it turns (`turn`), scales or places the object. The build reads it back from the model it ships (`groundShift`), to 0.1 mm. It's left out where the model wasn't moved, and it isn't in the Prompter's catalogue |
| `gait` | Optional (2.4.0). How it moves when it walks, in place of the stage's own choice: `hop`, which the stage does in code, moving the whole model in arcs (the frog, kangaroo, mouse and red squirrel), only for a shipped animal in the cast whose class has joints and isn't Biped; or `own`, a shipped Biped's own `walk` clip in place of the walk all people share (the Chimpanzee; agreed with S3, 25 Dec 2026) |
| `glows` | Optional (2.5.0, added 23 Dec 2026; the owner's choice of 22 Dec, decision 0093). `true` for an item that lights itself and that the stage draws a soft glow round (the Sun). Only marked items glow, so a sky, or a model that happens to have a self-lit part, doesn't. Never on a backdrop |
| `light` | Optional (2.5.0, added 23 Dec 2026; spec 21, section 5). For a light the learner places: `kind` (`point` or `spot`), `colour` (`#rrggbb`), `brightness` (0 to 1), `reach` (metres, above 0) and, for a spotlight, `coneDegrees` (1 to 160; 40 if left out). The set-up and blocks can change all but the kind. Its model is only for its pictures. Only a shipped prop, with no joints and no `glows`. Exactly the items of the class `Light` have one |
| `solid` | Optional (2.5.0, added 28 Dec 2026, with S3). The parts of it that are in somebody's way when they walk, if that isn't its whole box, so people go through a door frame between its posts: 1 to 8 boxes, each `{ "min": { x, y, z }, "max": { x, y, z } }`, in metres in the model's own axes at scale 1. They turn and grow with it. Only for a shipped thing with no joints, never a backdrop or a light |
| `budget` | What it costs as shipped or imported, after any reduction (section 4): `triangles`, and `textureMaxPx`, the longer side of its largest texture (0 if none) |
| `licence`, `credit`, `source`, `permission`, `publicDomain` | Section 3 |
| `origin` | `shipped` or `imported` |
| `sketches` | Its storyboard sketches (section 7) |

### Rules

1. **Every item has a section, a licence, a credit line, a budget and its sketches.** Every item but `own-work` and `not-sure` has a source URL; a `permission` licence names its record in `docs/legal/`, and so does a `public-domain` one (`publicDomain`, for example `docs/legal/public-domain/nasa.md`).
2. **Shipped items carry only CC0, CC BY 3.0 or 4.0, `permission`, `public-domain`, or `VRM-PL-1.0`** (`SHIPPED_LICENCES`; licence audit, section 2, rule 1). A class may import share-alike, non-commercial, own-work or "not sure" models (3.12); `mayDistribute` then keeps films that use non-commercial or "not sure" models in school. Alice's gallery models may leave it, shipped (`permission`) or from an Alice Player export (`alice-gallery`, section 5), by the owner's decision (0096).
3. **Every model faces +Z.** The pipelines turn models that don't (Alice's, section 3), except VRM files, which are kept byte for byte: **a VRM 0.x avatar faces -Z, and whatever shows it (the stage, sketches, the AR baker) turns it half a turn.** `vrm` says which files need it.
    - **Their joints' axes are turned half a turn back** (issue 1441, the owner's choice of 27 Dec 2026), so that "turn forward" and "roll right" go the same way on everybody. That's every VRM 0.x avatar, and every file with our own node `storystage-face-plus-z` in it: an imported VRM 0.x avatar, and Alice's characters, which then turn as they do in Alice. `isTurnedRound` says which, from a file's JSON. Whatever reads a joint's axes from a file must do the same.
4. **The manifest is generated,** by `tools/backstage-sources` for the shipped catalogue and by the import pipeline for a class. Its `manifestVersion` must match the code's exactly; an older manifest is rebuilt, not read. Version 2.0.0 (WP3c) added `budget` as required, `vrm`, and the shipped-licence rule; 2.1.0 added `description`; 2.2.0 (owner, 18 Nov 2026) added the `public-domain` licence and `publicDomain`; 2.3.0 (owner, 19 Nov 2026) added `VRM-PL-1.0`, the VRM Public License 1.0, for a VRM file; 2.4.0 (owner, 20 Nov 2026, agreed with S3) added an animal's `gait`, `hop`, for the frog. `permission`, `public-domain` and `VRM-PL-1.0` (`SHIPPED_ONLY_LICENCES`) are for shipped items only: an imported item with either is refused, since a class picks from the short list (section 6).
5. **Descriptions say what a learner would see.** A person is described by age, hair, glasses, clothes and anything they use, such as a wheelchair: "a child of 7 with an afro, in a mustard suit". **Never by skin colour or ancestry** (owner, 8 Nov 2026). A shipped item's description comes from its source list and is reviewed with it. An imported item's is typed by the learner or teacher, so the Prompter reads it as data in the user turn, never in `system` (spec 04, section 2.1).

## 2. Sections

_To be written._

### Grounds, skies and lighting (Backdrops)

The grounds, skies and lighting are built into the stage (`packages/stage/src/backdrops.ts`, S3), with ids `storystage/Ground/<name>`, `storystage/Sky/<name>` and `storystage/Lighting/<name>`. They follow Alice's ground appearances and starting templates, as flat colours, because Alice's textures are CMU's.

**CC0 textures** (WP3b, workplan 3.7; agreed by S3 and S4, 10 Nov 2026) come as ordinary Backstage items in the `backdrops` section, so the manifest's format doesn't change. The stage finds them through the same `ModelSource` as any model (`find(id)`), under the backdrop's own id. Where there's no item, or the shipped Backstage isn't there, the stage draws the flat colour as before.

**Grounds**, under the existing ids `storystage/Ground/<name>`:

1. **The item:** a `.glb` holding one square in the XZ plane, centred on the origin, facing +Y (two triangles), with texture coordinates 0 to 1 across it. Its X extent is the size of one tile in metres, the texture's real-world size, about 2 to 4 m.
2. **One material, and only its base-colour texture:** WebP, sRGB, seamless, at most 1,024 pixels, with no alpha channel. No normal or roughness maps, because the stage doesn't use them. The ground's opacity stays the stage's (swamp and ice are 0.7).
3. **Its average colour matches the flat colour,** the hex in the stage's ground table (`GROUND_LIST`, `packages/stage/src/backdrops.ts`), within 10% on each channel in sRGB. That hex is how the ground looks on screen, so a scene looks the same family with or without textures. The build shifts a texture's colour to match, and reports each one's average. The colour comes from the stage's own table through `groundLook` (S3), so the two can't drift apart: a source list may leave `look` out, one it gives must agree, and a ground the stage doesn't have is refused.
4. **Which grounds:**
    - first, those the starter templates use: grass, darkGrass, dryGrass, oceanFloor, moon, mars, snow, desert, sandyDesert, rockyBrown, forestFloor, jungle, swamp, ice, and the room's floor (`room`, a wooden floor);
    - then the rest of `ALICE_GROUNDS`;
    - then the others.
    - **goldCoins and the open water** (ocean, islandOcean, oceanNight, water) **stay colours,** with no item.
5. **What the stage does with it** (S3):
    - It puts the texture on the stage's own ground material, not the glTF's, so Alice's lights colour it as they colour a flat ground.
    - It tiles it, with `uScale` and `vScale` the ground's size divided by the tile's, on the 600 m ground and on the room's floor alike. Walls and ceiling stay colours.
    - It uses mipmaps and anisotropic filtering, up to 8 or the device's limit, so distant ground doesn't shimmer.
    - `load()` and `preload` wait for the texture, so the first frame is the same every time.
    - **A missing item is normal and isn't reported.** An item that's found but fails to load falls back to the colour and is reported as `{ kind: 'backdrop', id }`, so a broken Backstage shows.
    - **`paint` keeps the colours:** painting a model "grass" uses that ground's colour, it doesn't texture it.

**How a paint looks** (`packages/stage/src/paint.ts`; the owner's choice from picture sheets, 24 December 2026):
1. **A surface with a picture is tinted**, as in Alice: the picture times the paint. White leaves it as it was made.
2. **A model with plain colours keeps its light and dark parts.** Its main colour becomes the paint, darker parts take a darker paint, and lighter parts go towards white. So a barn painted blue has blue walls, white trim and dark windows. A tint would be nearly black (red on a green tree), and one flat colour would lose eyes, windows and markings.
3. **The main colour** is the one covering over half of the model. If none does, it's the lightest of the largest colour and any covering at least three quarters as much: the rocket is white, though its red fins have a little more surface.
4. **White paints a plain-coloured model white.** It doesn't bring back its own colours, as Alice's white does, so the Alice import leaves white out of a set-up (spec 19).
5. **A model with both** counts its pictures as white when finding the main colour.

**Picture skies** (the owner's choice, 10 Nov 2026: a few new picture skies, with the 20 template skies staying colours, because code sets the atmosphere colour and fog fades to it):

1. **New ids,** `storystage/Sky/<name>`, that don't clash with the templates' (for example `storystage/Sky/clearDay`): a clear day, a cloudy day, a sunset and a night sky to start with.
2. **The item:** a `.glb` sky dome, an inward-facing sphere centred on the origin with a radius of 200 m (inside the 256 m far clip; the stage scales it, and when the camera sees further than 256 m, to reach a big model such as the life-size Great Pyramid, it grows the dome to match), about 1,000 triangles. It has one unlit material with an equirectangular picture of at most 2,048 pixels, WebP and sRGB. The middle of the picture (u = 0.5) faces +Z, the way the default camera looks, with +Y up.
3. **Its atmosphere colour** is the average of the picture's horizon band. The build reports it, and the stage's sky table (`SKIES`) gets an entry for each picture sky with that colour, so fog fades distant things into the picture rather than against it.
4. **Its lighting:** each picture sky comes with a lighting of the same name (`storystage/Lighting/clearDay` for `storystage/Sky/clearDay`), which the stage adds with its `SKIES` entry, as each template pairs a sky with a lighting. Its colours from above and below suit the picture: warm for the sunset, dim and blue for the night. The build suggests a pair with each sky, so a sunset doesn't light a scene like noon.
5. **What the stage does with it** (S3):
    - It keeps the dome on the camera, as if infinitely far, and draws it unlit, without fog, behind everything. It's in pictures, crossfades and fades like everything else.
    - Fog and the background colour follow the atmosphere colour, as for any sky.
    - **Setting the atmosphere colour tints the picture** (the owner's choice, 10 Nov 2026): by the new colour divided by the sky's own, capped at 1. A program that darkens the sky at dusk sees it darken, and setting it back shows the picture unchanged.
    - **A picture sky without its item is reported,** unlike a ground. It has nothing to fall back to but its atmosphere colour, so when its id is in `SKIES` but Backstage has no item (the web build without a shipped Backstage, or an older Backstage), the stage draws that colour, the scene plays on, and it's reported as `{ kind: 'backdrop', id }`, the same as an item that fails to load.

**Sources:** ambientCG and Poly Haven, both CC0, checked item by item as in section 3. The files are kept in the assets repository, pinned like the other sources' originals. Poly Haven's API asks for a User-Agent naming the client; the tools send a generic one. Each item's credit names its maker and the site, although CC0 doesn't ask for it.

**Sketches and the Prompter:** each item gets the backdrop sketch of section 7 (rule 6), and the Prompter's catalogue lists it under Backdrops with its description, as for any item.

**Alice's grounds** (`ALICE_GROUNDS`, `@storystage/backstage`): each of Alice's 30 `SGround.SurfaceAppearance`s, in Alice's own spelling (`BROWN_SAVANA_GRASS`), mapped to its ground, so an imported world keeps its ground (spec 19, S6). A ground with a colour or picture of its own is left out, and the import reports it. `ALICE_SKIES` and `ALICE_LIGHTING` do the same for the skies and lights of Alice's own starting scenes, which the stage's tests check against its own. A test checks every id against the stage's `GROUND_TYPES`.

## 2a. The joint map

The joint map (workplan 3.3) is the list of joints every model is mapped onto, so one block, gesture, walk cycle or "look at" works on every character of a class. The code is the source of truth: `packages/backstage/src/joints.ts` (the map) and `skeleton-map.ts` (mapping a model's bones onto it). `docs/spec/10-crosswalk.md`, section 2, is the background.

### Rules

1. **One joint set per jointed class.** `biped` (Biped), `quadruped` (Quadruped), `flyer` (Flyer), `swimmer` (Swimmer) and `slitherer` (Slitherer). Props, transports, text and billboards have no joint set. A transport's moving parts (propeller, axle, rudder) are the model's own joints (rule 6).
2. **Humanoids use VRM 1.0 bone names as ids.** All 55 VRM humanoid bones are in the map, from `hips` to `rightLittleDistal`. Each has an H-Anim 2.0 (ISO/IEC 19774) joint, so the map can be exported to the standard. The 15 bones VRM requires (hips, spine, head, and the upper arm, lower arm, hand, upper leg, lower leg and foot on each side) are **required**. A character without all 15 is **prop only**: it can move and turn, but not walk or gesture.
3. **Alice's words are the words on the blocks.** For example, `leftLowerArm` shows as "left elbow" and `jaw` shows as "mouth". Alice's naming trap is kept for learners: Alice's "shoulder" is VRM's upper arm (`leftUpperArm`), and VRM's `leftShoulder` is the "left collarbone". The words are display names, so the Story API (S6) may change them without changing any id.
4. **Alice's extra humanoid joints fold onto the standard.** Alice's wrist and hand map to `leftHand` ("left wrist"), and Alice's ankle and foot map to `leftFoot` ("left ankle"). When a model has both, the wrist and the ankle are used. The ring finger, missing from Alice's biped class, is added (`leftRingProximal`, "left ring finger"). Alice's eyelids are kept as StoryStage joints (`leftEyelid`), which are not VRM bones. A VRM model blinks with its expression instead.
5. **Animals use Alice's joint sets, published as StoryStage's open extension.** No standard covers animals. Ids are Alice's names in camel case (`backLeftHock`, `leftWingTip`, `frontLeftFin`). A numbered chain counts from the base: Alice's `TAIL_0` to `TAIL_3` become `tail` to `tail4`. Every class shares the face joints with humanoids (`head`, `jaw` for the mouth, `leftEye`, `rightEye`, `leftEyelid`, `rightEyelid`), so "look at", "speak line" and lip sync work on every class. Required joints:
    - quadruped: spine base, head, and the front shoulders and knees and back hips and knees;
    - flyer: spine base, head and both wing shoulders;
    - swimmer: spine base, head and tail;
    - slitherer: spine base and head.
6. **Extra joints are optional on every class.** Many Alice models add the same joints beyond their class's set: lower lip (94 models), ears and ear tips (40), tails on bipeds, hair, horns, trunk, tongue, eyebrows, wings on quadruped dragons, and fin tips. These are listed once (`EXTRA_JOINTS`) with words, so they mean the same on every model. Where a class already has a joint with the same id, the class's own is used. Any other joint a model has (a skirt, a cloak, plumage) is the **model's own joint**, named from its Alice name (`SKIRT_BASE` becomes `skirtBase`, "skirt base"). It works with the joint blocks, but no shared gesture uses it.
7. **The manifest lists a model's mapped joints** (`joints` in `backstage.json`, section 1) in map order, then the model's own joints, or `prop-only`.
8. **Alice's joints that move no skin themselves count too** (`@storystage/backstage/skin`, 25 Dec 2026). A joint is listed if part of the model moves with something that hangs from it, as the Alien Robot's eyes hang from its head, or if the class requires it, as a ghost's feet under its sheet. The build and the import keep every node of a model that would otherwise lose a joint its class requires.

### Mapping a model's bones

`mapSkeleton(boneNames, skeleton)` maps a model's bones onto the map. The converter (3.2), the MakeHuman and CC0 pipelines (3.5, 3.7) and the import pipeline (3.11) all use it.

- **Names are normalised** before matching: lower case, with no namespace (`mixamorig:`, `Armature|`), rig prefix (`DEF-`, UniVRM's `J_Bip_C_`) or separators.
- **Each naming convention is tried on its own,** because the same word means different bones in different tools. Alice's "shoulder" is Mixamo's "arm", and Rigify's first `spine` is the hips. The conventions are:

    | Convention | Where it comes from | Example: left upper arm |
    |---|---|---|
    | `storystage` | Our ids (VRM 1.0 names for humanoids), as our pipelines write them | `leftUpperArm` |
    | `alice` | Alice's `JointId` names, from the converter (3.2) | `LEFT_SHOULDER` |
    | `mixamo` | Mixamo, common in files learners bring in (3.11) | `mixamorig:LeftArm` |
    | `unreal` | The Unreal mannequin, and MakeHuman's "game engine" skeleton (3.5) | `upperarm_l` |
    | `rigify` | Blender Rigify deform bones; for four-legged animals, Rigify's wolf, cat and horse metarigs | `DEF-upper_arm.L` (an animal's front left shoulder: `DEF-front_thigh.L`) |
    | `generic` | A plain name with a side before or after: UniVRM 0.x, Kenney, KayKit and hand-made rigs | `upperarm.l`, `L_UpperArm` |

    Animals are matched by `storystage` and `alice` names, and four-legged animals also by Rigify's four-legged metarig (18 Nov 2026, for Styloo's CC0 animals; Blender makes it, so galleries' animals often come with it). There the spine is numbered from the tail's tip: `spine` to `spine.003` are the tail (`tail4` to `tail`), `spine.004` the pelvis, `spine.005` to `spine.008` the back (`spineBase`, `spineMiddle`, `spineUpper`), `spine.009` the neck and `spine.011` the head. The back legs are `thigh`, `shin`, `foot` and `toe` (hip, knee, hock, toe); the front legs `shoulder`, `front_thigh`, `front_shin`, `front_foot` and `front_toe` (collarbone, shoulder, knee, ankle, toe). Any other animal from elsewhere imports as prop only, until a later version adds a mapping step for the teacher (WP3i); a shipped one may rename its bones in its source list.
- **A deform bone wins a tie** over its `ORG-`, `MCH-` and control twins of the same name, since a file that keeps Rigify's whole control rig has them all and only the deform bone moves the mesh.
- **On the stage, a bone the skin follows wins over anything else of its name** (27 Dec 2026, issue 1441). Sketchfab's horse has a bone `tail` and a mesh `Tail`, and turning a skinned mesh does nothing.
- **The convention that finds the most required joints wins.** A tie goes to the one that maps more joints, then to the order in the table.
- **Within a convention,** the preferred name wins (wrist over hand, ankle over foot), then the bone nearer the root. A spine numbered from the hips (`spine_01` to `spine_05`) is spread over `spine`, `chest` and `upperChest`: the first, middle and last bones.
- **No bone maps to two joints, and no joint to two bones.** The result lists the bones left unmapped and the required joints missing. The import report (3.11) turns these into plain words ("skeleton mapped (20 of 22 joints)").

The bone-name fixtures in the tests are written from each tool's documented naming. WP3b checks them against real files from each source, and adds a fixture for every source it ships.

### Hands and other people's bodies (27 Dec 2026, S3)

The owner's choices of 27 Dec: "hands stop", and for hugs "arms go round". Both follow from "reach for" as it is. There's no new block, nothing new in a film's file and no new format version.

1. **A hand that reaches for somebody stops at their body.** It lies flat on the first part of them in its way, instead of going in. A person's shape is the rods fitted along their joints (`packages/stage/src/rods.ts`), as the automatic check for overlapping characters uses.
    - Only the five classes that act have a body for this. A hand goes to a thing exactly as before, whether or not the thing has moving parts, and so it does to a stand-in, or a model whose rods can't be fitted.
    - The nearer hand reaches, for somebody or for a thing. If it holds something and the other hand is free, the free one reaches instead. Before, what it held was left in the air. If both are full, the nearer reaches, as it always has.
    - A block that turns a joint of a full hand still turns it.
2. **Two people who reach for each other's trunk put their arms round each other** (`packages/stage/src/hug.ts`). Both must be reaching for the other, or for the other's hips, spine, chest or neck, and be upright, facing each other and near enough for their arms.
    - The taller one's arms go over and the shorter one's under. Two of a height are told apart by their ids, so it's the same every time.
    - A small child holds an adult round the waist: no arm goes higher than it easily lifts, or lower than the other's hips.
    - An arm that holds something stays as it is, and the free one goes round.
    - A hand with no shape of its own counts as its fingers, or as the end of the arm if none is drawn (100Avatars' Bat Pot and Cool Bee).
    - Arms that are too short go as far round the outside as they can. Too far apart, or reaching for a hand or a face, they follow rule 1.
3. **It depends only on the moment.** Rehearse, the automatic check, a still and an export all show the same picture, whichever moment came before it. Arms open and close smoothly as one of the two moves off.
4. **A film already made comes right by itself.** Its next Rehearse or export shows the hand stopping, the arms going round, or the free hand reaching, with nothing to change. The exception is a film where somebody reached **into** somebody on purpose, such as through a ghost: that hand now stops at the ghost.
5. **Known, and left for now:**
    - Two people in the same place: if one walks out through the other while reaching across their neck or head, the arm can jump, by up to about 28 cm. Their middles have to be within about 8 cm of each other.
    - Somebody made only taller, wider or deeper: how thick their hands and body are goes by an average of the three, so a hand may stop a little early or late.
    - Hugging a copy of themselves, 15 of 243 people's arms still go in by more than 3% of their height. The three deepest are round or bulky bodies, where it can't be seen: Mr Bush is the most, at 10.5%.
    - Two people who reach for each other's hands each reach for where the other's would be if they weren't reaching (spec 02, section 2b).
    - "Walk to" leaves two people too far apart to hug: about 66 cm for MakeHuman's people, whose arms go round within about 40 cm. One of them has to move about 30 cm forward first. People with short arms or wide clothes, such as Agnes or KayKit's knight, never get their arms round, and their hands stop at the other's sides or front.
    - Red Riding Hood's arms are hidden under her cloak, so a reach shows nothing on her.

## 2b. The sound shelf

Backstage's sounds: openly licensed music and sound effects that any film can play, as it can place any shipped model (decision 0076, workplan 11.7; the owner's choices of 21 and 22 Nov 2026). Each sound's `length` was agreed with S2 and S3 on 26 Nov 2026, so the runtime can time `playAudio` without decoding anything. The manifest change (rule 10) is built (manifest 2.5.0, 29 Nov 2026), with the shelf empty until its first build.

### Each sound

`backstage.json` lists the shelf's sounds in `sounds`, beside the models in `items`. A sound isn't a model: it has no class, joints, budget of triangles or sketches. `@storystage/backstage`'s manifest type is `ShelfSound`.

| Field | What it holds |
|---|---|
| `id` | `source/Kind/name`, where the kind is `Music` or `Effect`: `kenney/Effect/door-creak`, `macleod/Music/morning-walk`. It's what a film's `SoundRef` holds (spec 03, section 1.7), and matches the form production checks a shelf id by (`SHELF_SOUND`). Unique, never reused, and never a model's id |
| `displayName`, `themes` | The name learners see, and words to browse by |
| `description` | Optional. What it sounds like in plain words, one line of at most 120 characters, as for a model (section 1, rule 5): "a wooden door creaks slowly open" |
| `files.sound` | The MP3 file (rule 3) |
| `length` | The whole file's length in seconds, more than 0, measured when the shelf is built (rule 4). The same name and meaning as `SoundClip.length` |
| `bytes` | The file's size |
| `licence`, `credit`, `source`, `publicDomain` | Section 3, in the same types as a model's, so the credits code (`creditsBySection`, `LICENCES_NAMED_IN_CREDIT`) serves both unchanged (S2's review) |
| `origin` | `shipped`. The shelf is shipped only: a class imports a sound into a film (spec 03, section 1.7), not into Backstage |

### Rules

1. **A shelf sound plays whole.** It has no trim: its part runs from 0 to `length`. So:
    - `playAudio` takes `length` (spec 02, section 9, point 9), and the runtime's `load` gives it as `StoryContext.sounds[id]` (S2), as an imported clip gives `trim.end − trim.start`;
    - a music cue that plays it has `0 ≤ from < to ≤ length` (spec 03, section 2.3), checked against the shelf.
2. **A sound the shelf hasn't got plays as silence** and reads "Missing sound", as spec 02 and spec 03 say: an id from a newer Backstage, or one taken off the shelf. Ids are never reused, so an id never names a different sound.
3. **The files are MP3** (owner, 22 Nov 2026): music at 160 kbps and effects at 128 kbps. The build makes each once from the source's own file (Kenney's OGG, Kevin MacLeod's 256 to 320 kbps MP3s) with ffmpeg, a build tool only, never linked into the app (CLAUDE.md, rule 8). ffmpeg isn't installed yet, and adding it needs the owner's agreement. Each file keeps within an import's limits (`SOUND_LIMITS`): at most 10 minutes and 25 MB. So a shelf sound plays wherever an imported one does. **The owner's exception** (29 Nov 2026): two pieces of music ship whole though they run longer, Vltava (12:55) and The Hebrides (11:28). The manifest takes up to 15 minutes (`SHELF_SOUND_LIMITS`), and the build refuses anything over 10 (`SHELF_SOUND_USUAL_SECONDS`) unless its list entry names the exception (`overLimit`). Decoded, a 13-minute piece is about 275 MB in memory, so it waits for the 4 GB Chromebook's test like a long import (3.9). That test measures its memory in Rehearse, in the Screening room (each holds its own decoded copy, about 270 to 300 MB) and in the export (about 300 MB at its peak), and how long it takes to decode, which is how late its music starts (S2 and S3).
4. **The build measures `length`** from the MP3 it ships, not from a tag or the source's own listing:
    - the frames times the samples in each (1,152 for MPEG-1 Layer III), at the file's sample rate;
    - less the encoder's delay and padding, where the file's LAME header gives them;
    - in seconds to three decimal places.
    The app never measures a shelf sound. A file whose frames can't be read is refused by the build. The test that loads every shipped model (section 8) does the same for each pinned sound. **S3 and S2:** with the first build's first file, S3 checks whether a browser's decoding keeps the encoder's delay, in Edge and on the reference Chromebook, so a loop from 0 to `length` starts on time; the player makes up for it if one does. The export decodes with the browser too, so its mix makes up for it in the same way (S2), or a looped shelf track would drift apart between Rehearse and the film.
5. **What's on it** (owner, 22 Nov 2026): about 50 pieces of music, each whole, about 180 MB, and about 300 effects. They come from Kenney (CC0), Freesound item by item (CC0 or CC BY 4.0), Kevin MacLeod (CC BY 4.0) and Musopen (public domain, item by item). Nothing goes on the shelf before the owner has listened to it and picked it. There are no weapon sounds (owner, 21 Nov 2026). The seven models that are exceptions to the no-weapons rule (section 3) don't change that. The shelf is part of the bundled Backstage (decision 0062, as updated on 23 Nov 2026), and the build report gives its size.
6. **Licences are checked item by item,** as for models (section 3):
    - Shipped sounds carry only CC0, CC BY 4.0 or 3.0, or `public-domain`. CC BY 3.0 joined with the first build, for a recording the owner picked (29 Nov 2026), as shipped models may have it.
    - A Musopen recording ships only if its own Wikimedia Commons page shows that same recording as public domain (owner, 22 Nov 2026), with its record in `docs/legal/public-domain/musopen.md`.
    - The licence audit gains each sound source first, then the manifest.
7. **Credits** (section 3a):
    - The About screen lists every shelf sound, after the models, under **Music** and **Sound effects**.
    - A film's end credits list the shelf sounds it plays, by the same rules: each once, A to Z, with its credit line, licence and page. **Plays** means what the export mixes (S2): each Sound FX the measured run played, and each music cue `musicPlays` places, in the scenes played. So a cue placed after its scene's end isn't credited.
    - In the credits, **Music** and **Sound effects** come after the models' four sections (spec 08, section 7). A CC BY 4.0 line links its deed; a CC0 or public-domain line has no link.
    - Kevin MacLeod's line is the one he asks for: "<Title> Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0".
    - The build re-encodes every file, so a CC BY sound is credited with `creditFor` as changed, as a glTF model is (section 3a, rule 4).
8. **The studio shows the shelf by kind** (S5's review): the id's middle part, `Music` or `Effect`, under the headings learners see, **Music** and **Sound effects**, as the About screen has them (rule 7). The Sound FX track keeps its own name: a track isn't a shelf heading.
    - **Add music…** lists the film's own sounds first, then the shelf's Music, then its Sound effects, each A to Z by name (07-ux, section 7.7, S5).
    - **`playAudio`'s cascade** groups them by kind as spec 14, section 3a groups a long list (S5 and S6), not as one list of some 350.
    - **A shelf sound says it's from Backstage** wherever a film's own sound of the same name could be beside it, in a list row or on a timeline bar. The words are 07-ux's (S5).
    - Shelf sounds aren't in the Prompter's catalogue (section 4a) in this version; adding them would need a decision of its own.
9. **Loading** (section 4b):
    - `openBackstage` answers `sounds`, and `sound(id)` gives the file's address and `length`.
    - `checkBundle` checks the sound files as it checks every file the manifest names.
    - A sound is fetched only when a film plays it, never the whole shelf and never at start-up (S3's review). Rehearse's player (`packages/sound`, `LiveSounds.prepare`) reads a scene's sounds as the run starts, so music starts on time: its music cues, the cue carried in from an earlier scene, and each sound a `playAudio` block names in words. Any other, such as one named by a variable, is fetched when it's first heard, and starts part-way in, in time with the picture. A fetch that fails, offline for example, plays as silence (rule 2). The export decodes each sound it mixes (spec 08, section 4).
10. **The manifest change:** version 2.5.0 adds `sounds`, required and possibly empty, and `ShelfSound`, in a `contract` pull request.
    - **As built** (`@storystage/backstage`, 29 Nov 2026): `ShelfSound`, `SHELF_SOUND_ID` and `shelfSoundKind(id)`, `SHELF_SOUND_LICENCES` (CC0, CC BY 4.0 and 3.0, public domain) and `SHELF_SOUND_LIMITS`, which production's tests hold to `SOUND_LIMITS`. `validateManifest` checks each field above, and that no sound shares an id with a model or another sound. `Backstage.sounds` and `Backstage.sound(id)` give `{ url, length }`, or null for a sound the shelf hasn't got (rule 2). A combination answers from the first Backstage that has it, and a class's Backstage has none.
    - **The lock** (`backstage.lock.json`) gains `sounds`, the number of shelf sounds the pinned manifest lists. `pnpm backstage:fetch` takes the `sounds` folder only when there are some, and `checkBundle` checks the count and each file: there, and measured by `mp3Facts` to the manifest's `length`, so a file without its LAME/Xing tag is refused (Edge and Chrome trim the encoder's delay only by that tag, and neither Rehearse nor the export makes up for it: S2 and S3). The build keeps the shelf as it is until the shelf's own build makes it.
    - **For the apps (S8):** the `backstage` protocol serves an `.mp3` as `audio/mpeg`, and the Android install-time pack takes the `sounds` folder.
    - **The shelf's build** (`tools/backstage-sources`, `pnpm --filter @storystage/backstage-sources build-shelf <folder>`): the lists are `shelf/<source>.json` in the Backstage folder, beside `sources/` (a sound isn't a model). Each sound names its kind, name, display name, themes, licence, credit, page and a pinned fetch (a committed original by commit, or a URL with its SHA-256). It may give a `trim` (CC0 and public domain only: a CC BY piece ships whole), with a `fadeIn` of up to a second where the cut lands in a recording's hiss (S3's review of #850) and a `fadeOut` of up to a second where it stops mid-sound (S3's check of backstage-assets#54), and `level: 'even'` (EBU R128 loudness, for an effect recorded quietly or loudly). ffmpeg makes each MP3 at 44.1 kHz (MPEG-1: ffmpeg's own decoder leaves MPEG-2's delay in, 529 samples), at its kind's bit rate, with a LAME header and no tags. `mp3Facts` measures `length` from its frames less the header's delay and padding, and refuses a file it can't measure exactly. The build writes `sounds/`, the manifest's `sounds` and `shelf-provenance.json` only once every sound has built. **A sound's length stays put between releases** (S2): a sound whose inputs haven't changed since the last build (the same file and hash, trim, level, bit rate and sample rate, from `shelf-provenance.json`) keeps its MP3 byte for byte, unfetched, whatever ffmpeg the build has now (8.0.1 and 9.1 trim a source MP3 about 70 ms apart). Only a sound whose own inputs change is made again, and `shelf-report.md` lists every length that moved, for the build's reviewer. It fetches one file at a time, two seconds apart, with a User-Agent naming the project (never a person), and waits as long as a busy server asks (429 or a 5xx, up to ten minutes; `polite-fetch.ts`, one call at a time even if started together): Wikimedia's file server refused quick fetches on 29 Nov 2026.
    - **Credits** (rule 7): `shelfCredits` and `Backstage.soundCredits()` give Music and Sound effects for the About screen, after the models (**S5** shows them). A CC BY line names and links its licence; a CC0 or public-domain line has no link. A film's end credits for shelf sounds are S2's (`playedSounds`, #757).
    - It's reviewed by S3 (Rehearse's player), S5 (the Sound view and the cascade), S7 (the Prompter's catalogue, which leaves sounds out) and S2 (the runtime's lengths and the export's credits).
    - An older manifest is rebuilt, not read (section 1, rule 4), so the change lands with a rebuilt Backstage pinned in `backstage.lock.json`.
    - **S2:** the runtime adds shelf lengths once that type is on main. **Done** (29 Nov 2026): `PlaybackOptions.shelf` takes `Backstage.sounds`, and `soundLengths` gives each shelf sound its `length` in the `load`; the export (`exportFilm`'s `shelf`), the rough cut (`ScreeningPlayer`'s) and the check (`CheckRun`'s) pass it on. The studio gives it once the model source has the shelf (S5).

## 3. Sources and licences

The licence audit, `docs/legal/licence-audit.md` (workplan 3.1), lists every candidate source with its licence as checked, the credit line, and a verdict: ship, ship per item, not yet, or don't ship. Its appendix A lists every model in Alice's gallery. In short:

1. **Shipped licences:** CC0, CC BY 3.0 or 4.0, `permission` with a written record in `docs/legal/` (Carnegie Mellon's Alice models, 0096; the commissioned cast), or `public-domain` with its record in `docs/legal/public-domain/` saying why, and keeping any guidelines that come with it (NASA's own models, the owner's choice of 18 Nov 2026: credit NASA, no endorsement, no NASA insignia), or `VRM-PL-1.0`, the [VRM Public License 1.0](https://vrm.dev/licenses/1.0/), for a VRM file whose own licence settings allow redistribution, commercial use and use as an avatar by everyone (the owner's choice of 19 Nov 2026, for Seed-san, for the stage's expressions). Its credit line names the author and the licence, as the licence asks when credit is required. Never CC BY-SA, NC or ND, and never "not sure", in the shipped catalogue. Learners' imports may use any licence on the short list (section 6), with the limits in `mayDistribute`.
2. **A credit line for every item, CC0 included,** so the About screen and film credits name every maker (WP11.4).
3. **A source URL for every item,** pointing at the item's own page, with the date retrieved. The licence is checked item by item, never per pack.
4. **Not shipped:**
    - Weapons (the owner, 21 Nov 2026), but for seven models, the owner's exceptions of 25 Dec 2026 (0102): Alice's arrow, arrows, bow, quiver, spear and Thor's hammer, and the Good Knight (`osa/Biped/good-knight`), who wears a sword and has a shield.
    - Of Alice's models: the cola bottle, which copies a well-known brand (`HELD_BACK`; section 3).
    - Anything drawn from The Sims 2's art (WP17.7). That includes 95 of the 435 models in Alice's own gallery and two Bamboo variants; Alice's jars mark them `SIMS2`.
    - Quaternius, whose licence forbids redistribution as an asset pack, unless Quaternius gives written permission (the owner is asking).
    - Mixamo and general Sketchfab.

A change to a source's verdict changes the audit first, then the manifest.

### Pipelines

Each source reaches Backstage through a pipeline that reads its files, maps skeletons (section 2a), measures size and writes manifest items with the licence, credit line and source from the audit. Models are simplified to the device budget in WP3c (section 4), not here.

- **Alice's models** (3.2, `tools/convert-alice-models`):
    - A Java program drives Alice 3.9's own loader and glTF exporter from an Alice installation. It never converts a variant Alice marks `SIMS2`.
    - It names meshes uniquely, because the exporter finds each mesh's skin by name.
    - A finishing step turns each model to face +Z (Alice's models face -Z), maps its joints with the Alice convention, and reports triangles and texture sizes.
    - **Shipped since 24 Dec 2026** (decision 0096), on Carnegie Mellon's word, with its letter to follow. `shipped-cli.ts` writes the list, `sources/alice.json`: every converted look, each with its `alice`, the licence `permission`, its record (`docs/legal/permissions/cmu-alice-models.md`) and a credit naming its maker, Alice 3 and Carnegie Mellon University. The owner decided on the last of them on 25 Dec 2026. `HELD_BACK` (`shipped.ts`) names the one that never ships, the cola bottle, and `ALICE_REPLACED` (`@storystage/backstage/alice-gallery`) the plain bottle of water an Alice world gets for it. `NEW_ART` (`repaint.ts`) names the looks with a new picture: the four circus posters, and the red biplane and Red Rover, whose German crosses and logos are painted out. `TURNS` names the models Alice has facing sideways, which are turned so their front is seen: only the circus posters, whose picture is on their side. `PEOPLE` gives the theme `people`, which the object panel tells a person by.
    - **The converted files aren't published:** the build reads them from the assets folder's `generated/`, which is never committed, and a later build uses the models it shipped.
    - **The Prompter's index leaves them out,** as they'd take more than its whole budget. `find_models` finds them, the best look of each, after every listed model that matches as well, and one in the film has its full line (spec 04, section 2.7).
- **CC0 sources** (3.7, `tools/backstage-sources`):
    - Each source has a list in the assets repository (`sources/*.json`). Every item gives its name, class, section, licence, credit line and own page, and is pinned: a GitHub commit, a SHA-256, or an Arweave address, which names fixed content. Only the licences the audit allows to ship are accepted.
    - **No two items of a section share a name** (the owner's rule of 1 Dec 2026): the build stops before fetching anything, and says which they are.
    - **Renamed or dropped items are taken out:** an item the last build shipped that its list no longer names (its id changed, as when the owner moved Poly Haven's rat to Cast on 30 Nov 2026, or it came off the list) is taken out of the manifest with its model, thumbnail, sketches and provenance, and `sources-report.md` lists it under **Taken out**. Items from a list the build didn't read (`--only`), or from no list, are left as they are.
    - The build fetches each item. It packs a `.gltf` into a `.glb`, keeps `.glb` and `.vrm` files as they come (a VRM's expressions and look-at serve later blocks), but pads a binary file's JSON chunk to 4 bytes where its maker left it unpadded, as the format requires (61 of 100Avatars' round 3 do), and maps the skeleton (a VRM by its own bone table).
    - **Real sizes:** an item may give its real `height` in metres. The build scales a glTF model to it under one new root node, since models from galleries such as Poly Pizza come at every scale their makers used (a kite of 6 km, an aeroplane of 30 cm). The manifest's `defaultSize.height` is then that height. VRM files are kept as they are.
    - **Facing:** an item may give a `turn` in whole degrees (`x` first, to stand it up, then `y`), so a glTF model faces +Z and stands up as every Backstage model does (section 1). It's applied before the height is measured. Galleries' models face every way their makers chose. A turn is usually a quarter turn, but a model that leans in its own data takes whatever stands it up: Poly Pizza's crutches take `x: -34`.
    - **Bones:** an item may give `bones`, the model's own bone names each with the joint it is (`{ "Body.002": "head", "wingsupper.l": "leftWingShoulder" }`), for an animal whose maker named its bones in a way the joint map can't read (section 2a). The build renames them before reducing the model, so the joint map, the stage and the sketches read our own ids. Every joint must be one of the item's class and given once, and every bone must be found exactly once in the model. For glTF models only (18 Nov 2026, for Styloo's butterfly).
    - **Clips** (agreed with S3, 18 Nov 2026): an item may give `clips`, which of the model's own animations are its **standard clips**, `idle`, `walk`, `run`, `jump`, `fly` and `swim`, each by name (`"walk": "Armature|Walk"`) or as a stretch of one long track in seconds (`"walk": { "clip": "Take 001", "start": 3.75, "end": 5 }`), for packs that bake every action onto one. The build renames them, drops every other animation, and makes each **play in place**: the drift of the skeleton's root across the ground (the world's x and z, whatever turn the armature has) is taken out evenly from the first key to the last, keeping sway and bob, because the stage moves the object itself. Without `clips` a model keeps its animations as they are. The stage plays an animal's own `walk` or `run` as it goes, `fly` for a flyer, `swim` for a swimmer, and `idle` when it stands, timing a walk from the feet (S3, #544); a model with none gets a gait written in code. For glTF models only.
    - **Excludes:** a list's or an item's `exclude` names nodes and clips to leave out, by whole name with `*` for any run of characters. `allBut` names the only parts to keep, for one piece out of a set in a single file (a crystal out of thirty); a name the file hasn't is refused. A node goes with everything under it and with the animation channels that moved them, and a clip left moving nothing goes too (19 Nov 2026, so one of several animals sharing a file can be kept: Mamzi's elephant, giraffe, zebra and buffalo each keep only their own armature). VRM files are never rewritten.
    - **Standing:** every model but a backdrop is moved, under one new root node, so the lowest point of its rest pose as a renderer draws it, a skinned mesh by its joints, is at y = 0, since the stage stands an object by its origin (S3, 19 Nov 2026; the African penguin's maker put its origin mid-body, so it stood sunk to its head). It's centred across or front to back only where its origin is at or past its edge (outside the middle 80% of its width or length), so a turn doesn't swing it round a point outside it; a model whose origin is within, if off-centre because of a long tail or trunk, keeps it. Props and sets too (the owner's choices of 20 Nov 2026, from before-and-after renders): 64 moved, Poly Pizza's house up 2.66 m and its bench up to its seat, its corner-origin furniture centred, and the Scottish Maritime Museum's snow goggles brought back from 11.7 m away.
    - **Makers' extras are stripped:** every glTF model's `extras`, on the file, its asset record and each part, are cleared (`stripExtras`; the owner's choice of 20 Nov 2026), since nothing in StoryStage reads them and a maker may put anything there (Gobkit's carry its marketing, including a line promoting AI tools). Credit is the source list's. VRM files are never rewritten.
    - **Draco is decoded** (the owner's choice of 21 Nov 2026, for NASA's models): a fetched glTF whose meshes are Draco-compressed is decoded before anything else reads it (`draco.ts`, Google's `draco3dgltf`, Apache-2.0, a build tool only), so every shipped model is uncompressed; the stage and the import never read Draco (section 5).
    - **Covers** (the owner's choice of 21 Nov 2026): an item may give `cover`, boxes to paint out of its model's pictures in the shipped copy, each `{ texture, at, colour? }`: the texture's name, the box in its own pixels as fetched, and `#rrggbb` where nothing around the box is the right colour; otherwise the build fills it with the average of a band just around it (`cover.ts`). Every texture of that name is painted, and a name the model hasn't is refused, so a mark can't be missed. For NASA's insignia and JPL's logo, which aren't public domain (`docs/legal/public-domain/nasa.md`). The fetched file is never changed. For glTF models only.
    - **Glow** (the owner's choice of 22 Dec 2026; decision 0093): an item may give `"glows": true`, which the build writes to the manifest for the stage. A globe with `glow` (the Sun) is marked without it. The build stops if a marked model has no surface that lights itself, because the stage's glow spreads only what does.
    - **Lights** (spec 21, section 5): an item of the class `Light`, and no other, gives `light`, which the build copies to the manifest. Its model is a lamp the build makes (`"fetch": { "made": "lamplight" }`, `firelight` or `spotlight`; `scenery.ts`), for its picture and its sketches only.
    - **Flames** (the owner's choices of 22 Dec 2026; `flames.ts`): an item may give `flames`, with `glows`, for a flame fetched from GitHub. `light` lights the flame in its own colours, and keeps a fifth of them for the scene's lights, which would otherwise wash its reds out to yellow. `dragon` builds a dragon from the flame's pieces, turned, stretched and lit, each in its own colour; it takes the scene's lights in full as well, so it blazes (the owner's choice of 23 Dec 2026). `"fetch": { "made": "fireball" }` is a model the build makes with nothing fetched, lit as `light` lights a flame. All face +Z and come out the same at every build.
    - **Made scenery** (the owner's request of 23 Dec 2026; `scenery.ts`): `"fetch": { "made": … }` also takes `river-bank`, `river-bank-bend-in` and `river-bank-bend-out`, `rope-snare`, `hanging-net`, `leafy-pit`, `bandage` and `schoolwork`, for scenery no free model fitted. The banks take `pictures`, a `grass` and an `earth`, each pinned to its commit as a backdrop's is. A bank is about a metre high with its water's edge at the origin, facing +Z; the straight piece is 12 m long, each curved one turns a quarter circle, and every end has the same outline, so any piece joins any other. The writing on the schoolwork is scribble, not words. All come out the same at every build.
    - **Cut, colour and texture** (23 Dec 2026): an item may give `cut`, the share of its height to slice off the bottom (0 to 0.9; `cut.ts`), for an iceberg's part under the water or a cave's rough floor; its `height` is what is left, and it's for a model with no bones. `colour`, an `rrggbb`, makes the whole model one matt colour. `texture`, 256 or 512, holds its pictures below the section's budget, for a piece that uses a corner of a shared picture.
    - **Globes** (the owner's choice of 21 Nov 2026): an item may give `globe`, `{ ring?, glow? }`, and the build makes its model from its fetched picture, which must come from GitHub (`globe.ts`): a sphere one metre across, the picture wrapped round it with longitude 0 to the front and north up, in 4,096 triangles; a `ring` is a second picture with transparency in the same commit, laid flat round the equator from `inner` to `outer` radii (Saturn); `glow` lights it by itself (the Sun). It is then reduced, turned, sized and stood on the ground as any model. The Sun, the Moon and the planets are sized to hang in the sky above a scene (the owner's choice), Earth 8 m and Jupiter 10 m, not to scale with each other.
    - **Added joints** (the owner's choice of 20 Nov 2026, for Styloo's chicken and ladybird): an item may give `addJoints`, joints its model lacks, each `{ name, parent, at }`: a new node hung on one of its own bones (`parent`) at `at`, a place in the model's frame as fetched. It joins every skin that bone is in, with no vertex weighted to it, so it moves nothing; `bones` can then name it. It lets a model meet its class's required joints where its maker left one out: the chicken has no wings at all (it then walks on its two mapped legs), and the ladybird lacked a head (its wing cases then beat). A model whose parts hang on its bones with no skin in use (the ladybird's wing cases) is mapped from the bones `bones` names, and a model with `bones` keeps its empty leaf nodes through reduction, so a joint with nothing on it isn't lost. For glTF models only.
    - **Worn wings** (the owner's choice of 22 Dec 2026; S3's design): an item may give `wings`, `{ join, lower?, white? }`, for a pair of wings a person wears. It's a Flyer from an unskinned glTF. The build cuts its meshes down the middle at `join` (the model's frame as fetched) and hangs each half on its own node: `wing_base` at the join, `wing_upper.L`/`.R` under it, and, for the meshes `lower` names, `wing_lower.L`/`.R` under the upper ones, so a lower pair moves with the upper. Left is +X. Each upper node sits where its own wing begins, out from the join, because the stage tells which way a wing beats by the side its shoulder is on. The list's `bones` map `wing_base` to `spineBase` and the upper nodes to `leftWingShoulder`/`rightWingShoulder`; the lower nodes stay unmapped. A pair has no head, so the manifest lists its joints from the wing joints alone, where another Flyer without a head would be prop-only. `white` repaints every surface near-white, so paint shows. In place of standing on the ground, the join sits 0.1 m behind the origin, at its height: "move to" a wearer's `spineUpper` sets the wings on the back, and "ride on" keeps them there. They beat while their wearer moves; the learner's own spread, fold or turn wins (S3, #1163). They move with the wearer's upper body, so they stay on the back through a bow, a sit, a lie or a jump (S3, #1466). Taken off part-way through one, they stay where they're seen, and distances and events go by that place from then on.
    - **Gait** (manifest 2.4.0; the owner's choice of 20 Nov 2026, agreed with S3): an item may give `"gait": "hop"` for an animal the stage should hop in code, the frog, whose one clip is a throat swell. Only for an animal in the cast whose class has joints and isn't Biped, and never beside a `walk` clip of its own, so the two can't disagree: the source list refuses a `walk` in its `clips`, and the build refuses a model that still has a clip called `walk` once its clips are made (S3's review). The build copies it to the manifest, and Backstage's `find` passes it to the stage. `own` (25 Dec 2026, with S3) is the other way about: the build refuses it for a model with no clip called `walk`.
    - **Copies are dropped:** a mesh placed twice in the same place, as some converted models carry it, is removed before reduction (`dropDuplicateInstances`, in `reduceModel`, so imports get it too). It costs triangles, and its sketches would show nothing clean.
    - **Backdrops are made from pictures** (section 2, `backdrops.ts`):
        - An item in the `backdrops` section gives `backdrop: { kind: 'ground', tile, look? }` or `{ kind: 'sky', exposure?, tint?, ahead? }`, and fetches its picture (`.jpg`, `.png` or `.webp`), pinned like a model. A sky's `exposure` (0.05 to 1) scales its light in linear light and its `tint` (`rrggbb`, what white becomes) colours it, because a gallery's tonemapped pictures are each exposed to look bright, so a night sky comes as bright and grey as noon. Its `ahead` (0 to 1) is the picture's column that faces straight ahead (+Z), so a sunset's sun is in front of the default camera, not off to one side.
        - Its id is the stage's: `storystage/Ground/<name>` with the class `Ground`, or `storystage/Sky/<name>` with the class `Scene`, since a sky belongs to the scene and the Story API has no sky class. It takes no `height`, `turn` or `exclude`.
        - The build makes the ground's tile, colour-matched to `look` in linear light, or the sky's dome. The thumbnail is the picture itself, since a flat tile seen from the front shows nothing.
        - `sources-report.md` and `provenance.json` give each ground's average colour as fetched and as shipped, and each sky's horizon colour with a suggested lighting, for the stage's tables.
        - The Prompter's catalogue lists backdrops without a size or joints, and says they're set as a scene's backdrop, not added.
    - It writes the manifest items, `provenance.json` (every file fetched, with its SHA-256) and the sketches.
    - **VRM 0.x avatars face -Z.** The sketches turn them; the stage's loader must too (S3).
    - Before a build is merged, a person looks at each new item's sketches for respectful, age-appropriate representation.
- **Everyday people** (3.5, `tools/makehuman-export`):
    - `people.json` lists them, checked against MakeHuman's CC0 system pack. The owner reviews the list and then the renders.
    - A workflow in the assets repository runs Blender with MPFB2, headless. These are GPL build tools, never linked into the app; the people they make from CC0 assets are CC0.
    - Each person is rigged to the `game_engine` skeleton, which the joint map reads by its `unreal` convention.
    - **Colours change the texture's pixels,** because a shader tint would not survive glTF. An outfit's shirt and jeans share one texture, so denim is told apart by being blue and left alone.
    - **Only hair, eyebrows and eyelashes are see-through,** and glasses' lenses. MPFB2's game material marks everything see-through, and the script makes the rest solid. Glasses are written as glTF's MASK, so their frames are solid and their lenses clear (the community's CC0 `glasses01` pack, 10 Nov 2026).
    - Textures are shrunk to 1024 pixels here. Triangles (33,000 to 47,000 each) are reduced in WP3c.
    - **Skin that clothes hide is painted plain** (25 Dec 2026, `src/hidden-skin.ts`). MakeHuman's skin picture shows a whole unclothed body, and the file carries it even where the clothes cover it. The build finds the parts of the picture that the model's own triangles use, and paints the rest one plain skin colour, so nobody who opens the file finds it. What's seen doesn't change.
- **Found characters without a usable skeleton** (3.6, `tools/backstage-sources/blender/autorig.py`; owner, 14 Nov 2026, as Mixamo wasn't working):
    - A model found with no skeleton, or one the joint map can't read, is kept in the assets repository (`originals/autorig/`, with its licence and page), and `originals/autorig/rigs.json` lists it. A workflow there runs Blender, headless, a GPL build tool never linked into the app, and the model keeps its own licence.
    - Blender drops any skeleton, clips and flat ground plane it brought, and finds the joints from its shape, as a person standing in a T-pose facing the front. The arms are the widest part and the legs the two columns at the bottom. Hips, shoulders and knees can be given as fractions of the height when the shape hides them (a long skirt or a cloak).
    - It makes a skeleton with our joint names (section 2a), so the joint map reads it as it is and the stage poses it like any humanoid resting in a T-pose. It binds the mesh with Blender's automatic weights. Those miss a surface that comes in loose pieces, as a glTF's often does, so a corner they leave out takes its weights from a copy of the model joined up, or else goes to its nearest bone (23 Dec 2026; before that, the Gingerbread Man's body tore and his arms couldn't rise).
    - Three more things can be given for a model whose shape hides them (25 Dec 2026, for the Astronaut in white and the Chimpanzee). `hand` says where a hand is, for arms that hang close to the body. `whole` takes every corner's weights from the joined-up copy, for a model made of loose flat pieces. `rigid` makes each loose part move with one bone of the hips, spine, chest or head, so a backpack or a hose doesn't follow an arm.
    - A part named `still` (`arms`, `legs` or `head`) keeps its bones but moves no mesh. Red Riding Hood's cloak hides her arms, so they mustn't pull it about.
    - It renders each model at rest and posed (arms down, a step, the head turned) for review, and the item's source list fetches the result as `generated`, like the MakeHuman people.
- **Animals without a skeleton** (`tools/backstage-sources/blender/animals.py`; the owner's choice, 25 Dec 2026):
    - 20 four-legged animals that slid along with stiff legs have joints, so the stage walks them in code. `originals/autorig/animals.json` lists them, with where each one's neck and head are, as fractions of its own size, as no shape says so by itself. It runs in the same workflow as the characters above.
    - It finds the four feet, follows each leg up to where it joins the body, and makes a skeleton with our Quadruped joint names (section 2a). Each corner is weighted by how near it is to a leg's line, blending over each joint, and the rest is shared by the spine, neck and head.
    - Animals whose legs are folded, tucked under or too short to swing are left out: they slide, or hop where hopping suits (`gait: "hop"`, the kangaroo, mouse and red squirrel).
- **Another model's moves** (`tools/backstage-sources/blender/moves.py`; the owner's choice, 25 Dec 2026): the gorilla and orangutan walk on their knuckles and gallop as Animal Animator's chimpanzee does (CC BY 4.0, kept in `originals/autorig/`), and the Chimpanzee has its upright walk.
    - `moves.json` says which joint of ours follows which of theirs. Each hand and foot follows the other animal's path, scaled to this one's limbs, so it reaches the ground where theirs does.
    - The clips are saved in the model as its own `walk` and `run`. The stage plays an animal's own clips. An upright character takes the walk all people share, except the Chimpanzee, whose entry asks for its own (`gait`, §1). The credit names both makers.
- **Characters made from parts** (3.6, `tools/backstage-sources/src/kitbash.ts`; the owner's choice of 15 Nov 2026, as no free model of them exists): a source-list item's `kitbash` recipe makes a storybook character from a KayKit character (CC0), in the build, in Node, before its excludes and reduction:
    - `parts` brings meshes from other characters at the same commit: KayKit's share one skeleton, so a head is bound to this one's skin and a hat hung on its joint of the same name, each keeping its own texture. `copy` duplicates a mesh, turned about a pivot, bound to the same bones or wholly to one (`bone`), so it holds still.
    - KayKit's textures are palettes of 8 × 4 cells, each one colour shaded top to bottom, and every triangle draws in one cell. So `recolour` gives a cell a new hue and scales its saturation and brightness, keeping its shading, or gives it a `colour` outright (for a grey cell, which has no hue); `trim` removes a mesh's triangles in one cell, inside a box if given (an earring; Anansi's beard, which shares its cell with his eyebrows); `thin` squashes the islands a mesh draws in one cell, inside a box, toward their middles (eyebrows).
    - `add` hangs simple shapes on a joint (a ring, a tube, a cap, a snake, a disc, or a `path` through given points), coloured from a cell of the character's own texture so they shade as its parts do, or striped in `bands` of cells, each stripe with its own corners so its colour stays crisp: a circlet, a long skirt, a deerstalker, Anansi's beaded collar and eight striped spider legs.
    - Every part fetched is pinned by the item's commit and recorded in `provenance.json`. The credit names each KayKit character used.
    - Added shapes (`add`: hats, skirts, legs) are wound to be seen from outside, and an open one, such as a hat or a skirt, is drawn from both sides. Until 24 Dec 2026 hats and skirts were wound inwards, so the stage didn't draw them.
- **`bothSides`** in a source list draws a glTF model's faces from both sides, for one whose maker left some facing inwards (the crab, the toy block), as the stage draws a face only from the side it's wound for.
- **`turnInsideOut`** turns round a glTF model's closed parts that are inside out (the red panda's ears, the duck's feathers), so they're lit as they should be. It leaves open parts alone, which have no inside: those need `bothSides`.
- **`hinged`** keeps a glTF model's turning point where its maker put it, at its edge. The build moves any other to the middle when it's near the edge or outside. A door needs its own at the hinge, so "turn left" opens it, and its frame needs the same, so the two fit when they're put in the same place.
- **`solid`** lists the parts of a model that are in somebody's way, and goes into the manifest as it is (section 1). The build stops if one is outside the model by more than a centimetre.
- **Blender Studio's characters** (3.8, `tools/backstage-sources/blender/studio.py`; CC BY 4.0, credited "(CC) Blender Foundation | studio.blender.org"):
    - The assets repository's `originals/blender-studio/studio.json` lists each character that ships: its page, download link and the download's sha256. A workflow there fetches each file from Blender Studio's own link (the owner's choice, 15 Nov 2026), checks the hash, and runs Blender, headless. The files are never committed.
    - Blender takes the character's meshes at rest, without subdivision or hair, joins them, and reduces them to the cast's budget. It bakes the full character's look (subdivided, with hair, fur and stitches, in even light) into one picture of the budget's size, so fur survives as colour.
    - It makes our skeleton (section 2a) with each joint where the file's own bone is, `studio.json` naming which bone, so a production rig such as BlenRig maps whatever its own names. It binds and renders like found characters, above.
    - A character ships only if it still reads as itself, judged by the owner from the renders. Particle hair that defines a character doesn't survive: Spring was left out for her hair, and Autumn, her dog, ships (owner, 15 Nov 2026).
- **Where Backstage's files live** (owner's decision, 25 Oct 2026): the public repository `storystage/backstage-assets`. It holds the shipped glTF files, `backstage.json`, the sketches and each item's provenance. A GitHub Actions job there downloads the CC0 sources, converts them and commits the results, so nothing large is fetched to a developer's PC. The MakeHuman people are made there too, headless, with MPFB2 in Blender (owner's decision, 25 Oct 2026). Both tools are GPL and are build tools only (CLAUDE.md, rule 8).

## 3a. Credits

Credits come from the manifest (workplan 3.4): the About screen lists every shipped model, and a film's end credits (WP11.4) list the models it uses. The code is `packages/backstage/src/credits.ts`. The About screen itself is S5's (the Studio), and the film credits are the export's (spec 08, section 5); both build on `creditsBySection`.

### Rules

1. **Grouped as everywhere else:** Cast, Props, Set and Backdrops, in that order, with empty sections left out.
2. **Each model once,** alphabetically within its section, with its credit line exactly as the manifest gives it.
3. **Each line carries its licence and its page:** a Creative Commons licence's short name and deed link (`LICENCE_LINKS`), and the model's own page. CC BY asks for both. A screen shows them as links; a film shows the name.
4. **A changed CC BY model says so** (owner, 8 Nov 2026): its credit line ends ", changed for StoryStage" (`creditFor`), as CC BY 4.0 asks (section 3(a)(1)(B)). The build changes every glTF model it ships (textures re-encoded, perhaps simplified), and the import pipeline will too, so both write the credit with `creditFor`. VRM files are kept byte for byte, so they aren't changed. CC0 and `permission` credits are left as written.
5. **Notices a source requires,** such as an acknowledgement CMU may ask for its Alice models, are added here when the permission that requires them is recorded in `docs/legal/`.

## 4. Budgets

Every model is reduced to a budget, and every scene is checked against one, so a production runs smoothly on the reference 4 GB Chromebook (CLAUDE.md, rule 6). The code is `packages/backstage/src/budget.ts` (the figures and the scene check) and `optimize.ts` (the reduction, `@storystage/backstage/optimize`).

### The figures

**Provisional** (owner, 7 Nov 2026): spike 1.2's working assumption, used until the spike has been measured on the reference devices (#6). They live in `budget.ts` and nowhere else, and `BUDGETS_ARE_PROVISIONAL` is true until then.

| Per model, by section | Triangles | Largest texture |
|---|---|---|
| Cast | 20,000 | 1,024 px |
| Props | 8,000 | 1,024 px |
| Set | 20,000 | 1,024 px |
| Backdrops | 4,000 | 2,048 px |

**Per scene:** 100,000 triangles, and about 64 MB of pictures. The picture memory is an estimate: each model's largest texture, uncompressed at 4 bytes a pixel, plus a third for its smaller copies (mipmaps). Every object on the stage counts, so two cats cost twice one cat.

### Rules

1. **Every glTF model is reduced to its section's budget** when it enters Backstage: by `tools/backstage-sources` for the shipped catalogue, and in a Web Worker for imports (section 5). It's the same code in both. The manifest's `budget` records the result (section 1).
2. **The reduction, in order:**
    - make materials in glTF's older specular-glossiness workflow ordinary base-colour ones, which every renderer reads, our thumbnails and sketches included: the diffuse picture and colour become the base colour, and roughness is one less glossiness (MV Spartan's scan, 11 Nov 2026);
    - make each point's joint weights add up to 1, keeping its eight strongest joints (`settleWeights`). Alice's exporter doesn't always do it, and Babylon.js would light the point as if it were somewhere else;
    - drop what nothing uses;
    - replace a texture of one solid colour with a plain colour on its material;
    - join duplicate corners;
    - only if the model is over its triangle budget, and has pieces that share a material, with nothing hanging on its nodes (no skin, clip, morph target or node kept for a joint), join those pieces into one mesh first (the owner's choice, 4 Dec 2026). A scan often comes cut into tiles of one surface; simplified piece by piece, each tile's border moves on its own and cracks open between them, which shows as white specks (the bat star, 3 Dec 2026). Joined, the simplifier keeps the border closed. Only pieces of one surface are joined: at least 90% of the corners on the pieces' open borders must lie on another piece's border (`ONE_SURFACE`). Tiles of a scan share 98 to 100% of them; parts made to fit together don't (Robonaut 2 82%, the spacewalk suit 56%), and joined, their thin parts wear away, since the simplifier then weighs its error against the whole model;
    - only if the model is over its triangle budget, simplify its meshes with meshoptimizer. Simplifying starts gently (the surface moves at most 0.5% of the model's size) and allows more (up to 10%) only as far as the budget needs. It keeps a subset of the original corners, so a character's joints and weights carry over unchanged.
    - only if the gentle steps stall above the budget, as scans do whose pictures are cut into many small pieces (museum scans, 11 Nov 2026), a last step: meshoptimizer's attribute-aware simplifier in its Permissive mode, which may collapse edges across a picture's seams while weighing the texture coordinates, so the picture still lands where it should. Each primitive takes its share of the budget, and it too keeps a subset of the original corners. The build's renders show the result, so a model it spoils (a thin, strutted one such as the Wright Flyer) can be left out or kept over budget for review.
3. **Textures are shrunk to the budget and made WebP** (owner, 7 Nov 2026), and the file then requires `EXT_texture_webp`. Babylon.js and every target browser read it.
4. **The encoder is passed in.** The build tools use sharp, as a devDependency only, because sharp bundles libvips under the LGPL (CLAUDE.md, rule 8). A pnpm override keeps sharp out of the app's dependencies (`pnpm-workspace.yaml`). The import worker will use the browser's own canvas (WP3i). Without an encoder, textures are left as they are and the model is reported as not fitting.
5. **VRM files are measured, not reduced,** because their skeleton, expressions and settings are kept as they are (section 1), **but their pictures are packed** (`packVrmTextures`): each is fitted to the section's texture budget, since 100Avatars' round 3 comes at 2,048 px (owner, 19 Nov 2026), and made WebP where that is smaller, at quality 85 with libwebp's `exact`, so the colour under clear pixels that a cut-out's edge filters is kept (owner, 23 Nov 2026, for the Backstage's size; S3's check that the stage draws them alike). A WebP picture is marked as `EXT_texture_webp` asks, required, with no PNG beside it. The VRM's own thumbnail stays in its format, for VRM tools that show it. A VRM whose pictures were packed is changed, so a licence that asks for it (CC BY, the VRM Public License) says so in its credit. The build report flags any still over budget, such as Seed-san's triangles.
6. **A scene over budget gets a plain-words warning** for the learner (`checkScene`): "This scene may be slow on a school Chromebook: it has a lot of detail. Try fewer models, or simpler ones." Nothing is refused.

## 4a. The Prompter's catalogue

The Backstage catalogue the Prompter gives Claude (workplan 13.3; spec 04, sections 2.1 and 2.7). The code is `packages/backstage/src/catalogue.ts`. Since the owner's choice of 21 Nov 2026 the Prompter doesn't send the whole catalogue: its system prompt holds the **index**, each shipped model's id, name and joint set on one short line, and each request carries the **full lines** of the models that matter to it, with Claude able to ask for more (`find_models`). The full line of a model:

```text
Joint sets
  J1: hips, spine, chest, head, leftUpperArm, ...

Cast
  Biped
    makehuman/Biped/p01: Alfie, a boy of 6 with short brown hair, in a blue shirt and jeans [everyday, children] 1 m, joints J2
Props
  Prop
    kaykit/Prop/mug: Mug [fantasy, food] 0.55 m, no joints
```

The same models in the index (`renderIndex`):

```text
Cast
  Biped
    makehuman/Biped/p01: Alfie (J2)
Props
  Prop
    kaykit/Prop/mug: Mug
```

### Rules

1. **Shipped models only.** Imported models are a class's, named and described by learners and teachers, so they go in the user turn as data (spec 04, section 2.1), never among the instructions.
2. **Each line gives what Claude needs to choose and use a model:** its id exactly as `add_model` takes it, its name and description, its themes, its height at scale 1, and its joints. Licences, credits, files and budgets are left out.
3. **Joint sets are numbered once** and each model names its set, because models of one class differ (a KayKit character has 18 joints, a MakeHuman person 52). Claude uses only the joints in a model's set; a model with none can move and turn, but not gesture. An animal without joints can still walk, run, enter and exit, gliding, as it has blocks for them (Story API 0.19.0, 25 Dec 2026); anything else can't. The index names a model's set, and gives nothing after the name of a model with none, which its header explains (24 Dec 2026: "(no joints)" on most lines took about 1,750 tokens). It leaves the joints out (on 21 Nov 2026, 55 sets were more than half the catalogue): they go with the model's full line (`jointsFor(catalogue, items)`, each set once).
4. **The same manifest always gives the same text,** whatever order it lists its items in, sorted in code-point order rather than the machine's locale. The native layer pins the system prompt's hash for a release (spec 04, section 1.8), so the index a release ships is fixed with it.
5. **The index fits 12,000 tokens** (`CATALOGUE_INDEX_TOKEN_BUDGET`), counted at three characters a token (spec 04, section 2.1). The build (`tools/backstage-sources`) stops before writing anything if it doesn't, and puts the index's size and the full lines' in the build report. The full lines have no budget of their own, since a request carries only some (spec 04, section 2.7). On 21 Nov 2026 the 398 shipped models' index took about 6,400 tokens and their full lines about 23,800, near the whole catalogue's earlier budget of 24,000 (12,000 until the owner's choice of 19 Nov 2026).
6. **The build writes two files.** `prompter-catalogue.json` (`catalogueJson`) is what the Prompter reads: `{ header, joints, items }`, the index's header, each set's joints by J name, and each model as `{ id, section, class, name, joints, line, short, words }`, its set (`J2`, or `none`), its full line, its index line and its words (name, description, themes and class, lower-cased, each once, without the commonest) for searching. `prompter-catalogue.txt` (`catalogueText`) is every full line under the joint sets, for people to read alongside the sketches.
7. **Searching** (`searchCatalogue(items, words, { section, limit })`) chooses the full lines a request carries, and answers `find_models`. Each of the words scores 3 when it is in a model's name and 1 when it is only in its description, themes or class, with plain plurals folded (`rocks` finds a rock) and the commonest words ignored; a model no word matches is left out. Ties go by section (cast, props, set, backdrops), then id, so the same words always give the same models. The words only choose lines: none of them is returned. It searches shipped models only; a class's imports go whole in the user turn as data (rule 1).

## 4b. Loading

How the app gets its models (workplan 3.9). The code is `packages/backstage/src/loader.ts`, and, for the bundle, `tools/backstage-sources/src/bundle.ts`.

### Rules

1. **The shipped Backstage is bundled** (decision 0062): the apps carry `backstage.json`, the models, thumbnails, sketches and `prompter-catalogue.txt`, about 85 MB on 8 Nov 2026. The Tauri apps bundle the folder as resources (S8); the browser version serves it from its own origin (S1). Models are never downloaded, so Backstage works offline from the first launch.
2. **A release ships one pinned catalogue.** `backstage.lock.json` names the assets commit and the SHA-256 of its `backstage.json` and `prompter-catalogue.txt`, and, from the first build that writes it, of `prompter-catalogue.json` (`catalogueJsonSha256`), which `pnpm backstage:fetch` then fetches too. `pnpm backstage:fetch` fetches exactly those files into `.backstage/` and checks them (`checkBundle`): both hashes, a valid manifest of this code's version, every file it names, each under a name the apps' `backstage` protocol serves (`servedPath`: letters, digits, `.`, `_` and `-` between `/`; spec 05, section 7), and a Prompter catalogue that is exactly what `catalogueText`, and `catalogueJson` when the lock pins it, make of it. A download slower than 1,000 bytes a second for a minute is stopped and tried again, three tries in all. The release workflows run it before bundling. Updating Backstage means rebuilding the assets, then updating the lock in a pull request.
3. **Opening:** `openBackstage(folder)` reads `backstage.json` once a session and checks it. If it's missing, damaged or of another manifest version, it fails with a plain-words `BackstageError` ("Backstage couldn't be opened: its list of models is missing. Try installing StoryStage again.") and tries again next time.
4. **What it answers:** `find(id)` gives the stage a model's address, joints and VRM version, matching the stage's `ModelSource`, so a 0.x avatar can be turned (section 1, rule 3); `thumbnail(id)`, `items` and `item(id)` serve Backstage's browse views; `sketch(id, facing, pose?)` the Storyboard (WP10.9): the model's own sketch from that facing, in that pose, or standing in that facing if it wasn't drawn in the pose, or null if it has none from that facing; `credits()` the About screen (section 3a); `catalogue()` the Prompter (section 4a). Addresses are the folder plus the manifest's path, each segment escaped.
5. **A film's packed models and the class's imports join the shipped ones** with `combineBackstages(shipped, film, classes)`, the one model source an App passes to every stage. The shipped Backstage answers first, so an import can't stand in for a shipped model's id. The film's copy of an imported model comes before the class's: an id is never reused, so they're the same model, and the film's is in memory already. Imports are credited, but never put in the Prompter's catalogue.
    - **A film's models** (`filmBackstage(manifest.models, files.models)`, decision 0049) give `blob:` URLs made on first use from the open production's files, so a film from another device shows its imported models even where this device's class Backstage lacks them.
    - **The class Backstage** (`openClassBackstage(ClassFolders.backstage())`, decision 0066) lists its records at once, but reads a model's files only when `prepare(ids)` asks for them: the stage's mount prepares the class models a film uses and doesn't carry before it loads them. Until then, they're not found, and show as stand-ins.
    - Both have `dispose()`, which revokes every URL they made, when the film closes or the class Backstage changes.
6. **Models load lazily:** the stage fetches a model only when a scene places it, and shares one copy across the scene (`packages/stage`, WP5.3). The scene budget (section 4) warns when a scene holds too much.

## 5. The import pipeline

Workplan 3.11, decision 0066. A teacher, or a learner when `backstage.import` is `learners` (spec 05, section 3.3), brings a model into the class Backstage. Everything runs on the device, in the import worker (`00-architecture.md`, section 3; `importInWorker`, a fresh worker for each import): with no network, stopped after 60 seconds (`IMPORT_TIME_LIMIT_MS`) with a refusal in plain words, and never trusting the file (`15-security.md`, sections 3 and 3.4). The code is the new package `@storystage/backstage-import`, which uses `@storystage/backstage` (reduction, budgets, joints, the manifest) and `@storystage/sketches` (sketches, thumbnails).

### What can be imported

- **One `.glb` or `.vrm` file.**
- **A `.gltf` file with its `.bin` and pictures,** picked together. Each `uri` must be embedded data or one of the picked files, by plain name (F9): no paths, no addresses.
- **An `.obj` file with its `.mtl` and pictures,** read by our own reader (decision 0066): geometry, normals, texture coordinates, basic materials (colour, picture, see-through) and their pictures. Groups and objects become nodes, and polygons become triangles, as a fan from the first corner. Anything else in the file is left out, and the report says so (`readObj`'s `leftOut`). A picture is found among the picked files by the last part of the name the `.mtl` gives, since exporters often write a path there (`texturesskin.png`); so still nothing but a picked file is read. The reader stops as soon as the file passes the triangle or node ceiling.
- **Not FBX.** The teacher guide shows how to convert it with Blender. Anything else is refused in plain words.

### Steps

1. **Read and check, before anything heavy** (`15-security.md`, section 3.4):
    - the file sizes (`FILE_LIMIT`);
    - each picture's width and height from its header, before it's decoded: 8,192 pixels on a side and 40 million pixels at most;
    - any **required** glTF extension the stage doesn't use refuses the file. `IMPORT_EXTENSIONS` are the ones accepted: `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_materials_emissive_strength`, `KHR_materials_unlit`, `KHR_mesh_quantization` and `KHR_texture_transform`. Extensions that are only used, not required, are dropped on reading. Draco compression is refused in its own plain words, which say how to export again from Blender without it;
    - every accessor inside its buffer view, and every view inside its buffer, so a count the file claims falsely can't read past its own data (F8);
    - ceilings that keep the worker safe before it reduces anything: 2,000,000 triangles, 256 joints, 10,000 nodes and 64 pictures. Over any of them, the file is refused, with which limit in plain words.
2. **A VRM avatar** has its bones named from its own VRM table, as the sketch reader does. A 0.x avatar is turned to face +Z in the file itself. So what's saved is an ordinary glTF facing +Z, and the item has no `vrm` field.
3. **Reduce it to its section's budget** (section 4) with `reduceModel`, the same code the shipped build uses. Pictures are shrunk with the browser's own canvas (`OffscreenCanvas`): as WebP where the browser can encode it, and otherwise as PNG, which Safari makes. The texture encoder therefore says which it made.
4. **Map its skeleton** for a class that has one (`mapSkeleton`). If the required joints aren't all there, it's **prop only**. The report says what that means for its class: a person "can move and turn, but not walk or gesture"; an animal "glides when it walks, and can't be posed".
5. **Draw its sketches and thumbnail** (sections 7 and 7a), with the browser's picture decoder.
6. **Make its record:**
    - its id is `class/<Class>/<name>`, made from its name (lower case, hyphens, at most 40 characters; `model` if nothing is left) and unique in the class Backstage, with `-2`, `-3` and so on (`classModelId`). The caller passes the ids the class Backstage has had, live and in the bin;
    - the section, class, name and an optional description, as the person chose;
    - the licence, credit and source from section 6;
    - `origin: "imported"`, its measured `budget` and its height.
7. **The report, in plain words, before anything is saved.** For example: "Reduced from 180,000 to 12,000 triangles; textures from 4K to 1K; skeleton mapped (20 of 22 joints); credit: 'Robot by A. Maker, CC BY 4.0, changed for StoryStage'". The person saves or cancels.

A model that still doesn't fit its budget after the gentlest simplifying that reaches it, or whose pictures can't be shrunk, is refused in plain words: it would slow every scene it's in (`CLAUDE.md` rule 6).

**The files** sit at paths relative to the item, as a packed model's do (`03-production-format.md`, section 1.3): `model.glb`, `thumbnail.webp` (or `.png`) and `sketches/<facing>[-<pose>].svg`.

`importModel` returns the record, its files (model, thumbnail and sketches) and the report, or a refusal. The licence step is checked first, before anything is read, so the person can fix it straight away. It's pure: the caller saves into the class Backstage.

### The class Backstage (decision 0066)

- **On each device,** beside the pupil folders. Its storage is the host's (S8, `@storystage/host`).
- Each item records **who it belongs to:** the class (a teacher's import, or a promoted one) or one pupil (a learner's own import). A pupil sees the class's items and their own. On a device with no class list (`ClassFolders.openDevice`), the person imports as the class: they are their own teacher (spec 05, section 6.2).
- **Promote:** the teacher moves a pupil's item to the class.
- **Remove:** to the bin, like a production (decision 0065).
- **Opening the Backstage** is the loader's `backstageFrom`, with the shipped Backstage first (`combineBackstages`, section 4b). A class item can't stand in for a shipped id, and an id is never reused.
- **A production carries every imported model it uses** (decision 0049, `03-production-format.md` section 1.3). Opening a production on a device whose class Backstage lacks the model still shows it, from the production.

### The model pack

The teacher saves the class's models to one file, and opens it on another device, through the system's file picker (decision 0066).
- **It's a zip,** read and written by the archive reader and writer (`03-production-format.md`, section 1), with the same layout as a production's packed models: `backstage.json` (a manifest of the items) and each item's files under `models/<folder>/`.
- **The file** is `<class name> models.storystage-models` (`MODEL_PACK_EXTENSION`). Writing one is light enough for the page (`@storystage/backstage-import/pack`); opening one runs in the import worker (`openModelPackInWorker`), where the time limit is per model: each model the worker begins gives it a fresh 60 seconds, so a big pack finishes, but no one model can hang.
- **It holds the class's own models,** not pupils' own imports (`modelPackFromClass`). `backstage.json` says `format: "storystage-models"` and its `formatVersion` (1.0.0), and lists each model's `folder` and record. A pack from a newer major version is refused in plain words.
- **Opening a pack checks every model as an import** (`openModelPack`, through `buildModel`): the steps in section 5, except that a model already within budget isn't reduced again. Its sketches and thumbnail are drawn again from the model, never taken from the pack: a pack is a file anyone could have made, and the studio shows sketches. Each record keeps its id, name, section, class, licence, credit and source.
- **A model is left out, with the reason in plain words,** if it fails a check, if its record isn't a class's imported model, or if the class Backstage already has its id (ids are never reused, and it's most likely the same model).

### Models from an Alice Player export (decision 0095)

An `.a3w` holds the world's own models. S6's reader (spec 19) opens the file, refuses one with Sims 2 models, and passes each model's manifest and files to `importAliceModels` (`@storystage/backstage-import/alice-models`), in the import's worker.
- **They belong to the film,** as packed models do (decision 0049). They're never added to the class Backstage, and a model pack leaves a gallery model out.
- **Each is checked as an import** (`buildModel`, the steps above), turned to face +Z, at Alice's size, with its joints mapped. The time limit is per model, as for a model pack. Only the variants the world uses come in.
- **What's solid is drawn solid** (25 Dec 2026). Alice marks a surface see-through whenever its picture has a transparency channel, so a solid ship showed its insides through its hull. The part of the picture each surface uses settles it, by the same rule as the shipped models (`@storystage/backstage/see-through`): solid, cut out (leaves, nets), or see-through (smoke, thin strands).
- **Both sides show where Alice shows both.** For such a surface, Alice writes a second mesh that faces the other way (`<name>_flipped`), so nothing is marked two-sided here. A learner's own model shows one side in Alice, and so in StoryStage.
- **A gallery model** has a key in the licence audit's list and a maker Alice names, or a blank one (`isAliceGallery`). Its licence is `alice-gallery`: Alice's licence, clause 5, allows personal, non-commercial and academic use only. Its films can still be shared, by the owner's decision (24 Dec 2026; 0096) until Carnegie Mellon's letter says otherwise. Its credit is "<Name> by <maker>, <year>, from Alice 3, Carnegie Mellon University, changed for StoryStage", without a maker or year the file doesn't give. The film's credits link Alice 3's licence beside it, and `alice` says which model it is.
- **Any other model is somebody's own.** Alice records its maker but no licence, so it starts as "not sure". The studio asks for its licence, by section 6's rules, and `withModelLicence` changes it in the film's list of models. "Not sure" keeps the film in school. The maker's name is shown with that question and never put in the credit by itself, as it's often a pupil's.
- **Left out, with the reason, for a labelled stand-in:** a model that fails a check, and any whose maker is Electronic Arts (a second check after S6's). Alice's cola bottle is left out too, though not a learner's own of that name, and Backstage's bottle of water takes its place (`ALICE_REPLACED`).
- **If Carnegie Mellon says no:** making `ALICE_GALLERY_CLEARED` (`@storystage/backstage/alice-gallery`) `false` turns the gallery models of worlds opened after that into stand-ins. Films already saved are the owner's choice then: `ALICE_GALLERY_IN_FILMS` keeps their models, or shows outlines. Nothing is deleted from a film. Learners' own models aren't affected.
- **Alice's models are never used as test files.** A shipped one has the licence `permission` (section 3). A shipped item can't have the licence `alice-gallery`, and the tests use made-up models (`@storystage/backstage-import/testing`).

## 6. Licence capture

Workplan 3.12. Licences and credits are part of what learners learn, as they are in industry. An imported sound asks the same, by these rules (spec 03, section 1.7; the owner's choice of 28 Nov 2026).

1. **On import, the person picks the licence** from a short list:
    - CC0;
    - CC BY, with its version: 4.0 by default, or 3.0;
    - CC BY-SA;
    - CC BY-NC;
    - I made it;
    - not sure.

   These are the manifest's `LICENCES`, but for `permission`, `public-domain` and `VRM-PL-1.0`, which only shipped items have, and `alice-gallery`, which only a model from an Alice Player export has (section 5).
2. **They give where it came from:** the model's own page (`source.url`), required except for "I made it" and "not sure". A learner who isn't sure often has no page to give, and shouldn't be pushed to make one up (the owner's choice of 28 Nov 2026, so models and imported sounds have one rule: spec 03, section 1.7). A page given for either is kept if it's a web page. For any CC BY licence, they also give **who made it**, for the credit.
3. **The credit line is made from these.**
    - CC0: "<Name> by <maker> (CC0)", or "<Name> (CC0)" with no maker.
    - CC BY, BY-SA and BY-NC: "<Name> by <maker>, CC BY 4.0", for example. The import changes the model, so `creditFor` adds ", changed for StoryStage" (section 3a, rule 4).
    - I made it: "<Name>, made by our class". A learner's name is never put in a credit by default (WP11.4 lets learners choose their names).
    - Not sure: "<Name>, source not checked".
4. **"Not sure" and CC BY-NC stay in the class and are flagged.** Films that use them can be shown in school, but not shared outside it, and they can't go into the pathway exports (WP20). `mayDistribute` gives the reason in plain words.
5. **CC BY credits go into the film's credits automatically** (`creditsBySection`, section 3a; WP11.4).
6. **No in-app browsing of open galleries.** Backstage search (decision 0058) is Poly Pizza's CC0 models only, for teachers. It screens out models about guns, and every result still goes through the import report.

## 7. Sketches

The Storyboard's frames use sketches only (decision 0014). Every sketch is generated from a Backstage model, or hand-made for backdrops and storyboard marks (workplan 10.5; decision of 18 Oct 2026, "Storyboard sketches"). The code is `packages/sketches` (the renderer, used offline and in the app) and `tools/make-sketches` (the offline run over a Backstage folder).

### Rules

1. **What each item gets.**
    - Every model gets four **facings**: front, three-quarter, side and back.
    - A **Cast** member whose skeleton maps onto the joint map (section 2a) also gets each standard **pose** in each facing: walk, point and sit. That makes 16 sketches. Its plain facings are drawn standing, with arms down, whatever pose the model rests in.
    - Cast that can't be posed, and all Props and Set items, get the four facings of the model as it is.
    - **Backdrops** get one hand-made sketch (section 7, rule 6).
2. **Facing on the page.** A model faces +Z. Front shows its face, and back its back. Side and three-quarter show it **facing the sketch's left**. A placed sketch's `flipped` (`PlacedSketch` in `@storystage/production`) turns it to face right. Setting the stage (10.10) reads facing and flip together.
3. **Style.** Black lines on a white shape, as a storyboard artist draws:
    - outer and silhouette lines 3 units wide; inner folds 1.5 units wide;
    - an inner fold is drawn where faces meet at more than 45°;
    - hidden lines are never drawn;
    - the white shape covers the model's whole outline, holes left open, so a sketch in front hides one behind on a frame;
    - see-through cards (hair, eyebrows, eyelashes) are drawn as one shape with one line around it, not edge by edge;
    - inner lines shorter than 4 units are left out, because on dense models they read as dirt.

    The longer side is 320 units, with a margin of 4 units.
4. **Each sketch carries its model's Backstage id** (`data-backstage-id` in the SVG), its facing and pose (`data-facing`, `data-pose`), and a title for screen readers in plain words ("Robot, side, walking"). Files sit at `sketches/<id>/<facing>[-<pose>].svg` in the Backstage folder. A backdrop's sketch is at `sketches/<id>/backdrop.svg`. Each item's `sketches` list in `backstage.json` records them.
5. **Poses** are set as directions for each limb segment in model space, not as joint turns, so one pose works on any rig, whether it rests in a T-pose or an A-pose. The skin follows on the CPU. Only the arms and legs move. The pose names are `POSES` in `@storystage/sketches`, and `pose: null` on a placed sketch means standing.
6. **Hand-made sketches** in the same style:
    - storyboard marks: speech bubble, thought bubble, movement arrow, camera move, text;
    - backdrop sketches: open ground, hills, trees, buildings, sea, room, night sky, day sky.

    A backdrop's sketch is chosen from words in its name and themes ("Forest floor" gives trees), unless `touch-up.json` names another.
7. **The touch-up list.** Each run writes `sketches/touch-up.md`. It flags sketches a person should look at:
    - **empty:** nothing shows;
    - **thin:** under 12 units across, such as a sign seen edge-on;
    - **busy:** lines more than 14 times the length of the sketch's outline box.

    It also lists Cast drawn without poses. A hand-drawn SVG in the same style can replace any sketch through `sketches/touch-up.json` (`overrides`: sketch file → replacement file). Later runs keep it. Two more lists there (the owner's choice of 17 Nov 2026): `simplified`, sketches drawn as the shape's outer edge, holes included, with loops under 0.4% of the sketch's area left out, and only the inner lines at least 20 units long with the surface stepping back across them by at least 7% of the model's size, for a scan whose surface tangles into small lines whatever the crease angle (a wrecked ship, a skeleton); and `kept`, sketches a person looked at and found fine, which the list then shows apart instead of flagging. A name in either that matches no sketch stops the run.
8. **The renderer runs on the CPU, in plain TypeScript, with no GPU or browser API** (owner's decision, 25 Oct 2026, replacing "Babylon offscreen" in workplan 10.5). It projects the model, fills a depth buffer at twice the sketch's resolution, and draws open edges, silhouettes and folds where the depth buffer shows them, as vector lines. The same code runs in Node for `tools/make-sketches` and in a Web Worker for imports (section 5, 3.11). It gives the same SVG for the same model on every machine, so sketches can be tested and committed.
9. **Speed.** About 0.2 s per sketch on the owner's 4 GB development PC, for small models; models are reduced to the device budget first (section 4). A posable character's 16 sketches must take under 10 s on the reference Chromebook. That is checked in the device run with the first imported character (WP3i).

### How the tool is run

```
node tools/make-sketches/src/cli.ts <backstage folder> [--dry-run] [--all]
```

It reads `backstage.json`, which must validate, and every model it names. It writes the sketches, each item's `sketches` list and the touch-up list. It is re-run whenever WP3b adds models. It draws only what changed since its last run on that computer (25 Dec 2026), by the model's bytes, its name and themes, the code that draws, and the drawings on disk; `--all` draws everything, and so does GitHub's build, which remembers nothing.

## 7a. Colour thumbnails

Each model's colour picture for Backstage's browse views (`files.thumbnail`, section 1). The code is `renderThumbnail` in `packages/sketches/src/thumbnail.ts`. Like the sketches, it is drawn on the CPU in TypeScript (owner, 25 Oct 2026), so the same code runs in the build and, for imports, in a Web Worker (section 5).

### Rules

1. **Each section's own view** (WP3.10; the owner's choice of 17 Nov 2026, `THUMBNAIL_VIEWS`): **Cast** from the front, level, so a face shows; **Props** from three-quarters and 25 degrees above, and **Set** from three-quarters and 30 degrees above, so shape and depth show (front on, a bicycle is a line and a sofa a block); **Backdrops** are their own pictures (rule 6). A model that can be posed stands in the sketches' standing pose, arms down; anything else as modelled. Orthographic, fitted to a 320-pixel square (a sketch's default size) with a small margin, on a clear background. Shipped models and class imports alike (section 5).
2. **Its own colours,** softly lit from the front, above and to the left, never darker than half its colour, so it reads on light and dark themes alike. The material's base colour, picture and vertex colours are used; unlit materials (`KHR_materials_unlit`, many VRM avatars) are drawn as they are. A surface's own light (glTF's emissive colour and picture) is added to that, as the stage adds it, so the Sun and a flame look lit. Masked parts are cut out, and see-through parts are drawn last, back to front. A face shows only from the side it's wound for, unless its material is drawn from both, as on the stage: until 24 Dec 2026 thumbnails drew both sides, and hid hats and skirts that were inside out.
3. **Smooth edges:** each pixel is the average of nine samples.
4. **The caller decodes pictures:** sharp in the build tools, as a devDependency only (section 4, rule 4), and the browser's own decoder in the app. A picture that can't be decoded is left out, and its material's plain colour stands in.
5. **The same model always gives the same picture.**
6. **The build writes it** as `thumbnails/<id>.webp` (`tools/backstage-sources`), about 5 to 7 KB each, and points `files.thumbnail` at it. Items not yet rebuilt keep their front sketch until they are.

## 8. Tests

How each rule in this spec is tested, and at which level (`09-testing.md`).

| Rule | Test | Level |
|---|---|---|
| 2a.1–2a.6: unique ids and words; parents in the same set; every VRM bone and only those flagged VRM; VRM's required set; an H-Anim joint for each humanoid joint; every joint Alice defines per class has a place; wrist and hand, ankle and foot folding; ring finger; shared face joints; extras and the model's own joints | `packages/backstage/src/joints.test.ts` | Unit (Vitest) |
| 2a.7 and mapping: normalising names; each convention maps its fixture with every required joint; the shoulder trap; numbered spines; Rigify's hips; wrist over hand; prop only with the missing joints listed; one bone per joint | `packages/backstage/src/skeleton-map.test.ts` | Unit (Vitest) |
| 3, pipelines: source lists refuse unshippable licences and unpinned sources; GitHub, .gltf packing, SHA-256 and Arweave fetching; models, a valid manifest, provenance and sketches built; other items kept; an item its list no longer names taken out with its files | `tools/backstage-sources/src/sources.test.ts` | Unit (Vitest) |
| 3, pipelines: VRM bone tables read and VRM 0.x turned to face +Z | `packages/sketches/src/vrm.test.ts` | Unit (Vitest) |
| 3, pipelines: the people list checks assets, retired outfits and colours; MPFB2's dict and the source list | `tools/makehuman-export/src/people.test.ts`, `human-info.test.ts` | Unit (Vitest) |
| 3, pipelines: the Blender script | Run in the assets repository's CI; every person's render reviewed by eye, then by the owner | CI, manual |
| 2a.8 and 4.2: weights that add up to 1, at most eight joints to a point, and right ones left alone; Alice's joints that move no skin kept and listed, only where they count, and never made up | `packages/backstage/src/skin.test.ts` | Unit (Vitest) |
| 3, pipelines: Alice's output turned to face +Z once, however often the step runs; class, section, triangles, textures and skeleton reported; prop only with the missing joints | `tools/convert-alice-models/src/finish.test.ts` | Unit (Vitest) |
| 3: the gallery list in the audit's appendix A comes from Alice's jars (the converter's `--list`) and StoryStage 1's names, with Sims 2 models and variants marked | `tools/convert-alice-models/src/gallery.test.ts` | Unit (Vitest) |
| 1 and 3.1–3.3: every item has a section, licence, credit, source and budget; shipped items carry only `SHIPPED_LICENCES`; `vrm` is "0" or "1"; a `description` is one line of at most 120 characters; the version must match | `validateManifest` (`packages/backstage/src/manifest.test.ts`) | Unit (Vitest) |
| 1: the shipped catalogue's builder writes each item's budget and VRM version | `tools/backstage-sources/src/sources.test.ts` | Unit (Vitest) |
| 3a.1–3a.4: credits grouped by section, empty ones left out; each model once, in order; licence name, deed link and page on each line; every Creative Commons licence linked; "changed for StoryStage" on changed CC BY models only, once | `packages/backstage/src/credits.test.ts` | Unit (Vitest) |
| 3a.4: the build marks a CC BY glTF model changed, and leaves a CC BY VRM file's credit as written | `tools/backstage-sources/src/sources.test.ts` | Unit (Vitest) |
| 4b.3–4b.5: a model's address, joints and VRM version; thumbnails, credits and catalogue from one manifest; escaped addresses; the manifest read once a session; plain errors when missing, damaged or out of date, retried next time; a class's imports after the shipped ones, credited but not in the catalogue | `packages/backstage/src/loader.test.ts` | Unit (Vitest) |
| 4b.2: the bundle check passes a matching folder, and refuses changed files, missing files, a stale Prompter catalogue, text or JSON, and another manifest version; the JSON is fetched and checked only when the lock pins it; the lock is valid and pins this code's version | `tools/backstage-sources/src/bundle.test.ts` | Unit (Vitest) |
| 4b.1–4b.2: `pnpm backstage:fetch` fetches the pinned commit and it passes the check | Run by hand on 8 Nov 2026 (Windows); the release workflows run it | Manual, then CI |
| 4: the figures in one place and provisional; the scene check, counting every copy, estimating picture memory, warning in plain words | `packages/backstage/src/budget.test.ts` | Unit (Vitest) |
| 4.2–4.4: reduction to the budget keeping shape; skinned characters keep joints and weights; within budget left alone; textures shrunk to WebP with the encoder given, reported as not fitting without one; unused data dropped | `packages/backstage/src/optimize.test.ts` | Unit (Vitest) |
| 4.1–4.5: the build reduces a 40,000-triangle, 2,048 px model to a prop's budget with real sharp, records before and after, and reports it; a solid-colour texture becomes a plain colour; sharp's WebP shrinks to fit without enlarging, keeping see-through parts | `tools/backstage-sources/src/reduce.test.ts`, `sharp-encoder.test.ts` | Unit (Vitest) |
| 4.4: sharp is not among the app's dependencies | `pnpm licences` (CI): sharp's libvips is LGPL, so it would fail as linked | CI |
| 4a.1–4a.7: shipped models only, by section and class with exact ids; joint sets numbered once, and only the sets used given with full lines; every section named; the same text, JSON and index whatever the order; each full line in the JSON as the text has it; the index without joints or descriptions; three characters a token; 400 models' index lines fit half its budget; searching by name first, plurals folded, common words ignored, ties by section then id, by section and to a limit | `packages/backstage/src/catalogue.test.ts` | Unit (Vitest) |
| 1.5, 4a.5, 4a.6: descriptions are one line, at most 120 characters, with no skin colour or ancestry words, in source lists and `people.json`; the build writes them, `prompter-catalogue.txt`, `prompter-catalogue.json` and their sizes | `packages/backstage/src/catalogue.test.ts`, `tools/backstage-sources/src/sources.test.ts`, `tools/makehuman-export/src/people.test.ts` | Unit (Vitest) |
| 7a.1–7a.5: square, centred, clear background; unlit colours exact in sRGB; soft light; a surface's own light added; pictures multiplied in, left out without a decoder or when they can't be decoded; masked parts cut out, see-through parts blended once; one-sided faces left out from behind, a mirrored part's turned back; characters standing and fitted; the same picture every time; the reader's materials, pictures, UVs and vertex colours | `packages/sketches/src/thumbnail.test.ts` | Unit (Vitest) |
| 7a.4, 7a.6: sharp decodes pictures and writes WebP with alpha; the build writes `thumbnails/<id>.webp` and points `files.thumbnail` at it | `tools/backstage-sources/src/sharp-encoder.test.ts`, `sources.test.ts` | Unit (Vitest) |
| 7a: thumbnails of the shipped models look right | The owner's review of the assets pull request that adds them | Manual |
| 4: models within budget run at 30 fps on the reference Chromebook | Device run of spike 1.2 (#6), which also replaces the provisional figures | Device |
| 7.2–7.3: facings and their directions; a cube with no inner lines from the front and one fold at three-quarters; hidden lines; holes in the white shape; mirrored back; same SVG every time | `packages/sketches/src/render.test.ts` | Unit (Vitest) |
| 7.3: see-through cards drawn as one shape; short inner lines left out; cards read from glTF, unless the whole model is see-through | `packages/sketches/src/render.test.ts`, `gltf.test.ts` | Unit (Vitest) |
| 7.5: every limb points where its pose says, bone lengths kept; only full humanoids posed | `packages/sketches/src/pose.test.ts` | Unit (Vitest) |
| 7.1, 7.4, 7.6, 7.7: which sketches each item gets; file names and titles; marks and backdrop sketches; empty, thin and busy flags | `packages/sketches/src/library.test.ts` | Unit (Vitest) |
| Reading glTF: placed meshes, rigged models in their rest pose, binary glTF | `packages/sketches/src/gltf.test.ts` | Unit (Vitest) |
| 7.4, 7.7 and the tool: sketches written and recorded in a manifest that still validates; touch-up list; hand-drawn replacements; simplified sketches and sketches kept, and a name matching no sketch refused; dry run | `tools/make-sketches/src/make-sketches.test.ts` | Unit (Vitest) |
| 7.9: 16 sketches in under 10 s on the reference Chromebook | Device run with the first imported character (WP3i) | Device |
| 5, what's solid drawn solid: solid, cut out or see-through by the picture used; a picture that can't be read, corners that aren't numbers, and a limit on the work | `packages/backstage/src/see-through.test.ts`, `packages/backstage-import/src/alice-models.test.ts` | Unit (Vitest) |
| 5, Alice Player exports: faced +Z at Alice's size with joints mapped; terms, maker and `alice` on a gallery model; somebody's own as not sure, its maker out of the credit, and its licence changed in the film; only the variants used; the cola bottle, Electronic Arts' art and bad models left out with a reason; both switches; a film's models checked again | `packages/backstage-import/src/alice-models.test.ts`, `film-check.test.ts`, `model-pack.test.ts` | Unit (Vitest) |
| 5: the gallery list is the licence audit's 340, with none of its 95 Sims 2 models | `tools/convert-alice-models/src/gallery-list.test.ts` | Unit (Vitest) |
| 5: Alice's real models come in | Run by hand on 24 Dec 2026, privately: a variant of each of the 340, and 19 starter worlds exported from Alice | Manual |
| 2a, hands and other people's bodies: a hand stops at a chest with its palm on it, never jumps as either moves, and goes where it did for a thing and a stand-in; arms go round two people of a height, one pair over the other, and round somebody smaller; a full hand stays; the same pose played, backwards and jumped to | `packages/stage/src/hand-stops.test.ts` | Unit (Vitest) |
| Every shipped model loads in Babylon.js with its mapped joints (WP3 done-when) | `packages/stage/src/babylon/shipped.test.ts`, over the Backstage `backstage.lock.json` pins (`BACKSTAGE_DIR`); its known faults are listed there and must match exactly | Integration, in CI's `check` |
