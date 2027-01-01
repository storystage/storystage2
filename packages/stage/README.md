# @storystage/stage

Babylon.js scene, model loading, joints, cameras and markers, picking, transforms, offscreen render.

- **Owner:** S3
- **Workplan:** WP5
- **Status:** WP5a built (5.1 to 5.5). The frame rate on the reference devices waits for #6.

## Entries

| Import | What it gives | Loads Babylon.js? |
| --- | --- | --- |
| `@storystage/stage` | The `Stage` contract, the backdrop list | No |
| `@storystage/stage/babylon` | `createBabylonStage`, for the studio and export | Yes |
| `@storystage/stage/testing` | `FakeStage` and the contract's test suite | No |

## Using it

Code against the `Stage` type. Only what makes the stage needs `@storystage/stage/babylon`, and that's best imported with `import()`, so that a page with no scene doesn't load Babylon.js.

```ts
// Rehearse: draw every frame, and seek to the clock first.
const models = modelsFromManifest(manifest, folder);
const stage = await createBabylonStage({ canvas, models, quality: 'low' });
await stage.load(setup);
stage.schedule(commands);
stage.startLive(() => stage.seek(clock.now()));

// Export: a fixed time step, on a canvas that's never on the page.
const stage = await createBabylonStage({ canvas, models, offscreen: true });
await stage.load(setup);
stage.schedule(commands);
for (let f = 0; f < frames; f++) {
  stage.seek(micros(f / fps));
  const frame = await stage.renderFrame(); // RGBA, top row first
}
```

Call `resize()` when the canvas changes size. Clicks and keys on the canvas reach `onEvent` by themselves. Without a `models` source, a scene can use only stand-ins.

**Renderer and quality (5.6).** `createBabylonStage` is async: it uses WebGPU where the device has it and WebGL2 otherwise (`renderer: 'auto'`), and `stage.renderer` says which. In Safari's engine (iPads, iPhones, Safari on a Mac, the Mac app) `auto` is WebGL2: the reference iPad lost its graphics on WebGPU at about the tenth new stage in a page (`quality.ts`). Pass `renderer: 'webgl2'` for the same pixels on every machine. `quality: 'low'` draws at two thirds of the canvas's size without smoothing edges, for the reference devices; `standard`, the default, draws full size. An export always draws full size. **An export's frames are the same every time, on any GPU:** a GPU's multisampled edges aren't exactly repeatable (one shade, at a few edge pixels, on a GeForce RTX 2060), so an offscreen stage draws at twice the width and height with no multisampling, and `renderFrame` averages each 2 by 2 block in whole numbers (the owner's choice of 10 Nov 2026). It costs about four times the drawing, for exports only. `picture` is drawn the same way, unless that would be bigger than the GPU allows. Frames come back top row first and red first on both renderers. Both are fixed when the stage is made.

**Pictures (5.7).** `stage.picture(at, width, height)` draws the scene as it is at `at`, at any size up to 4096 each way, without moving the scene from its last `seek` and without firing events. It's for the Screening room's compare with the storyboard (WP11.6). No picture ever goes to the Prompter (CLAUDE.md rule 3).

