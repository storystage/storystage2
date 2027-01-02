# 0098 Games and rides: memory, tracks and controls, after the pilot starts

- **Status:** settled. Point 2 changed on 27 Dec 2026: building starts once the first update (0.1.2) is out, for the bigger release after it, and no longer waits for the pilot. The tilt trial (point 4) is in 1.2 ([0105](0105-release-plan-of-27-december.md))
- **Decided:** 25 Dec 2026, by the owner
- **Source:** the owner's answers to S1's nine cards on 25 Dec 2026, on the planning note `games-rides-WP27-handover.md` (in the owner's working folder, not the repository)

## Decision

1. **Games and rides become a work package, WP27.** It has three parts:
   - **memory:** scores, items and choices that last from scene to scene, and progress saved on the device ([0099](0099-saved-progress.md));
   - **tracks:** a line that trains, rides and cameras can follow;
   - **controls:** an on-screen joystick and buttons, and gamepads, through the same events as the keyboard.
2. **Building starts once the pilot has started,** for release 1.1. Until then there is only a spec and a plan. It must not delay the release candidate, the store apps or the pilot.
3. **Solid objects, driving, flying and physics aren't adopted.** The owner decides on them after the pilot. (Changed on 2 Jan 2027: they go in 0.3, [0111](0111-0-3-and-1-0.md).)
4. **A short trial of tilt steering** runs once the on-screen controls work, on an iPad, an iPhone and an Android phone. Tilt is never the only way to play, and its readings are used live, never stored or sent.

## Why

- StoryStage can already branch between scenes and react to clicks, keys, timers and touching. But a score is lost at the end of each scene, and nothing can follow a line through several points.
- **Controls are in from the start** because iPads and phones have no arrow or number keys, so a game that needs them can't be played there. The planning note had left them until after the pilot.

## What follows

- **Games are interactive films** ([0097](0097-scene-lengths-and-film-kind.md)). Saved progress and on-screen controls belong only to those.
- **An exported film has no player:** it always uses the start values, never anyone's saved progress.
- The spec is `docs/spec/22-games-and-rides.md`. The tasks are 27.1 to 27.7 in the workplan.
