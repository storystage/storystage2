# 0093 Stage effects: glow, shadows, particle effects, lights you can place, camera looks

- **Status:** settled
- **Decided:** 22 Dec 2026, by the owner (S4's cards)
- **Source:** S4's glow trial for the Dragonflame and fireballs (storystage/storystage2#1154), and the owner's question: what other effects in Babylon.js could StoryStage offer?

## Decision

1. **A glow on the items Backstage marks as glowing** (WP26.2).
   - An item gets `glows: true` in the manifest: the Sun, the Dragonflame, the fireball and the glowing flame first.
   - Its self-lit surfaces get soft, bright edges by day and at night.
   - Nothing else glows: not the sky, and not an imported model's self-lit parts unless it is marked.
2. **Four more effects, specced and planned now, after the launch, in this order** (WP26.3–26.6). The owner chose all four, and chose to start them now rather than after the pilot.
   1. **Shadows:** models cast shadows on the ground and on each other.
   2. **Particle effects:** smoke, sparkles, snow, rain, embers, a splash and bubbles.
   3. **Lights you can place:** lanterns, torches and spotlights that light the scene.
   4. **Camera looks:** background blur, colour looks, darkened corners and a sun flare.
3. **One rule for all of them: an exported film looks the same on every device.**
   - Each effect has a `standard` and a `low` version (5.6).
   - Export always draws the `standard` version.
   - Particles are seeded and stepped on the export's fixed time step (5.5), so a film is drawn the same every time.
4. **Spec 21** (`docs/spec/21-stage-effects.md`) is written first (26.1). It covers what each effect does on the stage, its blocks and words, its cost on the reference Chromebook, and its `low` version.

## Changed on 23 Dec 2026 (the owner's cards, from S3's trials)

- **Three placed lights** in a scene, not four: WebGPU draws eight lights at most on one surface, and the backdrop uses five.
- **Shadows on every film,** the ones already made too, from one light high behind the camera's shoulder.
- **A `Light` class** for placed lights. An older build can't open a film that has one.
- Weather is a state ("change the weather to snow"), not a start and a stop (spec 21, section 4.2; S6's design).

## Why

- **The stage used almost none of Babylon.js's effects.** It had a sun-like light, a sky light and fog: no shadows, particles, placeable lights or camera effects. People and props look as if they float, and night scenes and magic look flat.
- **Films need them.** A fairy-tale film being made with StoryStage asked for:
  - a sorcerer vanishing in smoke;
  - magic zaps;
  - snow over icebergs;
  - a splash in a river;
  - fireballs that glow.
- **Shadows give the most for the least.** They need no new blocks. A fairy's shadow on the water shows how high she is flying.
- **The glow must be limited to marked items.** S4's trial lit the whole sky white in a daylight scene when every self-lit surface glowed.
- **It must work in both drawing routes.** Babylon's still-picture route didn't draw the glow, only the frame-by-frame one did.

## What each effect gives learners

| Effect | On the stage | For learners (blocks, to be settled in spec 21) |
|---|---|---|
| Glow | Soft, bright edges on marked items | None: it comes with the model |
| Shadows | Every model casts a shadow from the scene's light; `low` draws a soft dark patch under each object | None: always on (a scene setting may turn them off) |
| Particle effects | A puff, burst or stream at an object, or weather across the scene | "puff of smoke at", "sparkles on … for …", "start snow", "stop rain", with size and colour where it makes sense |
| Lights you can place | Point lights and spotlights as objects from Backstage, invisible in the film, able to ride on a lantern or torch; at most three in a scene (changed 23 Dec) | brightness, colour and reach, over a time; a spotlight turns and points like any object |
| Camera looks | Focus blur, colour looks (black and white, sepia, night, warm, cool), darkened corners, a sun flare | "camera focus on …", "camera look sepia", over a time |

**Considered and not chosen now:**
- a coloured aura round a character;
- trails behind moving objects;
- water that moves and reflects;
- light shining through as visible rays.

The last two are too heavy for Chromebooks.

## Who

- **S3:** the stage side of each effect, the Chromebook timings and the `low` versions.
- **S6:** the story API's blocks and Tiles.
- **S5:** Blocks.
- **S4:**
  - the `glows` mark;
  - the lights' Backstage items;
  - the particle textures (CC0, for example Kenney's Particle Pack);
  - writing spec 21 with S3 and S6.
- **D:** Learn's words.
- **S7:** the Prompter's catalogue and evaluation scenes.

## Changes

- WORKPLAN WP26, its schedule items (WP26a–WP26e) and section 7's spec list.
- design.md section 8.
- decisions.md.
