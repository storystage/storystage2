# 21 Stage effects

- **Covers:** glow, shadows, particle effects and weather, lights you can place, and camera looks: what each does on the stage, its blocks and words, its `standard` and `low` versions, its limits, and how export draws it
- **Work package:** WP26
- **Owner:** S4 (this spec, the Backstage items, the format); S3 (the stage); S6 (the Story API and Tiles); S5 (Blocks)
- **Status:** draft for review (26.1, 23 Dec 2026). S3 and S6 designed the parts they own, from trials on Babylon.js 9.31.1 and on the Story API as it is now. Names and words are proposals until D has read them.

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
8. **Nothing flashes.** No effect may change the whole picture's brightness more than three times a second. A colour look or a light's brightness changes over at least 0.1 s, even where its duration is 0 and the scene is already playing.

## 2. Glow (26.2, built)

Backstage marks an item `glows` (spec 17, section 1). Its self-lit surfaces get soft, bright edges. Nothing else glows. There are no blocks. `low` keeps the glow and draws its map at a quarter of the pixels. Built by S4 (#1158) and S3 (#1164).

## 3. Shadows (26.3)

**On the stage.** Every model casts a shadow on the ground and on the others. A backdrop has three equal lights from above, which would give three faint shadows in a fan. So one more direction is set for shadows alone: from high behind the camera's shoulder, falling back and to one side. It belongs to the stage, not the camera: it stays put when the camera moves or cuts, or shadows would swing about. S3 sets its angle and how dark a shadow is, for the owner to see on a pinned picture.

- **Water and sky:** a shadow falls on water as on any ground, so it shows how high somebody is flying. Nothing falls on the sky.
- **A room** has a shadow as any scene has.
- **See-through and self-lit things:** an item that glows casts none. A model fading out takes its shadow with it.
- **Placed lights** (section 5) cast no shadows.

**Standard:** one shadow map of 2,048 pixels, with soft edges. **Low:** a soft dark patch on the ground under each object, smaller and fainter as it rises.

**For learners.** No blocks. A scene's settings have **Shadows**, on unless turned off. It's saved with the scene (`shadows`, format 1.12.0), and a film made before is opened with it on.

**The change to every picture.** Each pinned picture of the stage, and the thumbnails of films, change once. S3 lists them in the PR, and the owner looks at a sheet of before and after.

## 4. Particle effects and weather (26.4)

### 4.1 At an object

`makeEffect(effect)`, on anything that can be turned (`Turnable`): "make {effect}".

| `ParticleEffect` | On screen | How it moves |
|---|---|---|
| `smoke` | smoke | billows up and spreads |
| `sparkles` | sparkles | burst out, twinkle and fall slowly |
| `snow` | snow | a flurry that drifts down |
| `embers` | embers | glowing specks that rise and go out |
| `splash` | a splash | drops thrown up that fall back |
| `bubbles` | bubbles | rise, wobble and pop |

- **Details:** `effectSize` (above 0; 1 unless set), `effectColor` (the effect's own unless set), and `keepGoingFor` (seconds, from 0.14.0) for a stream in place of one puff.
- **How long it takes.** A puff takes as long as it's giving out, about half a second (`naturalDuration`), and the next action starts then. What it gave out drifts on by itself.
- **As a scene's last action,** a puff would be cut off as it began. So a scene's length counts the drift: it ends when the last particle has gone. _For S2, S3 and S6 to confirm: it changes timing, not only drawing._
- **It starts where the object is** and doesn't follow it. A stream does follow it.

### 4.2 Weather

`setWeather(weather)`, on the scene: "change the weather to {weather}".

- `Weather`: `clear`, `rain`, `snow`, `embers`, `sparkles`, `bubbles`. One at a time. It replaces 0093's "start snow" and "stop rain": with a state there's nothing left running by mistake.
- **Details:** `duration`, `animationStyle` and `heaviness` (0 to 1; 0.5 unless set). With a duration, one weather thins out as the next comes in. With `duration` 0 at the start of a scene, it's already falling in the first frame.
- It falls around the camera's view, wherever the camera goes. It falls through roofs: S7's tips say to leave it out of a room.

### 4.3 How they're drawn

- A particle's place, size and colour are worked out from the effect's seed, the particle's number and the time. The seed comes from the command's place in the scene (`seq`), so two puffs differ and each is the same every time. Babylon.js's own particle system can't do this: it steps, and it draws on `Math.random`.
- The particles are one mesh drawn many times, with a CC0 picture for each kind (S4; for example, Kenney's Particle Pack).
- **Limits:** 500 particles in an effect and 2,000 in a scene, weather included.
- **Low:** the first quarter of the same particles, each a little larger, so the shape stays.

## 5. Lights you can place (26.5)

**A new class, `Light`.** It extends `MovableTurnable`, so it can be placed, moved, turned and pointed, and can ride on a lantern. It isn't a `Prop`: it has no size or paint, and it isn't seen in the film. In the set-up, the stage draws a small lamp where it is.

**In Backstage** (S4), in Props: **Lamp light** and **Torch light** shine all round, and **Spotlight** shines in a cone. A manifest field, `light`, gives the kind (`point` or `spot`), colour, brightness, reach and, for a spotlight, the cone's angle.

| Block | On screen | Notes |
|---|---|---|
| `setBrightness(amount)` | change brightness to | 0 to 1 |
| `setColor(color)` | change colour to | the Story API's `Color` |
| `setReach(metres)` | change how far it reaches to | above 0 |

Each takes `duration` and `animationStyle`, and has a question block that gives its value. A light starts with its item's values, and the set-up can change them (S5).

**Three in a scene.** WebGPU draws eight lights at most on one surface, and the backdrop uses five. A fourth would switch another off, and which one would differ from surface to surface.

**Low:** the same three lights. If the Chromebook can't hold 30 frames a second, `low` keeps the two nearest the camera's subject; the timings decide.

## 6. Camera looks (26.6)

Blocks on the camera, each with `duration` and `animationStyle`:

| Block | On screen | What it does |
|---|---|---|
| `focusOn(target)` | focus on {target} | Keeps the target sharp and blurs what is nearer and farther. Detail `blur`, 0 to 1 (0.5 unless set). It follows the target, and doesn't turn the camera |
| `focusOnEverything()` | focus on everything | Ends the blur |
| `setColorLook(look)` | change the film colours to {look} | `ColorLook`: `natural`, `blackAndWhite`, `sepia`, `night`, `warm`, `cool` |
| `setDarkCorners(amount)` | darken the corners to | 0 to 1 |
| `setSunFlare(amount)` | change the sun flare to | 0 to 1 |

- **Colour looks and dark corners** are one pass over the finished picture, after the glow, because the sky's plain colour isn't on any surface. Titles and captions go on top, uncoloured.
- **Sun flare** isn't settled. Babylon.js's own flare failed in S3's trial. S3 tries drawing one; if it can't be the same live and in export, it's left out, and this spec and 0093 say so.
- **Low:** the colour look and dark corners stay. Focus blur is smaller or off, and sun flare is off.

## 7. The Story API and the contract

| Release | Adds |
|---|---|
| none | Shadows |
| 0.15.0 | `makeEffect`, `setWeather`, `ParticleEffect`, `Weather` |
| 0.16.0 | `Light` |
| 0.17.0 | The camera's five blocks, `ColorLook` |

If 1.0 comes first (after the pilot), they're minor releases of it.

- **Commands** (WP0.8 contract), each timed: `effect` (joint, size, colour, repeat), `weather`, `lamp`, `focus` (a target or none, and the blur), `colourLook`, `darkCorners` and `sunFlare`. And one query, `lamp`.
- **The AST doesn't change** (`SCHEMA_VERSION` stays at 1.0.0).
- **Tiles** need no new kind of menu. `setWeather` goes under "sky and light" and the camera's under "camera"; effects and lights each get a group.
- **Names kept clear of:** "atmosphere" and the scene's light colour blocks, which mean other things; `none` as a choice; and "effect" alone on screen.

## 8. The film format

**Every release that adds blocks raises the production format's version.** S6 tested a film with a new block in an older build. With the version left alone, it opens and then refuses every edit. With it raised, it opens to watch only, and says it was made with a newer StoryStage. 0.14.0's `doMove` came without a raise, so S4 raises it in the next release.

- 1.12.0: the scene's `shadows`. Then one version for each release in section 7.
- No film needs its contents changed.
- A film with a `Light` can't be opened by an older build at all, because the build doesn't know the class. The owner accepted this on 23 Dec.

## 9. Cost and testing

**Nothing here has been timed on the reference Chromebook.** S3's trials ran on a fast desktop computer, where every effect took under 5 ms a frame at 1080p. That says nothing useful about a Chromebook. Each PR times its effect there, at `standard` and `low`:

| Effect | To time |
|---|---|
| Glow | the Sun; the Dragonflame |
| Shadows | 1, 5 and 10 characters |
| Particles | 500; 2,000 |
| Placed lights | 1, 2 and 3 |
| Camera looks | a colour look with dark corners; focus blur |
| All together | the reference scenes, at `low`: 30 frames a second or better |

**Tests for each effect:**
- the same frame straight there, and after going away and back;
- the same frame from `picture()` and from export's `renderFrame()`;
- both on WebGL2 and WebGPU, within the stage's usual tolerance;
- a scene without the effect is drawn as it was before (not for shadows);
- its limit, and what happens past it.

26.7 exports a scene with every effect on two devices and compares the frames.

## 10. Still open

| Question | Who |
|---|---|
| Does a scene's length count a last puff's drift? (4.1) | S2, S3, S6 |
| The shadow light's angle, and how dark a shadow is | S3, then the owner's look |
| Which `low` versions the Chromebook needs | S3, once timed |
| Whether a sun flare can be done | S3 |
| Words on screen, and Learn's tips | D |
| How the set-up shows a light and its starting values | S5 |