**Glow (26.2, the owner's choices of 22 and 23 Dec 2026; `glow.ts`).** An item Backstage marks `glows` has a soft, bright halo, and nothing else does. A scene with no such item has no glow layer, so it costs nothing.
- The halo reaches over about a sixth of the picture's height, as in the picture the owner chose, whatever size is drawn. `low` draws the glow's own map at a quarter of the pixels, for the same halo a little coarser.
- Everything else in the scene is drawn into the map in black, so what stands in front of a flame hides its glow. That's the cost: a scene with a glowing item draws its objects twice.
- It fades with the item, with fog, and under a fade to black.
- `picture()` and a crossfade's old scene are drawn as whole frames, so they glow as the live stage and an export do.

**3D text (`words.ts`, `outline.ts`)** is solid. Its two faces are a picture of its words, and its sides go round the edges of the ink in that picture, so any letter a device can draw has them, whatever its alphabet. They're worked out once for each change of words. A change takes a slow computer about 8 milliseconds in all for a score, and a third of a second for 1,000 letters. It shines by itself, and casts and takes no shadow.

**Shadows (26.3, the owner's choices of 22 and 23 Dec 2026; `shadows.ts`, `shadow-fit.ts`, `soft-patches.ts`).** Every object casts a shadow on the ground and on the others, except a glowing item and a stand-in's label. A set-up with `shadows: false` has none. A room's own walls and ceiling don't cast.

- A shadow only darkens. The light it falls from lights nothing, so people and things are lit as they always were, and it doesn't count towards the eight lights WebGPU can draw a surface with. Each surface reads the shadow map itself (`ShadowOnSurface`, written for WebGL2 and for WebGPU).
- The direction and the darkness are `SHADOW`. The direction is fixed in the scene, so shadows stay put when the camera moves.
- One map of 2,048 pixels covers what casts, as far as 60 m from the camera. It moves by whole pixels and has a few fixed sizes, so edges don't crawl. In a wide scene shadows are softer, and how soft follows the scene's true width, not the map's steps, so an edge doesn't visibly jump as somebody walks away. A track's rails lying on the ground count only as far as 25 m (`LOW_REACH`), or a long railway would make every shadow more than twice as soft; the parts of a track on posts count to 60 m.
- A part-faded object's shadow is as faint as the object.
- `low` has no map: it draws a soft dark patch on the ground under each object, smaller and fainter as it rises, gone at 6 m.
- **What it costs:** everything that casts is drawn a second time, into the map. It hasn't been timed on a reference device.

**Particles and weather (26.4; `particles.ts`, `joint-places.ts`, `babylon/particles.ts`).** The `effect` command gives out particles from an object or a joint, and `weather` fills the air round the camera. `particles.ts` works out every particle from its effect's seed, its number and the time, never by stepping, so any frame can be gone straight to.

- `Timeline.effects()` and `weather()` say what's on at the time sought. A stream asks where its object was as each particle began (`sourceOf`, kept until a command changes it), so it leaves a trail.
- `ParticleCloud.fit` puts the particles in order for the camera and size about to be drawn. Each way of drawing calls it: the canvas, a picture, and a crossfade's old scene.
- They're one mesh, drawn once for each particle, with a shader written for WebGL2 and for WebGPU. A particle's sixteen numbers go where Babylon.js keeps an instance's matrix. Each says how far it covers what's behind it and how far it adds light to it, so smoke and sparks are one drawing.
- Smoke is taken to be a little nearer than it is, so that its flat squares don't cut through a character with a hard edge.
- At `low` it draws every fourth particle, larger.
- The mesh is made when a command first asks for particles: a scene without any draws as it did before.

**Lights you can place (26.5; `lamps.ts`, `babylon/lamps.ts`).** An object is a light if its Backstage item has `light`. So is one with no model to show, if its set-up has `light`. It shines all round, or in a cone the way it faces, and its own file is never read.

- The first `LAMPS_MOST` in the set-up shine: WebGPU lights a surface with eight at most, and the backdrop has five. Any more give no light, and the scene plays on. Every surface has room for the eight from the start, and a light at brightness 0 stays in place, so no shader changes while a scene plays.
- `lamp` changes brightness, colour and reach over its duration, each only if it's given. The `lamp` query answers with what the program set, not what the limit on flashing let through.
- It isn't seen, so it's never in view, in a footprint, in a walker's way or casting a shadow. While editing, `EditView` draws a small lamp for it over everything else, and that's what a tap finds first.
- How strong brightness 1 is (`STRENGTH`) is the owner's choice of 23 Dec 2026.
- A light sent to point at something straight above or below it does; any other object stays as it is, as Alice's do.

**Camera looks (26.6; `film-looks.ts`, `babylon/film-looks.ts`).** `focus`, `colourLook`, `darkCorners` and `sunFlare` are commands for the camera, drawn over the finished picture.

- `film-looks.ts` is pure: a colour look is nine numbers, how much of the picture's red, green and blue goes into each, so part of the way between two looks is part of the way between their numbers. `blurAt` says how blurred something is by how far away it is. The shaders work both out the same way.
- `Timeline.film()` and `focus()` say what's on at the time sought.
- `FilmLooks.fit` puts the passes on for the camera and size about to be drawn, and every way of drawing calls it. Colours, corners and flare are one pass. Focus blur adds two, and a map of how far away everything is. With no look on, no pass runs and the picture is drawn as it was.
- The blur is worked out on 540 rows at most, so it's the same share of a thumbnail and an export. A picture more than 4 times as tall (a 4K export's) is read 16 times for each place instead of 4, or small bright things would flicker as they move. What's sharp never spreads into what's blurred, or there would be a halo round the person in focus.
- In a crossfade the new scene's pass lays the leaving scene over it, after its own colours. With no look on the new scene, a `Layer` does, as before.
- A look can take a moment to get ready, and live play keeps the last picture until it is, so a black and white film doesn't start in colour. `renderFrame` and `picture` wait for it.
- `focus` keeps all of its target sharp, a joint or a marker for about 30 cm round it, and follows it.
- How strong they are (`SPREAD`, `CORNERS`, the looks' numbers) is the owner's choice of 23 Dec 2026.

**Budget.** `stage.measure()` counts the triangles the loaded scene draws, against Backstage's scene budget (`SCENE_BUDGET`, WP3.9). The budget is provisional until the reference devices have been measured (#6).

## Character machinery (5.8)

These are the parts WP4.5–4.6's commands use ("Character actions", below).

- **Ways round things.** `buildNavigation(timeline.navigationArea())` makes a scene's walkable area with Recast and Detour, through `recast-navigation`, which loads only for a scene with someone in it who goes round things: anyone who acts but a swimmer. `path(from, to)` gives the corners of the shortest way, or null if there isn't one. It has no graphics, so both stages find the same way.
- **Clips.** The stage blends a model's own animations itself, not through Babylon.js's scene, so a film is posed the same way at the same moment. `ObjectView.show(state, where, motion)` takes the clips:
  - `name`;
  - `time`, in seconds;
  - `weight`;
  - `loop`, which is on unless it's turned off.

  Weights under 1 leave the rest to the model's resting pose, and weights over 1 are scaled down to 1.
- **Order.** The clips come first, then each joint's own turn on top of them, then where joints have moved to, then reaching, then looking.
- **Joints out of their usual place** (spec 25, section 2; `moved-joints.ts`). An Alice world can start with somebody's shoulder further out than their model has it (`SceneObjectSetup.jointPlaces`). **A joint that has moved is the same as a model made with that joint in another place:** what hangs from it goes with it, and turns work as they did.
- **Joints that move as the film plays** (spec 25, section 2.4). The `jointMove` command moves one on from where it is, in metres of the scene: only blocks in films from Alice send it. Along the `joint`'s own axes, it goes the way the film's turns have it at each moment, as an object's move does (`curved-move.ts`): a standing pose or a walk doesn't count. `straight` is by the scene's axes at the start, and then the joint keeps to that line from what it hangs from. Straightening out puts back turns, never places.
- **Joints that go by Alice's axes** (spec 25, section 2.5; `alice-joints.ts`). An object marked `jointAxes: 'alice'` has one of our models in the place of one of Alice's, whose limbs point another way. The timeline changes the axis of each joint's turn, and of a move along the `joint`, as it's scheduled, and `drawn` answers Alice's `axes`, so nothing else needs to know. Poses stay in the model's own axes.
  - **What hangs from what** is the model's own. In Alice's skeletons the spine is beside the hips, so moving or turning the hips takes only the legs (`hipsApart`).
  - **What somebody stands, sits and steps by** is the model as it was made (`Body.ownPlaces`): a foot moved 10 cm down would otherwise lift them off the ground. Where things are, reaching and looking go by the joints as they are now (`Body.places`).
  - **The rods for touching** are fixed to the joints and measured on the model as it was made, or they'd move twice.
  - **Touching and coming near** go by the object's box, which a moved joint doesn't change, as a pose doesn't.
  - **With no moved joint** nothing more is worked out, and every position is the same to the last figure.
- **Reaching** (`ik.ts`) bends a limb of three joints so that its end is at a point, with the middle joint bending towards a pole. When the point is out of reach, the limb points at it.
- **Looking** turns a joint to face a point, by no more than its limit. The limit is a fifth of a turn unless told otherwise, counted from where the clips left the joint.
- **Why not Babylon.js's own controllers?** They move a skeleton's bones, but a glTF model's bones follow their nodes, so the stage turns the nodes with its own arithmetic.
- **Costs:** measured on the owner's PC; the reference devices are still to come (#6). See "What characters cost", below.

## Humanoids (4.6)

A clip made once plays on any humanoid, as Unity's Mecanim Humanoid does.

- **Poses** (`src/humanoid/pose.ts`) are turns of the VRM 1.0 humanoid bones, each measured from a T-pose and in the axes of a model that faces +Z. A bone's own axes don't matter. `HumanoidRig` works out each model's from where its bones rest, and the hips' movement is in hips' heights, so it fits any size.
- **The shared clips** are KayKit's (Character Pack: Adventurers, by Kay Lousberg, CC0), by the owner's decision of 8 Nov 2026. There are 15 of them: standing, walking, running, sitting on a chair or the floor, lying, standing up from each, picking up, reaching out and cheering.
  - With them are the 50 the owner picked on 17 Dec 2026 from KayKit Character Animations 1.1 (also CC0): a second and third walk and a second run, sneaking, crawling, walking backwards, running sideways, jumps, dodges, push-ups and sit-ups, a second idle, appearing from the air or the ground, throwing, using and holding things, working with tools and fishing. The tool and fishing clips mime with empty hands. Each tool's is a pair: once through (`chop`), then over and over (`chopping`).
  - `scripts/make-clips.ts --character <a KayKit .glb>` makes `src/humanoid/kaykit-clips.ts` from any KayKit character in Backstage, and `--pack <folder>` makes `src/humanoid/kaykit-more-clips.ts` from the pack's `Animations/gltf/Rig_Medium`. Don't edit either file; make it again.
  - They're kept to a hundredth of a degree in about 770 kB (250 kB compressed), which loads only when a scene first has a humanoid in it (`loadHumanLibrary`).
- **A spine beside the hips:** in Alice 3's skeletons the spine doesn't hang from the pelvis; both hang from a root, sometimes with a skirt or a tail. When other humanoid bones hang from a node above the hips, `HumanoidRig` moves and turns that node in place of the hips, so the whole body goes with them, as `Body.places` works it out.
- **Walking speed:** a walk's and a run's speed is measured from their feet: about 1.9 and 3.7 hips' heights a second.
- **VRM 0.x avatars face -Z** (spec 17, section 3), so the stage turns them to face +Z when it places them. It knows one from its file. On these, and on Alice's characters, whose files are turned round already, a learner's turn of a joint goes in with half a turn about Y each side (`inOwnAxes`), so forwards is forwards on everybody.
- **Rest poses:** a pose is measured from a T-pose, but not every model rests in one. MakeHuman's people rest in an A-pose, their arms 48° below level and their legs a little apart. So the stage works out, from where a model's joints rest, the turn that sets each arm and leg bone straight as a T-pose has it (`humanoid/rest.ts`); hands, feet and fingers turn with them. The rig and the body both use it, so a model posed from a T-pose looks the same whatever it rests in. KayKit's and 100Avatars' models need none.
- **The gestures and the fall** are written in code (`humanoid/gestures.ts`): wave, nod, shrug, clap and point, and a fall onto the back that ends as KayKit's lying begins. A gesture turns only the bones it names, so it plays over whatever the legs are doing. The wave is in front of the shoulder, so it shows on a character whose head is wider than its arms are long, as KayKit's are.

## Character actions (4.5, 4.6)

The contract's `walk`, `enter`, `posture`, `reach`, `pickUp`, `putDown`, `clip`, `gesture`, `expression` and `lookAt` (`actions.ts`). Each is worked out once, from the scene as it starts, like every other command, so both stages agree and a film is the same every time.

- **Their own time.** `naturalDuration` says how long an action takes at its own pace. The Story API's blocks ask it, then send the command with that duration. Another duration stretches or squeezes the action.
- **A body.** A model whose joints include a humanoid's (`Body.of`) has a body. A stand-in has none, so it moves where an action takes it, but no limb moves.
  - Its pose is its resting clip (standing, sitting, sitting on the floor or lying), with the clips of the actions going on laid over it, kept on the ground, then its hands and head turned to what they reach for and look at (`bodyPose`).
  - A body stands at rest from the start, with KayKit's `idle`.
- **Walking.** A walk goes the shortest way round what's in the way where things are when it starts (5.8's walkable area, made again only when something that stays put has moved). Something being carried isn't in the way.
  - **Animals go round too** (`walk-way.ts`, S1's decision of 26 Dec 2026), whoever else is in the scene. They leave room for half their own width, never less than a person's 25 cm, and squeeze through as a person would where nothing that wide gets through. The width is never taken as more than the length, as wings can be held out in a model. They stop where they'd have stopped anyway. A bird up in the air and a fish go straight.
  - A thing can list its solid parts (`Shape.solid`), as boxes in its own space that turn and grow with it: a door frame's posts and top, and an open door's leaf. People then walk between them. The walkable area is worked out a little finer in a scene with one (8.3 cm, not 10), so a person fits through a 92 cm door wherever it stands, open by 65 degrees or more. Without a list, its whole box is in the way.
  - An animal with a clear way walks straight without a walkable area being made, as making one takes a while.
  - To a thing, it stops a step (0.35 m) from its box, facing it; to a marker, on it.
  - An animal stops with its nose up to 15 cm short of the thing, and goes past the picture's edge by its own length ahead or behind, whichever is more, so none of it still shows.
  - Past an edge, it ends 1.5 m out of the picture, as the camera sees it when the walk starts: `back` is 15 m further away, `front` is behind the camera. `enter` is the same, the other way.
  - Its legs go at the speed it moves: the walk and run clips are played by the distance gone, and blended by speed, so a walk that starts and ends gently doesn't slide.
  - **Several who set off together aren't in step** (S4's report, 27 Dec 2026). Each person or animal begins at a point of their own in the step (`ownStep`), by their place among those in the set-up who can walk, so it's the same in Rehearse, an export and on another device. The points are shared out over half a step, as the other half looks the same from the side. The first begins where everybody used to. Taking somebody out of the scene moves the steps of those after them. Hoppers still hop together, as each hop has to land where the way ends, and so do the wings of birds flying in code.
  - A model without a body walks at 1.2 m a second and runs at 3.
  - **Ways of going** (`way` on `walk` and `enter`, Story API 0.14.0; the owner's cards of 17 Dec 2026): a person can go `briskly` (KayKit's second walk and run), `slowly` (its third walk; a run is the usual run), `sneaking`, `crawling`, `backwards` or `sidewaysLeft`/`sidewaysRight` (KayKit's strafing run). The last four go the same walked or run. Each keeps its clip's own speed, so its natural length follows. Backwards faces half a turn from the way it goes, and sideways a quarter turn, so going to its own left it faces a quarter turn right of the way. A walk to a thing still ends facing it. Anything but a person goes as it usually does.
- **Sitting** on something rests the underside of the thighs on its seat (`sitting.ts`, plain arithmetic; issue 1520, the owner's yes for every film, 28 Dec 2026).
  - **The seat** is the top of the thing's own model, looking straight down on its middle and just in front of it (`babylon/tops.ts`). So somebody sits on a chair's seat, a table, a log or a horse's back.
  - **Four are left at the old guess,** with the middle of the hips there: 45% of the way up something tall, or on top of something up to 0.7 m. They are another person; a vehicle whose top is over 1.2 m, as that's a car's roof; anything else whose top is over 1.4 m, such as a tent, a tree or a big rock; and something hollow and low, such as a rowing boat or a bath. If the top is below the guess, it's used however tall the thing is, so nobody sits up a sailing boat's mast.
  - **The thighs** go by the model's own skin in the sitting pose, so somebody chunky sits as high as they're thick. Cloth that hangs well below the leg, such as a long skirt's, goes into the seat. A model with too few points on its thighs has the middle of its hips on the seat, as everybody used to.
  - **Somebody whose legs don't reach the front** of the seat sits up to half a metre further forward, so their shins hang in front of it: a child on a chair, or anybody on a table. If that's not enough, as in the middle of a bed, they stay where they are with their feet on it.
  - **Their feet:** on a seat lower than a chair's, the knees come up and the feet go a little forward, so they're on the ground and not in it (`Body.feetUp`; S4's report, 26 Dec 2026). On one a little too high, the shins go down as far as they can (`Body.feetDown`). Much too high, they hang.
  - A stand-in is a solid block, so its seat is its top, or 45% of the way up inside a tall one. Standing up leaves the sitter in front of the seat.
- **Lying and falling** end lying on the back; standing up from either uses KayKit's.
- **Reaching** turns the nearer hand's arm to put the hand on the nearest point of the target, or as near as it gets. `touch` goes there and back; `stay` keeps it there until the next posture, reach or `pose`.
- **Holding.** Picking up reaches the thing, then it rides its holder, as on a vehicle, in front of its chest with the hand on it. `vehicle` says who's holding it. Putting it down puts it on the ground in front.
- **Looking** turns the neck and head, half each, to face the target, by at most a fifth of a turn. Then a model's eyes, if it has eye bones (as VRMs made in VRoid do), turn the rest of the way, by at most 0.07 of a turn. It follows the target until the next `lookAt`; `null` stops looking. None of the shipped people has eye bones yet, so eyes show on imported avatars.
- **Faces** are a VRM's own (`faces.ts`): VRM 0.x's `joy`, `sorrow`, `angry`, `fun` and `blink` and VRM 1.0's presets, by their Story API names. An expression stays until the next, and the old face fades out as the new one comes in, over the block's duration. `neutral` is a plain face: the old one fades and nothing comes. `blink` shuts and opens the eyes. A model without that face shows no change (owner's decision of 8 Nov 2026), except surprised: VRM 0.x has no preset for it, so a model without its own is surprised with its open mouth, its `O` viseme (VRM 1.0's `oh`), all the way. Surprised from the open mouth is the owner's choice (19 Nov). A surprised humanoid also tips its head back about 9° as the face comes and goes, so it reads on 100Avatars' small mouths, which barely show an `O` (S3, as S4 suggested). A VRM 1.0 face can also shift a surface's picture (`textureTransformBinds`): Seed-san's forearm robot shows each face on its screen (the owner's choice, 19 Nov). A face its model calls all or nothing (`isBinary`) shows in full once over half way in, and not at all before. As a scene loads, the stage draws every face shape a little and then none, unseen, since Babylon.js gets a face shape right only from its second drawing: otherwise a face in a film's first frame showed none. Its other models only need their part-faded shaders ready, so those are asked for without drawing, and one part is drawn for all that share them (`unseen-shaders.ts`). Every part used to be drawn, which on WebGPU took eight small buffers for each, about 64 KB apiece on Windows, and the browser kept that memory for as long as the page was open (S4 found it, 29 Dec 2026). A face mesh has a slot for each shape its faces use, so its surface is built once: Babylon.js otherwise builds it anew for each number of shapes in use, and a face whose number was new showed none in its first frame.
- **Clips.** `play animation` plays the model's own clip of that name, or for a biped, a shared clip. Anything else is refused.
- **Leaving the ground:** a body is held down on the ground, so a retargeted pose doesn't float, except while it plays a clip that leaves it: the jumps and appearing from the air or the ground (`airborne`). The two appearing clips start out of sight, so they come in at once rather than fading from the pose before (`entrance`).
- **Clips that repeat** (`repeat` on `clip`, Story API 0.14.0): a looping clip goes round at its own pace for the command's time, where one without `repeat` is stretched over it once.
- **Standing** (`humanoid/stand.ts`; the owner, 27 Dec 2026: "remain still/ show very slight movement"). A person holds the first pose of KayKit's idle, which its sitting, lying and falling clips start and end at, with the arms beside the body. They breathe, a few millimetres at the shoulders, and their weight goes slowly from side to side, under a centimetre, over feet that stay put. Each person's timing is worked out from their id, so people aren't in step, and a film is the same wherever it plays. KayKit's own `idle`, which bobs the whole body 5 cm a second, and its `idleB`, which used to play after 8 s still (17 Dec), are now only for someone who asks for them by name.
- **Not yet:** visemes for speaking (waiting on S1's speak line design, WP14.3); turning the eyes as well as the head; and a walk round other characters, which aren't in the way.


### Animals (agreed with S4, 18 Nov)

An animal, or any model that isn't a humanoid, walks, runs and stands with its own clips (`gaits.ts`), as a humanoid does with the shared ones. Spec 17's standard clip names: `walk`, `run`, `idle`, a flyer's `fly` and a swimmer's `swim`; `jump` is kept for later. A flyer or swimmer walks with its own `walk` if it has one (a penguin), else with its `fly` or `swim` (a butterfly). S4's build gives a shipped model's clips those names, playing in place; until then the stage reads Styloo's `iddle` as `idle`.

- **Keeping pace:** as a model loads, the stage measures how far its toes (or ankles, or feet; or, for a leg mapped only to its knee, the ground straight below the knee, carried by it) sweep front to back over each walk and run, and works out how fast the clip carries it (a foot is down about two thirds of a walk, under half a run). Walking, the clip keeps pace with the ground covered, so the feet don't slide, and a walk's natural length comes from that speed. Without a run of its own, it runs with its walk, faster. A slower animal's natural walk is raised toward 0.25 m/s, and its run toward 0.625 m/s, up to three times its clip's own pace (the owner's choices, 19 and 20 Nov). A toy-like model's tiny legs, kept planted, crept at 3 cm/s; but at the full floor, Stripe the cat's walk played eight times its own pace and flickered in a 30 fps film, her tail flipping up and out each frame. So she walks at 9 cm/s, and the tiniest animals stay below the floor. Raised, its legs step faster; a clip always keeps its own pace with the ground, so the feet stay planted. An animal whose stride can't be measured (Gobkit's, prop only, whose one bone a leg isn't fitted to the mesh) walks at a pace for legs half its height, as the walk in code does (the owner's choice, 20 Nov), not a person's 1.2 m/s: a 35 cm corgi about 0.4 m/s. A flyer or swimmer whose `fly` or `swim` stands in for its walk, with no stride to measure, is paced the same way: Gobkit's 8 cm bee at the floor, its 1.2 m whale about 0.77 m/s. Its clip plays at its own pace. So is a bird whose walk is a waddle (the owner's choice, 4 Dec, for birds only): its feet sweep less than a quarter of its legs' length (`WADDLE`), rocking from foot to foot where it stands, so kept planted GobKit's chick crept a metre in 25 s; now it takes 4 s, both penguins and Vuena's owl about 2 s, their feet sliding a little. A four-legged animal's short stride is still a stride: Stripe walks as before.
- **Without feet** (a flyer's, a swimmer's, or a model without mapped joints): the clip plays at its own pace, and it moves at a plain walk or run.
- **Standing:** its `idle` plays under whatever else it's doing.
- **Flying and swimming on any move** (the owner's choice, 19 Nov): a flyer with its own `fly`, or a swimmer with its own `swim`, plays it at its own pace whenever a block moves it (`move`, `move to`, `move toward`), coming in and going over a fifth of a second, so a bee moved forward beats its wings. One without (a penguin) glides.
- **A humanoid with its own walk** (S4's chimpanzee, 25 Dec 2026; `ObjectView.humanClip`): where its Backstage entry says `gait: 'own'`, its file's `walk` is read as a person's clip when it loads, 30 times a second, with its speed from the foot that's down, so that it stays put on the ground (a run's from how far its feet swing, as the shared clips' are). It's used for the usual way of going only; the other ways stay the shared ones, and so does its run unless its file has a `run`. Being a pose, it leaves reaching, holding and looking to go on top, which one of the model's own clips drawn over the body wouldn't. A learner's imported model never has the field, so it walks as before.
- **Birds fly up in the air** (the owner's choice, 25 Dec 2026; `Timeline.airborne`, `flightOf`): a Flyer, or a Quadruped with wings (Alice's dragons, the owner's choice the same day), that starts a `walk` or an `enter` higher above the ground than its legs are long flies there. With a `fly` clip of its own it plays that; otherwise its wings spread (`Shape.wings`; ones that rest raised higher than a spread come down to one, `flying`, or they'd pass through each other) and beat and its legs trail, in place of any walk of its own (GobKit's birds, the penguins). Its wings open and close over `BEAT_IN` and `BEAT_OUT`, one flight running into the next, and the learner's own spread, fold or turn of a wing wins, as with worn wings. The spread is only what's shown (`Shown.joints`): the joints the learner's blocks turn from aren't changed. It goes at 1.2 m/s, or 3 m/s running, if its legs would take it slower. The height is above the ground, not above a table or a roof, so a bird on one of those flies off it. **A move flies too** (issue 1477; `Timeline.fliesBy`): `moveTo`, `move` and the others, if the bird starts that high up, or the move takes it up or down by more than its legs are long. A nudge along the ground isn't flight, nor is being carried. Bees, butterflies and worn wings beat their wings wherever they go, as before (Styloo's ladybird, with wings and no legs, beats them on these moves too); a model with no wing joints that move its mesh (Styloo's chicken) walks.
- **Worn wings beat by themselves** (the owner's choice, 23 Dec 2026; `worn-wings.ts`): a Flyer with two wings, no legs and no head, Backstage's fairy and bat wings, beats while whoever it rides on moves through the scene: walks, runs, or is moved by a block of its own.
  - The beat comes in over 0.3 s and settles over 0.5 s, and moves one after another are one beat.
  - It keeps still for a wearer who turns on the spot, jumps to a place in no time, or is carried.
  - The learner's own animation wins: spread, folded or with a wing turned, the wings stay as they are until they're straightened. A pose given in the set-up is where they beat from.
  - It's a layer of the pair's own state, so `stateHash`, a picture and an export have it too.
- **With no walk clip** (Styloo's cat and giraffe), an animal with four legs, or a bird with two (S4's chick), walks in code (`coded-gait.ts`). Its legs must hang down: a knee may be above its shoulder, as the Alien Robot's are, but legs that sprawl flat (the horned lizard's) would swing into the ground, so it slides. Walking, it puts its feet down one at a time (back left, front left, back right, front right); running, it trots, a front leg with the back leg across from it. A bird puts one foot down, then the other, its wings still. Its legs swing about its sideways axis with the ground covered, not the clock, so a foot on the ground stays put (about two thirds of a walk, under half a run), and a knee lifts each foot as it swings forward. It walks as fast as its legs are long, as animals do (a Froude number of 0.1 walking, 0.8 trotting: legs 20 cm long walk at about 0.45 m/s, and legs four times as long twice as fast). A flyer with wings, no legs and no fly clip beats them while it walks, faster for smaller wings. A stand-in's joints all rest at one place, so it has no walk in code. An animal with a run of its own and no walk (S4's elephant) walks in code and runs with its run, at its own pace unless the stage could measure it.
- **Hopping** (the owner's choice, 20 Nov): an animal whose Backstage entry says `gait: 'hop'` (manifest 2.4.0; S4's frog, whose one clip is a throat swell) hops when it walks, in code, at a pace for legs half its height. Each hop goes 1.5 of its heights and rises 0.4 walking, 3 and 0.7 running; it's in the air for 0.7 of each, its nose tipping up as it leaves and down as it lands (never so far that its tail or its feet go into the ground), and the hops ease in and out with the walk. A whole number of hops fits each walk, so it lands as the walk ends, and walking and running hops blend as it speeds up, as the walk in code's steps do. Its own clips (its `idle`) play as ever. The model needs no mapped joints: the whole model hops.
## What characters cost

`stageHarness.characterCost(count)` in the stage harness measures it, as `eventCost` does for events.
- It has `count` humanoids stand, then walk round a wall looking at the first of them (every third one waving), then crossfades into a second scene of the same.
- For each, it times the stage's own work a frame (`seek`: timeline, poses, reaching and looking, views) and the whole frame, the GPU's drawing included.
- On a reference device, open the harness and call it in the console (#6). CI runs it small, to check it works.

Measured on the owner's PC, 9 Nov 2026 (Edge, 640 × 360), in milliseconds a frame. A frame at 30 fps has 33 ms.

| Characters, walking | Stage's own work | Frame, on the GPU (GeForce RTX 2060) | Frame, software rendering (SwiftShader) |
| --- | --- | --- | --- |
| 10 MakeHuman people | 0.9 | 3.0 | 122 |
| 20 MakeHuman people | 1.5 | 5.2 | 235 |
| 20 100Avatars (`david.vrm`) | 1.7 | 3.7 | 43 |
| 20 KayKit knights | 1.1 | 4.0 | 161 |
| 40 MakeHuman people | 3.2 | 11.1 | 451 |

- **The stage's own work is small:** about 0.08 ms a character walking, the same with or without a GPU. It isn't what limits a scene.
- **Drawing is:** it grows with triangles.
  - Software rendering, a stand-in for a device with a weak GPU, takes about 15 ms for each MakeHuman person (33,000 to 47,000 triangles, before WP3c reduces them), 13 ms for each knight and 5 ms for each VRM.
  - So the scene budget (`SCENE_BUDGET`, WP3.9) and WP3c's simplifying are what keep a scene at 30 fps. How far, the reference devices will say.
- **Working out the walks** (their walkable area and ways round the wall) takes about 33 ms once for a layout, whatever the number of characters.
- **Loading** a scene of 20 takes 0.2 to 0.7 s.
- **A crossfade** adds 1 to 2 ms a frame on the GPU with 20 characters in each scene, and the old scene's own work.

## How it fits together

`timeline.ts` works the scene out, with no graphics: the scene at any time is a pure function of the set-up and the commands so far. `FakeStage` and `BabylonStage` both wrap it, so they agree exactly. `BabylonStage` copies the timeline's state onto Babylon.js objects on each `seek`, and nothing else moves them.

## What the contract doesn't spell out

- **Directions.** Right-handed, Y up, everything faces +Z, the camera included. Looking along +Z, +X is on the left of the picture (spec 02, Directions). Babylon.js's own cameras look along -Z in a right-handed scene, so the camera's node carries an extra half turn.
- **What it can't find.** A model Backstage hasn't got, or a file that won't load, shows as a stand-in labelled with the model's name, with its class's joints; a backdrop's ground, sky or lighting it doesn't know is the default. The scene loads and plays on, and `missing()` says what wasn't found, for the studio to show (spec 03 section 1.3, the owner's choice of 10 Nov 2026). `load` still rejects a set-up it can't make sense of, such as a paint with no name, with `bad_argument`.
- **Bubbles and captions.** The stage draws no bubbles: `speech(object)` says what each object is saying, and the studio draws it. A speak line is a `say` whose bubble is `caption`, with the script line's id (spec 06 section 4.7); the studio shows it as a film subtitle and plays the line's sound. Both are in the state hash.
- **Vehicles.** A rider keeps its pose relative to its vehicle. `transform` is still relative to the scene. Scale isn't carried, as in Alice.
- **Targets.** A target may be a marker or a joint as well as an object. Markers aren't in `objects()`. A command aimed at a joint goes to where it's drawn (`Timeline.targetNow`, #1488; spec 02, section 2b). The camera's shots and the questions go by where it rests in the model, carried by its object (`targetPose`), and asking a joint's size isn't done yet.
- **Sizes.** `load` gives the timeline each object's box and its joints' resting places (`Shape`). A stand-in is the same block on both stages: `STAND_IN_BOX`, or the size it carries (`StandIn.size`, for an imported Alice object), standing on its origin (`standInBox`), and `FakeStage` gives every object that block, so the two agree.
- **The scene and the camera.** The sky, light and fog are `SCENE`'s, and only it takes `atmosphere`, `light` and `fog`; only the camera takes `lens`. `SCENE` isn't in `objects()`.
- **Good view.** `moveAndOrientTo` with `goodView` puts the camera in front of its target, a little above, at two and a half times its largest size, looking at its middle.
- **How far the camera sees** (the owner's choice of 5 Dec). From 12.5 cm to Alice's 256 m, or further when the scene reaches further: past its furthest box corner with a tenth to spare (`reachFrom`), so a life-size Great Pyramid (452 m across, its good view about 1.1 km off) is drawn whole. Never past 4 km (`REACH_MOST`), so the depth buffer keeps its precision; further is out of sight. The open ground and a picture sky grow by the same amount, the ground's tiles kept their size, and Look around sees as far as the scene's camera or further. A scene within 256 m draws as it always did. In view (`inShot`, events) is cut off only past 4 km on either stage, since the camera reaches every object nearer; if an object goes further during play, the ground and sky grow when it's next looked for, not only at the next frame. Picking the ground and the edit handles still reach 256 m. Look around and the view buttons may take the camera 200 m from the point they turn round, or 2.5 times the scene's biggest object if that's further (`furthestFor`, the owner's choice of 5 Dec), so Zoom out can step back from a pyramid to see it whole.
- **Fading.** `fade` on `SCENE` darkens the whole picture, sky included, to black and back. Loading a scene clears it. Which scene comes next, and how, is the production's playback (WP8.3); the stage draws it ("Scene after scene", below).
- **No more than three flashes a second** (the owner's choice of 23 Dec 2026, #1172; `flashes.ts`). The scene's sky, light, fog and fade blocks, its placed lights, and the camera's colour looks, corners and flare can flash the picture in a loop, which can cause a seizure (WCAG 2.3.1). One sudden change is shown as it is. Past three flashes in any second the picture is held until there's room, then shows the latest change asked for. It's worked out from the commands, so live play, a rewind and an export agree. `sceneLook` still answers what the program set.
- **Smooth paths.** `moveTo`, `moveAndOrientTo` and `place` with `pathStyle: 'smooth'` follow a cubic Hermite curve, as Alice's `PathStyle.SMOOTH` does: it leaves the way the object faces and arrives the way it ends up facing (for `moveAndOrientTo`) or the way it travels. An object that already faces where it goes moves straight. The curve is an object's own; a move alongside it (in a do together) adds as usual.
- **Spread and fold wings** (`pose`, the owner's choice of 3 Dec; S4 reviewed all ten of Backstage's flyers): a flyer's wing joints turn to the pose its own clips give, where they show it, measured across the model between its wing ends (`CLIP`). Spread is its `fly` at its widest if that opens the wings (the European dragon); the wings at rest if they're open at rest and `fly` closes them (the butterfly); otherwise `fly` at the top of its beat, where the wings are furthest from rest (Vuena's owl). Folded is its `idle` at its narrowest, if that closes the wings by a third or more; never a `fly`'s, which is a moment of a beat (the butterfly folds as it rests). Where the clips don't show it (most of Backstage's flyers), the wings turn in code at the shoulder: spread swings a wing lying back along the body out to its side by up to 45° (a ladybird's wing cases), then raises each about the model's front-to-back axis until the middle of what it moves is 30° above level (`SPREAD`); a wing already held up and out like a fan (the toy dragon's) is spread as it is. Folded lowers a wing held out more than 15° below level until its end is 72° below level (Google's penguin's flippers, `FOLD`), and so a wing raised higher than a spread, by up to 135° (GobKit's seagull, bat and bee, the owner's choice of 4 Dec; the bee's wings hang down too); a wing held about level (the butterfly's) folds as it rests. Wings raised past a spread at rest, on a flyer with no `fly` (the seagull), are spread as they rest. Each turn is tried both ways on the joint and the one that does what's wanted kept, as a model's file can mirror an axis. A model with no wing joints, or wing joints that move none of its mesh (Styloo's chicken, which has no wings to beat), spreads and folds nothing. An animal's own idle still plays underneath, so the African penguin turns its head while folded as it does standing. "Straight" undoes every joint turn, as before.
- **Not yet:** the size of a joint. The stage refuses it with `bad_argument`.
- **Touching.** Alice's rule, in `hull.ts`: each object has a footprint and a height from its box in the scene. Proximity is the same test with a margin, so it measures the gap between two things, not between their centres.
- **Backdrops.** `backdrops.ts` holds Alice's 20 starting templates, with her numbers. Her fog value is cubed to give the density. Each ground is a flat colour unless Backstage has a texture for it (below).
- **Ground textures and picture skies** (spec 17 section 2, agreed with S4, 10 Nov 2026). Both are ordinary Backstage items under the backdrop's own id, found through the stage's `ModelSource`.
  - **The Room** (`backdrop.roomOpen`): left out, its walls are drawn from both sides, so a camera outside sees a wall. True, each shows only its inside, as Alice's do, so any camera outside sees in. Its floor and ceiling have one side each either way. Clicks go through its walls either way, and rain and snow stay out.
  - **A ground's texture:** a `.glb` of one square, a tile's size in metres. The stage puts its picture on the stage's own ground material, so Alice's lights colour it as they colour a flat ground. It's multiplied by `TEXTURE_SHADE`, so a picture of the ground's `groundLook` colour looks just like the flat ground. It's tiled across the 600 m ground, or the room's floor, with mipmaps and anisotropic filtering. `paint` keeps using the colours.
  - **A picture sky** (`PICTURE_SKY_TYPES`: clearDay, cloudy, sunset and night, each with a lighting of the same name): a dome, drawn unlit and without fog, kept on the camera just inside the far clip, so it's behind everything. Fog and the background still follow the atmosphere colour, which is the picture's horizon. Setting the atmosphere colour tints the picture by the new colour over its own, at most 1. Their colours are from S4's build of the pictures.
  - **What's missing:** a ground with no item is drawn in its colour, and isn't reported. A picture sky with no item, or any item that can't be read, is drawn in its colour and reported in `missing()`.
  - **Pictures as they are:** as a model's are (below).
- **A model's colours.** Every surface is a plain, matt material, as in Alice. A model's colours and pictures show as its file means them: glTF's linear colour is turned to sRGB, and pictures are read without sRGB buffers, so their pixels reach the plain material as they are. Until 10 Nov 2026 both came out darker (the owner chose the fix from before and after pictures). Its other pictures (bumps, shine and hollows) aren't drawn, so they aren't loaded: in a model made for films or games they can be most of its memory (`unseen-pictures.ts`).
- **Two-sided surfaces** (glTF's `doubleSided`). The back is drawn, and lit as facing back, as glTF has it: a leaf's underside is in shade, and a shell whose faces turn inwards is lit from outside (S4's crab, #1298). A see-through one (`BLEND`) lets light through, so its back is lit as its front is: Saturn's rings are as bright from below as from above. Until 24 Dec 2026 every back was lit as its front.
- **Facing the camera.** A camera with no rotation and a model with no rotation both face +Z, so the camera sees the model's back. To face the camera, a model needs half a turn.
- **Events.** Except `drag` and `dropped`, which are the viewer's (spec 23), each fires once, at the change: two things start or stop touching, a watched pair comes within or goes beyond its distance, a watched object comes into or leaves the picture. Nothing fires for what was already so when listening or watching starts, and rewinding fires nothing. An object faded to nothing is out of the picture.
- **Taking paint off.** `paint: null`, in a command or in `setObject`, is the model's own colours: a command blends back to them over its duration. White isn't the same: it whitens a model with plain colours (spec 17, "How a paint looks").
- **Hashes.** What only the newer commands set (paint part-way through a blend, back paint, words, the lens, the sky) is in `stateHash` only once something sets it, so older scenes hash as they did.
- **Budgets.** Spike 1.2 is waiting for its device runs, so nothing here is held to a budget yet.

## Scene after scene (8.2, 8.3)

A production plays its scenes in running order (spec 03 section 3.1). The player decides what comes next; the stage gets it ready and draws the change.

- **Lost graphics.** A busy or old device can drop its graphics, and a fault in them takes them from every page. WebGL comes back by itself as a rule. When it hasn't within 5 seconds, or a WebGPU device is lost, the stage draws no more and tells `onGraphicsLost`'s listeners: make a new stage on a new canvas, when the learner asks for it. `renderFrame` throws `GraphicsLost` rather than give a blank frame, so an export stops at once. A new WebGL can be lost as it's made, just after a loss: the stage waits for it to come back, and then makes its engine again (`withWebgl`). Babylon.js 9.31.1's own recovery on WebGPU is turned off (`lost.ts` says why).
- **Closing.** `dispose` lets everything go at once, unless a `load` or `preload` is still under way. That can't be stopped, and Babylon.js fails, uncaught, if it goes on making things with no engine, so the engine goes once the load has settled, or after 15 s. A load asked for after `dispose` does nothing.
- **Preloading.** `stage.preload(setup)` gets a scene that will probably come next ready while this one plays: it makes its Babylon.js scene and fetches and reads its models. Nothing changes on screen, and it never rejects. The next `load` takes that scene and whatever it has loaded, whether or not it's the scene preloaded, so models the two share load at once. A second `preload` replaces the first.
- **Crossfading.** `stage.load(setup, { crossfade })` keeps the old scene and draws it over the new one, fading out over `crossfade` microseconds of the new scene's time. Each frame the old scene is drawn into a picture of its own, laid over the new one.
  - It moves on as far as the new scene has come, from where it was when the new one began. A stage drawing live at "low" quality holds it still, which costs one scene's drawing rather than two (spec 03 section 3.1, rule 7). An export always shows it moving.
  - It fires no events and answers nothing. Its objects aren't in `objects()`.
  - It goes once the crossfade is over, at the next `seek` past it, or at a `reset` or another `load`. Rewinding doesn't bring it back.
  - A `picture` (5.7) is of the new scene alone.
- **Fade to black** is the `fade` command, at the end of one scene and the start of the next.
- **Loads that overlap** (the scene view's set-up and Rehearse's, say): the newest call wins, whichever finishes building first. An older one drops only the scene it was building and settles without taking over, and no load waits for ever on a scene a newer one dropped before it was ready (found by S2). `FakeStage` does the same.
- **Cost:** on the owner's PC, a crossfade adds 1 to 2 ms a frame with 20 characters in each scene ("What characters cost", below). On the reference Chromebook, a crossfade between two scenes of 16 people takes 24 ms a frame, and of 8 people 10 ms ([23 Dec 2026](../../docs/test/results/effects-2026-12-23.md)).

## The scene view (07-ux 7.2)

`EditableStage` (`contract.ts`, agreed with S5) is the stage the Production stage's scene view edits: `Stage`, plus choosing, moving and looking round a scene's set-up. The runtime, export and the self-test use `Stage` alone.

- **Editing** (`editing(true)`) puts the scene back to its set-up. It draws the chosen object's outline and handles (move along the ground, with Shift up and down; turn about the vertical; resize evenly), and the markers. These are drawn on the live canvas only, never in `renderFrame` or `picture`.
- **Picking** is by ray (`editing.ts`, pure, so both stages agree): `pick(x, y)` gives the object or marker there and where the point meets the ground, for a drop from Backstage. A marker is drawn over everything, so it's picked first wherever it shows, by its box and its nose, with an object in front of it or not; a placed light's lamp comes before that. `onTap` reports a click or tap that didn't start a handle drag (one on the ring or the knob, if something other than the chosen thing shows there), and `onEdit` reports the handles' drags, live and then `final`.
- **Changing the set-up** without reloading: `setObject` (a transform, opacity or paint; the camera's transform alone) and `setMarker`. Scheduled commands stay and are worked out again from the new set-up, and everything the stage answers, `inShot` included, reflects the change at once.
- **Look around** is a camera of its own that never changes the set-up. `viewTransform` gives where the view is, for "Move the camera here". `inShot` names what the scene's own camera sees, for "In this shot:".
- **Posing** (agreed with S4, 15 Nov): `SceneObjectSetup.joints` gives each joint's turn from rest, in its own axes, as a unit quaternion; joints only turn (decision 0051), and a joint left out is at rest. The scene starts in that pose, so code's joint turns, `getJoint` and Straighten (which goes back to rest) start from it. A posed joint the model hasn't got is left out and the scene plays on, as a missing model does, and `missing()` names it (`{ kind: 'joint', object, joint }`, spec 03 §2.2), after the backdrop and in set-up order, never for an object shown as a stand-in; a turn that isn't a unit quaternion (within 1e-3, then made exact) is refused. `setObject(object, { joints })` replaces the whole pose without reloading, and refuses a joint the object hasn't got (`unknown_joint`). Pose handles on the stage are not here yet: the Pose panel's fields come first.
- **`FakeStage`** picks against stand-in boxes, and tests drive it with `drag`, `tap` and `moveView`. Both stages run `describeEditableStageContract`.
- **A refusal for tests:** every command the contract has now plays on both stages, so `FakeStage`'s `refuses` option makes it refuse the commands a test picks, as a stage refuses one it can't do yet (`bad_argument`, and none of the batch is added). Tests of what plays a scene use it to see a run end with the stage's error (S1's suggestion, for S2's playback and check tests).

On the Babylon.js stage:

- **The handles** (`handles.ts`, pure): drag the chosen object itself to move it along the ground, level with where it was taken hold of, or up and down while Shift is held; drag the ring round the bottom of its box to turn it; drag the knob above it away from it to make it bigger, evenly. The object comes first: a press on any part of it moves it, and the ring and the knob are only taken hold of from outside it. They are drawn clear of it, except that the knob is never raised off the top of the view: over something that nearly fills it, a press on the knob as drawn resizes. When the object is small on the view, a press within 10 pixels of its middle (22 for a finger, a target 44 across) still moves it. A marker has a ring but no knob. The set-up follows a drag at once, and `onEdit` hears each step, then `final` when it's let go. A press on the chosen object that doesn't move is a tap. The chosen object is held through a marker that shows over it, so somebody standing on their marker can be dragged by the feet, and the chosen marker is held wherever it shows; a tap in the same place chooses the marker.
- **The outline, handles and markers** (`babylon/edit-view.ts`) are drawn in amber, markers in blue, in a utility layer over the scene, at the same width on the view however near they are. A marker that would fill the view, or that the view is inside, as one just added is, isn't drawn, picked or taken hold of (`markerFillsView`): about 75 cm away through the usual lens. `picture` never draws them, and `renderFrame` turns them off while it draws, so a frame is always the scene's own camera, as the film will be.
- **Look around** (`orbit.ts`, pure) turns round a point on the scene camera's line of sight, as far ahead as what's in the shot. Dragging turns the scene as if by hand, a pinch or the wheel comes nearer, and the arrow keys (with + and −) work while the canvas has focus. It never takes focus.
- **An empty billboard's cross** (`empty-board.ts`): `emptyBoards(words)` has each billboard with no colour and no picture on either side show a cross on both, with the words over it where they can be read. Null, as a stage starts, shows none. It's drawn as handles are: while editing, on the live canvas only. What's in front hides it, it casts nothing, and a click there is on the board.
- **How people stand, for the Alice import** (`standingTurns`, from `@storystage/stage/standing`): each joint's turn from how a model stands when a scene starts back to its rest. A set-up's turn goes on top of standing and Alice's on top of rest, so an imported pose is this and then Alice's turn. It loads the model on a stage with no picture, about 0.4 seconds each. `turnsToAlices`, beside it, gives each joint's turn from the model's axes to Alice's, for a pose saved of somebody whose model we changed: what `q` is in Alice's is `above · q · own⁻¹` in the model's.
- **Drag posing** (5.9, decision 0073; `posing.ts`, pure, and the object view's `reachingTurns`): `showPoseHandles(object)` draws an amber ball edged in ink at each hand and foot `poseHandles` lists (those whose arm or leg has all three joints; `poseHandleJoints` names them), taken hold of within 22 px, a 44 px target. The chosen object keeps its outline, and its own handles hide and can't be taken hold of. Dragging one bends the arm or leg by `ik.ts`'s two-joint solver so the hand or foot follows the pointer, in the plane through it that faces the view: joints only turn (0051), the shoulder or hip stays put, an elbow bends out and back and a knee forwards, and past its reach the limb points at the pointer. The set-up follows at once, and `onPose` hears each step with the object's whole pose, then `final`. A press that doesn't move is a tap, reported with `Picked.pose`, as `pick` reports a point on one. `cancelDrag` (Esc) puts a pose drag, or an object handle's, back as it began, reports nothing, and says whether there was one. A pose's turns are any turn from rest, so the Pose panel's fields read them back unclamped. For the keyboard, `handlePlace` says where a hand or foot is and `posedReaching` gives the pose with it reaching a point, changing nothing. Each joint's turn is worked out from rest, on top of what the frame's clips put it at, so the set-up's `joints` read back the pose drawn. On the pinned Backstage, 156 of 158 Bipeds can be posed (Poly's astronaut and chimpanzee have no arm or leg joints). `FakeStage`'s pose is approximate, with each turn in the object's own axes (its stand-ins' joints all rest in one place, so `jointsFor` gives a test character arms and legs), and tests drive it with `dragPose` and `tapPose`.
- **The pointer:** the canvas's listeners give `pointerDown`, `pointerMove`, `pointerUp`, `pointerCancel`, `wheel` and `viewKey` CSS pixels and keys, and a test can call them too. While editing or looking around, the canvas takes touch drags from the page (`touch-action: none`).
- **Picking a character** uses the pose it's drawn in, not its rest pose (a T-pose for most), for taps in the scene view and clicks while a scene plays. Its skin is worked out again on the CPU only when the scene has changed, and only for characters the ray passes near (about 30 ms each on a desktop).
- **A load that changes only places, paint or fading** keeps the scene and builds nothing again (`loadInPlace`), so the studio can load the set-up after every change without the picture flickering. Another model or backdrop builds the scene again.

## Moving things while a film plays (spec 23)

`stage.viewer` (`ViewerMoves` in `contract.ts`) lets the viewer of an interactive film move what a `viewerMove` watch lists. `viewer-moves.ts` does it for both stages, so `FakeStage` behaves as the real one does: the steps, the limits, "Move it to…", "Put it back", and what something is dropped on. Its tests are `describeViewerMovesContract`, for the strip's calls, and `describeViewerDragContract`, for dragging on the picture.

- **A move is a command of the stage's own** (`Timeline.place`): an instant one, now, after every other at that time, so `transform` and `answer` are right at once, and a block that's moving the object too carries on from there. It takes over from the viewer's last one unless something else has started since, so a long drag leaves one entry. They're numbered from 2^52, and `schedule` refuses a program's command with such a number.
- **The limits** (the ground, a room's walls, the picture's edges, 256 m) stop something going further out, and never pull it in. A step that would cross one goes as far as it can, and `step` gives false.
- **Sizes** are the objects' boxes, as for "touches", so a stand-in and its model may stop in slightly different places.
- **`]` in the scene view turns an object to its own left** (`turnLeft`), and `[` to its right.
- **A drag** starts once the pointer has gone 6 pixels, or 12 for a finger. Until then the press is a click, and after it the browser's click is left out. The object goes where the pointer is once a frame, in `seek`, so a drag is as smooth as the film and no smoother.
- **Sliding** (`slide.ts`) keeps the object's middle exactly under the pointer, on its own level. Where the camera looks within 6 degrees of that level (`LEAST_ANGLE`), a pixel could be many metres, so from there each degree goes on multiplying the distance as it did at 6.
- **When the camera moves during a drag,** the object stays under the pointer, but not along the level or if the camera rides on it: there it stays where it is until the pointer moves.
- **What a press takes hold of** is what's drawn there if it can be moved, then the nearest middle within 22 pixels, then a box with nothing drawn in front. `onHover` uses the same rule, but takes characters by their boxes, as posing a character's mesh for every frame of a moving mouse would be slow.
- **Touches don't flicker.** Two things that came together while the viewer was moving one count as apart only 5 cm away (`CLEAR_GAP`).
- **A finger scrolls the page** except from something that can be moved, where the browser's `touchmove` is stopped.

## The joystick (spec 22, section 5.2)

The `steer` command is one push of the joystick: `forwards` and `across`, each from -1 to 1. It holds until the same object's next one, so its `duration` is 0, and 0 and 0 stops it at once. `steering.ts` works out where a push goes as part of a circle, exactly, so the same pushes at the same times always give the same film, sought or played.

- **It goes on the level, and turns about the scene's upright**, so a camera that looks down stays at its height and never leans. All the way across is a quarter turn a second, to its own right.
- **With no `speed`**, a person or animal goes at its own walk, and anything else at 2 m a second.
- **People and animals take their own steps** (`steeredSteps`), and run past halfway between their walk and their run. Steps come in and go out over a fifth of a second, by time: by speed, a foot jumped 76 cm in a frame. There are none on the spot.
- **A push adds to a block** that moves the object at the same time. Nothing stops it at a wall.

## Tracks (27.3)

`track.ts` has a track's curve, and `track-run.ts` has going along one. The `goAlong` command goes along one of the scene's `tracks`. The "go along" block sends it. The real stage draws the rails of tracks that have them (`rails.ts`, `babylon/tracks.ts`): two meshes for the scene, built again only when a track changes. A line with no rails is never drawn in a film. The scene view draws it, with a handle on each point of the chosen track (`track-view.ts`, `onTrack`, `setTrack`). They're plain numbers, with no Babylon.js, so the stage, the test stage and the set-up panel share them.

- **`trackCurve(track)`** gives its length, the place any distance along it, and the nearest place to something. The bends are worked out as seen from above, and the height apart from them, so a climbing hairpin never goes nearly straight up.
- **`moveTrackPoint` and `resizeTrack`** go as far as `TRACK_EDIT_LIMITS` lets them; **`addTrackPoint`, `removeTrackPoint`, `turnTrackPoint` and `loopTrack`** do all of a change or none. Each says which limit stopped it. A track that's past a limit already can be mended, but not made worse.
- **`trackDirection` and `placeAfter`** give the direction worked out at a point, and where a point added after it goes.
- **`newTrack`** makes the four starting shapes.
- **`trackRun`** says where something is, and which way it faces, for any distance it has gone, the way to the track included. A thing follows the line at two points and tips with the slope. A person stays upright and faces the way they walk. The camera keeps its height above the track. A train that's on the track already backs up, but a person turns round. `along` says how far along the track it got. The next run takes that as `was`, so it stays on its own line where a track crosses itself, even if it doesn't face along.

## Shots (4.10)

A `shot` moves the camera, over its duration, to frame its targets. Where it goes is worked out when it starts, from `SHOTS` in `timeline.ts`. The same rules should stand behind the storyboard's shot types (WP10.6) and the check against the storyboard (11.6).

- **Subject:** the box round all the targets. A marker or a joint counts as a 30 cm cube.
- **Side:** the camera looks level at the subject's front. With one target that's the way it faces. With more, it's across the line between the first two, on the side they face, or on the camera's side if they face each other.
- **How close:** each shot takes in a part of the subject's height, looking that far down from its top.

| Shot | Takes in | Looks at, down from the top | Notes |
| --- | --- | --- | --- |
| `wide` | 2.2 × its height | half way | Wide enough for 1.6 × its width |
| `medium` | 0.7 × its height | 0.3 | From the top down to the waist, with room above |
| `closeUp` | 0.38 × its height | 0.15 | Head and shoulders, with room above |
| `twoShot` | 0.7 × its height | 0.3 | Two side by side; wide enough for 1.3 × their width |
| `follow` | 1.4 × its height | 0.4 | From behind and a little above, then rides on the target |
| `overTheShoulder` | — | — | Behind and beside the first target's shoulder, looking at the second's face |

- **Distance** comes from the lens, and from a 16:9 picture for width.
- **Not done:** keeping out of the way. A shot doesn't move round something between the camera and its subject, as Cinemachine's collider would.
- **Follow** is followed from the end of the move: the camera then rides on the target, so it keeps up from there.

## Tests

`pnpm test` runs the contract suite on `NullEngine`, which can't draw. `packages/stage/e2e` runs the real stage in a browser, for pixels, and `tests/scenes/` holds the reference scenes. Look at the pictures too: a room with a yellow floor once passed every test here.

**On a reference device:** `e2e/harness/device.html`, published as **https://storystage.github.io/storystage2/stage/device.html**, runs the real stage with Backstage's own people, from the commit `backstage.lock.json` pins. It draws at 938 by 528, the largest the studio's stage is on the reference Chromebook's screen. **Effects** measures glow, shadows, lights, particles and camera looks, each with and without, for spec 21's section 9 (about three minutes). A model that doesn't load stops that measurement, as a stand-in costs next to nothing to draw. **Characters** measures, at low and standard quality, 1 to 16 of MakeHuman's people (about 20,000 triangles each) walking, looking and waving: the frames a second shown live, the stage's own work and the GPU's each frame, loading and working out the walks, and a crossfade. It also measures eight KayKit knights, and what view and occlusion events would cost (decision 0051). **Twenty visits** goes between the studio's two views 20 times on WebGL 2, with ten models, the Screening room's hidden stage and three seconds of play each time: how long each view takes to load, the frames a second, and whether the picture was drawn or its graphics taken away. If the browser reloads the page part-way, what it had measured is still there to copy. The results are text to paste into a chat with S3, with the commit the page was built from and any step that failed, and they set 5.6's budget per device and 5.8's cost (#6).
