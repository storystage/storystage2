# 21 Stage effects

- **Covers:** glow, shadows, particle effects and weather, lights you can place, and camera looks: what each does on the stage, its blocks and words, its `standard` and `low` versions, its limits, and how export draws it
- **Work package:** WP26
- **Owner:** S4 (this spec, the Backstage items, the format); S3 (the stage); S6 (the Story API and Tiles); S5 (Blocks)
- **Status:** built (26.1 to 26.6, 24 Dec 2026), and reviewed by S2, S3, S5, S6 and D. Still to come: the rest of 26.7 (section 9). S3 and S6 designed the parts they own, from trials on Babylon.js 9.31.1 and on the Story API.

## 0. Decisions this spec relies on

- [0093](../decisions/0093-stage-effects.md): the five effects, their order, and one rule for all: an exported film looks the same on every device.
- The owner's choices of 23 Dec 2026:
  - **Every film gets shadows**, the ones already made too.
  - **One light casts them**, high behind the camera's shoulder, so they fall back and to one side.
  - **Three placed lights** in a scene, not the four of 0093 (section 5 says why).
  - **A `Light` class** in the Story API. A film with a placed light won't open in an older version, and that needs no message of its own: no compiled app has gone further than the owner's laptop.

## 1. Rules for every effect

1. **`standard` and `low`.** Live playing uses the version the device's detail setting gives it (5.6). Export always draws `standard`.
2. **A frame depends only on the film and the time.** Every effect is worked out from the scene's commands and the time asked for, never by stepping on from the frame before. Going to 4 s, away and back gives the same frame, and so do two devices.
3. **All drawing routes draw it:** Rehearse, the Screening room, `picture()`, export, and both scenes of a crossfade. S3's glow (#1164) made `picture()` and a crossfade's leaving scene draw a whole camera frame, so an effect that works on the whole picture works in all of them.
4. **Sizes on the picture are shares of its height**, not pixels, so an effect looks the same at 720p and 4K.
5. **An effect not in the scene costs nothing.** Its layer, map or pass is made when the first one is needed.
6. **Loading a scene clears every effect** the last one left: weather, looks, dark corners, focus and flare. A fade works the same way now.
7. **Past a limit, the earliest stay.** The editors say so where the learner adds one too many. Playing never fails.
8. **Nothing flashes.** No light or look may flash the picture more than three times a second (WCAG 2.3.1). One count covers the scene's own light, sky, fog and fade blocks, the brightness, colour and reach of its placed lights, and the camera's colour looks, dark corners and flare (the owner's choice of 23 Dec, #1172; `packages/stage/src/flashes.ts`), so lights taking turns count together. It counts the picture as a whole too: two lights stepping opposite ways, one up and one down, flash a wall they both light. When something brightens and something else darkens at the same moment, that's a swing whichever way things were going, as some walls get darker and others brighter. Changes that take a third of a second or longer never wait for the rest of the picture, so several overlapping can reach seven swings in a second. One sudden change on its own is shown as it is, up to three flashes in any second are shown, and changes past that wait, with the picture held, until there's room. Then the latest one asked for is shown. Changes made at the same moment, or over the same time, count as one. Moving or turning a light quickly isn't counted, nor is an object moving in front of the camera. A colour look is judged by what it does to white, grey, red, green and blue. Focus isn't counted either: it changes how sharp things are, not how bright.

## 2. Glow (26.2, built)

Backstage marks an item `glows` (spec 17, section 1). Its self-lit surfaces get soft, bright edges. Nothing else glows. There are no blocks. `low` keeps the glow and draws its map at a quarter of the pixels. Built by S4 (#1158) and S3 (#1164).

## 3. Shadows (26.3)

**On the stage.** Every model casts a shadow on the ground and on the others. A backdrop has three equal lights from above, which would give three faint shadows in a fan. So one more direction is set for shadows alone: from high behind the camera's shoulder, falling back and to one side. It belongs to the stage, not the camera: it stays put when the camera moves or cuts, or shadows would swing about. The light is 55° above the ground, and shadows fall 40° to one side of straight back, to the right of the usual camera's picture. A shadow takes away 40% of the brightness (the owner's choices, 23 Dec 2026, from a sheet of three angles and three darknesses).

It only darkens. The light it falls from lights nothing, so everything is lit as it was, and it takes none of the eight lights a surface can have (section 5).

- **Water and sky:** a shadow falls on water as on any ground, so it shows how high somebody is flying. Nothing falls on the sky.
- **A room's** own walls and ceiling cast none, or the light from above would put the whole room in shadow. The people and things in it do. Inside a cave or a building from the Set section it's shady, by the same 40%: everything there can still be seen.
- **What casts none:** an item that glows, particles, weather, labels, and a placed light's lamp in the set-up. A model fading out takes its shadow with it: half faded, its shadow is half as dark.
- **Placed lights** (section 5) cast no shadows.

**Standard:** one shadow map of 2,048 pixels, with soft edges. **Low:** a soft dark patch on the ground under each object, smaller and fainter as it rises, and gone at 6 m.

**For learners.** No blocks. A scene's settings have **Shadows in this scene**, on unless turned off. It's saved with the scene (`shadows`, format 1.12.0), and a film made before is opened with it on.

**The change to every picture.** Each pinned picture of the stage, and the thumbnails of films, change once. S3 lists them in the PR, and the owner looks at a sheet of before and after.

## 4. Particle effects and weather (26.4)

### 4.1 At an object

`makeEffect(effect)`, on a model or one of its joints (`Model` and `Joint`): "make {effect}". So a hand can throw sparkles, and a torch makes its own embers. The camera and a placed light have no such block.

| `ParticleEffect` | On screen | How it moves |
|---|---|---|
| `smoke` | smoke | billows up and spreads |
| `sparkles` | sparkles | burst out, twinkle and fall slowly |
| `snow` | snow | a flurry that drifts down |
| `embers` | embers | glowing specks that rise and go out |
| `splash` | a splash | drops thrown up that fall back |
| `bubbles` | bubbles | rise, wobble and pop |

- **Details:** `effectSize` ("how big"; above 0; 1 unless set), `effectColor` ("colour"; the effect's own unless set), and `keepGoingFor` (seconds, from 0.14.0) for a stream in place of one puff.
- **How long it takes.** A puff takes as long as it's giving out, about half a second (`naturalDuration`), and the next action starts then. What it gave out lingers and drifts on by itself, for a time fixed for each effect, so a scene's length never depends on the device: smoke, snow and bubbles 2 s, embers 1.5 s, sparkles 1.2 s and a splash 0.8 s. These are in the contract (`EFFECT_LINGERS`). `effectSize` makes a puff bigger, not longer.
- **A puff still drifting when a scene would end** would be cut off, so a scene that ends by itself waits for it, even if a shorter action came after it. The `effect` command carries `lingers` beside its duration, and the player counts it (`lastCommandEnds` in `packages/production/src/player.ts`). The timeline, the export and Rehearse take a scene's length from the same player, so they agree. In a scene that waits for the viewer, the wait starts after the drift. "Go to scene", "crossfade" and "fade to black" end the scene at once, as now. Weather never lingers, or a snowy scene would never end.
- **Music and captions during that wait** (S2, 23 Dec 2026) do as in any other wait. Music that runs to the scene's end plays on, and its fade-out or crossfade comes at the real end, after the drift. A line's caption still ends with its line.
- **How big it is:** 1 suits the object. It goes by the middle of the object's two longest sides, so a whale's splash is a whale's size. One on a joint is that size too, not the joint's (the owner's choice from four sizes, 24 Dec 2026).
- **Where it starts:** the middle of the model's box, placed and turned with the model, and its foot for a splash, because a model's own origin is at its feet; embers start all over the object, or a solid thing would hide them; for a joint, the joint, as it's posed. (While a model plays a clip of its own, as an animal does, the joint is where the learner's turns alone put it.) A puff doesn't follow the object afterwards. A stream starts from wherever the object is, and leaves its particles behind, so a moving torch leaves a trail.

### 4.2 Weather

`setWeather(weather)`, on the scene: "change the weather to {weather}".

- `Weather`: `clear`, `rain`, `snow`, `embers`, `sparkles`, `bubbles`. One at a time. It replaces 0093's "start snow" and "stop rain": with a state there's nothing left running by mistake.
- **Details:** `duration`, `animationStyle` and `heaviness` ("how heavy"; 0 to 1; 0.5 unless set). With a duration, one weather thins out as the next comes in. With `duration` 0 at the start of a scene, it's already falling in the first frame.
- It falls around the camera's view, wherever the camera goes. The ground stops it.
- **Indoors:** `rain` and `snow` don't fall in the Room backdrop (the owner's choice, 24 Dec 2026, #1242). It has no windows, so with the camera in the room none is seen. A camera on a wall's own line counts as in, as a new scene's is (`inRoom` in `@storystage/stage`). From outside, it falls round the room. `sparkles`, `bubbles` and `embers` still appear indoors.
- **Under a roof:** `rain` and `snow` stop at whatever is over them: a building, a cave, a tent, an umbrella or a tree (the owner's choice after a trial, 24 Dec 2026, #1242). In each frame with rain or snow, the stage draws a map of the scene from the sky, looking the way rain falls, and leaves out every drop and flake below the first solid thing. So a cave is dry inside with the rain still seen beyond it, and it keeps up with what moves. People and animals don't keep it off, to save time, and nor does a thing fainter than half. The map is the same size at `standard` and `low`, so Rehearse and an exported film agree. `roofs: false` in `createBabylonStage` turns it off, only to test and time it.

### 4.3 How they're drawn

- A particle's place, size and colour are worked out from the effect's seed, the particle's number and the time. An effect's seed comes from the command's place in the scene (`seq`, which starts again at 0 in each scene), so two puffs differ, and each is the same in Rehearse and in the whole film if the same blocks run in the same order. The weather's comes from its kind, so snow that gets heavier is the same snow with more in it. Babylon.js's own particle system can't do this: it steps, and it draws on `Math.random`.
- The particles are one mesh drawn many times. Their seven small pictures are drawn in code as the first scene loads, so there's nothing to download, credit or wait for.
- Weather hangs in the scene, not on the camera: moving the camera moves past it. It reaches as far as its 1,500 fill the view, up to 40 m, and fades out there, so it looks as heavy through any lens.
- **Limits:** 500 particles at most in an effect (many need fewer) and 2,000 in a scene, weather included. Weather takes 1,500 at most. While one changes to another they share it, with up to 270 more, as some are always fading in or out. Effects come first, the earliest before the later ones, and what each may have is settled as it starts, so none loses particles part-way. Weather thins out evenly to fit in what they leave, and comes back. A crossfade can draw two scenes' worth.
- **Low:** the first quarter of the same particles, each a little larger, so the shape stays.

## 5. Lights you can place (26.5)

**A new class, `Light`.** It extends `MovableTurnable`, so it can be placed, moved, turned and pointed, and can ride on a lantern. It isn't a `Prop`: it has no size or paint, and it isn't seen in the film. Nothing bumps into it, and it's never "in view". In the set-up, the stage draws a small lamp where it is, over everything else so it can always be tapped: a bulb, or for a spotlight a cone that opens the way it shines. The lamp has the light's colour, or is grey if it's past the first three.

**In Backstage** (S4), in Props: **Lamplight** and **Firelight** shine all round, and **Spotlight** shines in a cone. A manifest field, `light`, gives the kind (`point` or `spot`), colour, brightness, reach and, for a spotlight, the cone's angle.

| Block | On screen | Notes |
|---|---|---|
| `setBrightness(brightness)` | change brightness to {brightness} | 0 to 1 |
| `setColor(color)` | change colour to {color} | the Story API's `Color` |
| `setReach(reach)` | change reach to {reach} | metres, above 0 |

Each takes `duration` and `animationStyle`, and has a question block that gives its value (`getBrightness`, `getColor`, `getReach`: "brightness", "colour" and "reach"). A light starts with its item's values, and the set-up can change them all but its kind (S5): `light` on the object, in the scene's set-up. The studio and the stage read the item's own values from Backstage's `find(id)`.

**In the set-up** (S5, built 24 Dec 2026). A light is in "Objects in this scene" and is picked, moved, turned and removed like anything else, but it has no size.

- **Its values** show when it's chosen: colour, brightness, reach and, for a spotlight, its cone. They start as the item's. Only what differs is saved, so an unchanged light saves nothing. Each change is one undo step. The colour is chosen from the Story API's named ones, or the item's own, which the menu calls "Its own colour". The cone's box is called "Beam width (°)" (D's words).
- **Tilt,** for a spotlight only: from -90° (straight up) to 90° (straight down). It's part of the object's ordinary rotation, a turn about the vertical and then the tilt, so the format needs nothing new. Turning a light keeps its tilt.
- **Blocks on a tilted light** (S3) work as on any tilted object. "turn" and "roll" go round the light's own axes, so "turn left" swings it round its own up, not the vertical. "turn to face" goes round the vertical and keeps the tilt, and "point at" aims it afresh.
- **A new light** is put 2 m up. A spotlight also starts tipped 45° down and shining away from the camera, so it lights the side the audience sees.
- **A fourth light or later** says in the list that it doesn't shine, as a grey lamp alone would leave that to colour. D's words: "Doesn’t shine: only the first three lights do."
- **Not on the Storyboard** (S4 and S5, 24 Dec). Its Backstage leaves the lights out, as a light is never seen in a shot. So no frame asks for one, and the check of who is in a shot never finds one missing.

**On the stage** (S3, built). A light at brightness 1 is twice as strong as one of the backdrop's (the owner's choice of 23 Dec, from a sheet of 1, 2 and 3). Its light falls evenly to nothing at its reach. It makes no shine on a surface. A spotlight's cone is 40° across unless its item says otherwise, from 1° to 160°, and a little soft at its edge. A spotlight told to point at something straight below it points straight down. Smoke, weather and other particles aren't lit by it.

**Three in a scene.** The first three in the set-up shine, and any past them give no light. WebGPU draws eight lights at most on one surface, and the backdrop uses five. S3's trial with nine, on 23 Dec, showed why the limit matters: WebGPU left one out and WebGL2 drew them all, so two devices would show different films.

**The shadow and three lamps fit within eight.** A light that casts a shadow would count too, which would make nine. So a shadow only darkens, and needs no light of its own (section 3, built in 26.3). The backdrop's five and three lamps make eight.

**Low:** the same three lights, built. If the Chromebook can't hold 30 frames a second with them, `low` keeps the first two placed; their timing decides (section 9). Choosing by what the camera sees would switch lamps on and off as it moves.

## 6. Camera looks (26.6)

Blocks on the camera, each with `duration` and `animationStyle`:

| Block | On screen | What it does |
|---|---|---|
| `focusOn(target)` | focus on {target} | Keeps the target sharp and blurs what is nearer and farther. Detail `blur` ("how blurry the rest is"), 0 to 1 (0.5 unless set). It follows the target, and doesn't turn the camera: its tip says so, as "look at" and "point at" sit near it |
| `focusOnEverything()` | focus on everything | Ends the blur |
| `setColorLook(look)` | change the film colours to {look} | `ColorLook`: `natural`, `blackAndWhite`, `sepia`, `night`, `warm`, `cool` |
| `setDarkCorners(amount)` | change the dark corners to {amount} | 0 to 1 |
| `setSunFlare(amount)` | change the sun flare to {amount} | 0 to 1 |

- **Colour looks and dark corners** are one pass over the finished picture, after the glow, because the sky's plain colour isn't on any surface. Titles and captions go on top, uncoloured.
- **In a crossfade,** a look colours only its own scene: the leaving scene is laid over the new one after the new one's look.
- **What's in focus.** All of the target is sharp, from its nearest point to its furthest. A joint is sharp for about 30 cm round it, so "focus on the cat's head" may blur the cat's tail. The rest blurs by how many times nearer or further it is than the target, so a model village and a real one look alike. Half as far away, or endlessly far, is as blurred as it gets. The sky blurs as the furthest thing.
- **Changing focus.** From one target to another, the focus travels between them. From everything sharp, it's on the target at once and the blur grows. A target behind the camera leaves nothing sharp.
- **Sun flare** always shines from the picture's top left, however the camera turns: the stage's own light comes from behind the camera, so a flare from it would never be in view. Babylon.js's own flare failed in S3's trial, so the stage draws one: a glow, and four rings on the line from it through the picture's middle. It's the same live, in `picture()` and in export.
- **How strong they are** (the owner's choices, 23 Dec 2026, from two sheets): the five colour looks as they're built. At 1, the blur spreads by 2% of the picture's height, the very corners lose 85% of their light, and the flare is a bright sun.
- **Order.** Focus, then the flare, the colours and the dark corners. So a black-and-white film's flare is white, and a fade to black is black under any look.
- **Low:** the colour look and dark corners stay. Focus blur stays, worked out on fewer rows. The sun flare is off.

## 7. The Story API and the contract

| Release | Adds |
|---|---|
| none | Shadows |
| 0.15.0 | `makeEffect`, `setWeather`, `ParticleEffect`, `Weather`, and the details `effectSize`, `effectColor` and `heaviness` |
| 0.16.0 | `Light`, with its three setters and three getters |
| 0.17.0 | The camera's five blocks, `ColorLook`, and the detail `blur` |

If 1.0 comes first (after the pilot), they're minor releases of it.

- **Commands** (WP0.8 contract), each timed: `effect` (joint, size, colour, repeat, lingers), `weather`, `lamp`, `focus` (a target or none, and the blur), `colourLook`, `darkCorners` and `sunFlare`. And one query, `lamp`.
- **The AST doesn't change** (`SCHEMA_VERSION` stays at 1.0.0).
- **Tiles** need no new kind of menu. `setWeather` goes under "sky and light" and the camera's under "camera"; effects and lights each get a group.
- **Names kept clear of:** "atmosphere" and the scene's light colour blocks, which mean other things; `none` as a choice; and "effect" alone on screen.

## 8. The film format

**Every release that adds blocks raises the production format's version.** S6 ran a film with a new block in an older build. With the version left alone, it opens and then refuses every edit. With it raised, it opens read-only, plays up to the first block the build doesn't know, and stops there with "Something went wrong inside StoryStage". Nothing more is built for this (the owner, 23 Dec). 0.14.0's `doMove` came without a raise, so 1.12.0 marks it.

- 1.12.0 (built): the scene's `shadows`.
- 1.13.0 (built): 0.15.0's blocks.
- 1.14.0 (built): the class `Light` and its blocks (0.16.0), and `light` in the set-up.
- 1.15.0 (built): 0.17.0's blocks. Then one version for each later release that adds blocks or values: 1.17.0 (built) marks 0.18.0's `ModelPaint.original`, and 1.18.0 (built) marks 0.19.0's walking blocks for animals.
- No film needs its contents changed.
- A film with a `Light` can't be opened by an older build at all, because the build doesn't know the class. The owner accepted this on 23 Dec.

## 9. Cost and testing

**On the reference Chromebook** (Acer Spin 314, Intel N100, 4 GB; 24 Dec 2026, WebGPU, at 938 by 528, the largest the studio's stage is there), every scene played at 60 frames a second, which is as fast as its screen goes, except the four busiest at `standard`: 41 to 53. A frame has 16.7 ms at 60 a second, and 33.3 ms at 30. The same scene can differ by about 2 ms from run to run. [All the numbers](../test/results/effects-2026-12-24.md), and [the day before's](../test/results/effects-2026-12-23.md), which have the characters.

| Effect, at `standard` | Adds to a frame |
|---|---|
| Glow | 2.6 to 3.5 ms |
| Shadows: 1, 5 and 10 characters | 0.4, 0.8 and 1.9 ms (2.1 for 5 the day before) |
| Particles: 418, and 1,736 with snow | 0.2 and 1.4 ms |
| Ten characters with all of these: the whole frame | 11.0 ms (7.6 at `low`) |
| Placed lights: 1 to 3 | nothing measurable with 5 characters; 3 add 0.8 ms to 10 with shadows, and 5.2 ms to the line above |
| Camera looks | a colour look with dark corners, 0.2 ms; focus blur, 8.1 ms (1.1 at `low`) |
| Everything at once: the whole frame | 20.9 ms, 41 frames a second (10.9 ms and 60 at `low`) |
| Rain and snow stopping at roofs | from nothing measurable to 2.5 ms |

**What this doesn't say:** how a long lesson goes, as each scene played live for 2 seconds; how slower devices do; or what the studio's editor beside the stage adds.

Each PR times its effect there, at `standard` and `low`:

| Effect | To time |
|---|---|
| Glow | the Sun; the Dragonflame; a glowing item in a scene of ten characters |
| Shadows | 1, 5 and 10 characters |
| Particles | 500; 2,000 |
| Placed lights | 1, 2 and 3; 3 with shadows on |
| Camera looks | a colour look with dark corners; focus blur |
| Roofs | snow and a set of ten items of 5,744 triangles each, stopping at them and not; the same with everything |
| All together | the reference scenes, at `low`: 30 frames a second or better |

**Tests for each effect:**
- the same frame straight there, and after going away and back;
- the same frame from `picture()` and from export's `renderFrame()`;
- both on WebGL2 and WebGPU, within the stage's usual tolerance;
- a scene without the effect is drawn as it was before (not for shadows);
- its limit, and what happens past it.

**On two devices** (26.7). [A page on the spike pages site](https://storystage.github.io/storystage2/two-devices/) (`packages/export/browser/two-devices`) makes a 24-second film with every effect in it, through the studio's own export: the same hidden stage, on WebGL2, at 720p. It saves what it drew to a file, and compares two devices' files.

- **What's compared** is the stage's own pictures, before the captions, and before the device's video encoder, which differs from device to device. A 1080p film isn't compared either. A film with a model or backdrop that didn't load isn't saved.
- **In every frame:** the average colour of each of 576 blocks, which may differ by 4 of 255 at most, and the stage's hash of where everything is, which must be the same.
- **In one frame of every 45,** the whole picture, in patches of 4 by 4 pixels: they may differ by 1 of 255 on average, and 1 in 100 of them by more than 8. Single pixels are reported but don't decide it. Each graphics card smooths the grain of a ground's picture its own way, so blades of grass differ and the grass looks the same.
- **On 24 December 2026 the reference Chromebook and a Windows PC passed:** everything in the same place in all 735 frames, and no part of any frame more than 1 of 255 apart ([the results](../test/results/effects-2026-12-24.md)).
- **A new effect, weather, colour look or WP26 block** must be added to the film: a test fails until it is.

## 10. Still open

| Question | Who |
|---|---|
| Which `low` versions the Chromebook needs | None (section 9): the studio plays `standard` there, and everything at once held 41 frames a second (24 Dec 2026) |
| Learn's tips | D |
