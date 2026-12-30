# 24 Tracks

- **Covers:** 27.3, tracks for trains, rides and cameras. It gives the detail of [spec 22](22-games-and-rides.md), section 4
- **Status:** design agreed with S1, 28 Dec 2026, being built. S3 leads, with S4, S5, S6 and S2
- **Relies on:** decisions [0098](../decisions/0098-games-and-rides.md) and [0105](../decisions/0105-release-plan-of-27-december.md), and markers in blocks (7.21), which it copies where it can

## 1. What a learner does

1. In the scene view they press **Add a track**, and choose a shape: **Straight line**, **Circle**, **Oval** or **Figure of eight**.
2. It appears on the ground where they're looking. They drag its points to change it, or use the buttons and boxes in the set-up panel.
3. In Blocks or Tiles they add **go along {track}** to the train.
4. In Rehearse the train goes to the start of the track, and round it once.

The shape comes with rails or as a hidden line, whichever they choose. With rails, a circle or an oval has bends of 19 m and a figure of eight about 17 m, so a train from Backstage fits it. A hidden line starts at 3 m. Either is placed with its nearest side where they're looking. A handle makes the whole track bigger or smaller, and the rails stay the same distance apart.

Starting from a finished shape means nobody has to draw a railway point by point, and it's the same by mouse, touch and keyboard.

## 2. What a track is

- **2 to 64 points, open or looped.** A loop needs at least 3. Each point has a place and, if wanted, a direction. The studio keeps neighbouring points at least 10 cm apart.
- **The curve goes through every point.** At a point without a direction, it takes the direction of the circle through that point and its two neighbours. Tried on 28 Dec: four points make a circle 5 m in radius true to 1.4 mm. Two points with directions follow Alice's 19 m curve to 0.1 mm.
- **It can go up and down hills, but never straight up or upside down.** The steepest slope in the studio is 45 degrees, measured on the curve. A point dragged past that stops there.
- **Its height is worked out apart from its bends,** by how far along it is as seen from above. As one curve through space, a climbing hairpin came out at 81 degrees though its points rose at only 17. Worked out apart, it's 12. Of 3,000 random tracks with straight slopes of up to 45 degrees, the steepest came to 56 (28 Dec).
- **A scene has up to 8 tracks, of 2,000 m together.** That's measured in straight lines from point to point.
- **A program can't change it** while the film plays.
- **It has rails, or it's a hidden line.** Rails come with sleepers, and with posts under any part more than 30 cm off the ground. They're 2.02 m apart to begin with, which fits Alice's trains (S4), and can be from 0.1 to 5 m, for a toy train or a very big one. The sleepers and posts grow and shrink with them. A hidden line is for a path through a wood or a camera's move: it shows in the scene view while editing, and never in the film.

## 3. Go along a track

`goAlong(track)` is on everything that can move and turn, the camera included.

| Detail | What it takes | If it's left out |
|---|---|---|
| `speed` | metres a second, above zero | a person's or animal's own walk; 2 m a second for anything else |
| `duration` | seconds | worked out from the speed |
| `trackDirection` | `forwards` or `backwards` along the track, a new `TrackDirection` (S6). Not `direction`, as every block's details share one list | forwards |
| `laps` | a number above zero | 1 |
| `faceAlong` | yes or no | yes |

- **Speed or duration, never both.** The catalogue says so on the detail (`notWith: 'duration'`, S6), so every editor offers one or the other, and the program check refuses both.
- **Laps** are for a loop, and can be a part, such as 0.5. On an open track the block always goes once, to the end. The automatic check says so if laps are given, as only it sees the set-up, where the points are.
- **A light can go along a track too,** as it can move and turn. A marker can't, as before.
- **The speed is steady** from start to finish. `animationStyle` can make it start and end gently.
- **Its length is known before it plays.** The stage answers `naturalDuration`, as it does for a walk, so a scene's length and Rehearse's timing need nothing new.

### Getting to the track (the open point in spec 22)

**It travels there first** (agreed with S1, 28 Dec).

- **If it's already on the track,** within 10 cm, it carries on from where it is. So two blocks of half a lap make a whole one, and a "go along" inside a loop has no jolt between laps.
- **If it isn't,** it goes to the start in a straight line, at the same speed, turning as it goes, and arrives facing along the track. Going backwards, it goes to the end instead.
- **The way there is part of the block.** At a set speed, it adds to the time. With a set duration, the whole block, the way there included, takes that long.
- **It goes in a straight run, not round things,** as "move to" does.

**Why not a jump:** a train that vanishes and appears elsewhere looks like a fault, and a learner can't tell why. Travelling shows where the track starts. Somebody who does want a jump can put a "move to" of no length before it.

**On an open track in a loop,** the train would travel back to the start each time, through the scenery. The guide's answer is a looped track, or two blocks: forwards, then backwards.

### How each thing sits on it

- **A vehicle or any other thing** stands on top of the rails, or on the line if there are none. It follows at two points, 35% of its length in front of the middle of its box and behind, so its nose doesn't swing off on a bend. The middle of the box, not its origin: an Alice engine's origin is 2.5 m behind its middle (S4). It tips with the slope.
- **People and animals on foot** stay upright, turn along the track, and walk with their own steps, at the block's speed.
- **Backwards,** a train that's on the track backs up, as a real one does. A person or an animal turns round and walks forwards.
- **Birds and fish** are level along the line, and tip with a slope. Birds beat their wings, as they do on any move through the air.
- **The camera** keeps the height above the track that it had when the block began, or it would film from the ground. It's level from side to side, and looks along the track unless `faceAlong` is no. Then it keeps looking the way it was.
- **`faceAlong` no** keeps anything facing as it was, for a crab or a boat that drifts.
- **Riders** need nothing new: "ride on" and the follow shot already work on something that moves.
- **Something moved by another block at the same time** does both, as with "move" today.

## 4. In the film's file (S4)

- `SceneSetup` gains `tracks`, a list, left out when there are none. Each has an `id`, its `points` (`position`, and `heading` in turns if it has one), `looped`, and `rails`, `{ gauge }` in metres, left out for a hidden line.
- **Each track is a field of the scene,** of type `Track`, with no starting value, as a marker is. So renaming, undo and "where is this used" come with it.
- **It only adds,** so it needs no change to older films. It shares format 1.21.0 (S4).
- **The file check refuses** only what can't be drawn, so that a rounding slip in the studio never makes a film "damaged" (S4): fewer than 2 points (3 for a loop) or more than 64; neighbours under 1 cm apart; a straight slope between them over 60 degrees; more than 8 tracks, or 2,000 m in all; a gauge outside 0.1 to 5 m; a number that isn't one; or two tracks with one name. For a loop, the last point and the first are neighbours too.
- **A track with no field, or a field with no track,** is refused too.

## 5. The blocks (S6)

- **`Track` is a class of its own,** with no parent (in `PART_CLASSES`, S6), not something that can move or turn, so no block runs on it and none can go to it. Markers needed a list of what they can't do (spec 02, section 2a). A track starts without that.
- **`goAlong` is its only use in this release,** with a new command of the same name. The words are D's (28 Dec): "{this} go along {track}". "Follow" is left to the camera's follow shot, which follows a character.
- **"Track" is the word learners see** (D, 28 Dec). The app never uses it for sound, where they see Speech, Music and Sound FX. The teacher guide's one "three tracks" changes when this comes out.
- **A new track is named as a marker is:** `track1`, then `track2`.
- **The Alice import needs nothing,** as Alice has no such thing.
- **The detail is called `trackDirection`** in code, not `direction`, as every block's details share one list and `direction` already names an input of "move" and "turn".
- **The command** (`stage-commands.ts`):

  ```ts
  | (Timed & {
      readonly kind: 'goAlong';
      readonly track: ObjectId;
      /** Metres a second; absent, its own walk, or 2 for anything that has none. */
      readonly speed?: number;
      readonly backwards?: boolean;
      /** Absent, 1. */
      readonly laps?: number;
      /** Absent, it does. */
      readonly faceAlong?: boolean;
    })
  ```

  With a `duration`, the block sends that. Without one, it asks `naturalDuration`, as "walk to" does, and the answer includes the way to the track. Its `style` is `beginAndEndAbruptly` unless `animationStyle` is given.
- **Laps on an open track** aren't refused by the program check, as a program doesn't say whether a track is looped. The check that sees the set-up says it (`packages/check`), once `SceneSetup.tracks` is in.

## 6. Editing it (S5, with the stage's part from S3)

**On the picture**
- Each point of the chosen track has a handle, at least 44 px across to touch. On a small track they overlap: a press chooses the nearest one, and the chosen one stays on top (S5). Dragging it moves the point along the ground. With Shift it goes up and down, as an object does.
- A press on the line itself chooses the track. Dragging the line moves the whole of it.
- A small plus half-way between two points adds one there when pressed.

**In the set-up panel,** where everything can be done by keyboard alone
- **The track:** its name, **Loop**, **Show the rails** and how far apart they are, its size, and **Remove**.
- **Its points,** as a list: "Point 3 of 8". For the chosen one: across, along and height in metres, **Direction**, with **Automatic** (worked out from the line) as the first choice, **Add a point after this**, **Put on the ground** and **Remove this point**.
- **Six buttons and the arrow keys** move the chosen point 10 cm, or 1 m with Shift, as in the Move things strip (spec 23). The buttons are for a tablet with no keyboard, and for a Chromebook's screen reader, which keeps the arrow keys (S5).
- **Each change is one step of undo,** and a drag is one step. Each is said to a screen reader.
- **Remove** says which blocks use the track, as it does for a marker.

**As built (30 Dec, S5):** the panel is `TrackPanel`, and its changes are in `apps/studio/src/production/tracks.ts`. **What to change** offers "The whole track" first, then each point; the buttons, the arrow keys, and Page Up and Page Down move whichever is chosen. Holding a button repeats its small step, and **Big steps** makes each press 1 m. **Length (m)** makes the whole track bigger or smaller. **Direction** is **Automatic** or **My own**, which starts from what it already is. A move that meets a limit goes as far as it can. A point added or taken out, a direction or a loop that would break one is refused. The panel says which limit it was, on the screen as well as to a screen reader. A point goes no further than 500 m from the middle of the scene, 50 m up or 10 m down. The stage's own drag has no edges, so the panel puts them on when a drag ends (`keptDrag`): 500 m out, 50 m up and 10 m down, on the picture and in the film.

**What the stage offers S5:** `EditTarget` gains a track, with a point if one is chosen; `pick` and `onTap` report them, and `onTrack` reports a drag or a pressed plus, with the whole track and the limit that stopped it; `setTrack(id, track)` changes one without reloading; and the four starting shapes come from one shared function, so both the studio and the kit can use it.

**Beside the curve, as plain functions** (S5), so that a number typed and a point dragged obey the same rules:
- **Move a point as far as it can go.** Given a track, a point and the place wanted, it gives back the track, and which limit stopped it, if one did: the slope, the 10 cm or the 2,000 m. The panel says that aloud.
- **The direction worked out at a point,** so that changing "worked out" to a number starts from what it already is.
- **A point half-way to the next one, on the curve,** for **Add a point after this** and the plus on the picture.
- **Turn a point, take one out, or join the ends into a loop:** all of it, or none if it would break a limit. Adding a point can make a track too steep too, so it's refused then (S5 found it).
- **The whole track made bigger or smaller,** with the rails as far apart as before, and its length in metres.

## 7. On the stage (S3)

- **The curve is our own code,** without Babylon.js, so the test stage and the real one can't differ. It measures its length once, and finds the place for a distance along it. The same distance always gives the same place, so exports match.
- **The rails are one mesh,** built again only when the track changes. They cast and take shadows: those on the ground as far as 25 m from the camera, so that a long railway doesn't make a person's shadow soft, and a raised part as far as anything else (60 m). A person walks over them, and never round them.
- **Sleepers have clear gaps between them** (the owner's rule, 28 Dec). They're half a gauge apart, and a quarter of that is wood: for Alice's trains, 25 cm of wood, then a gap of 75 cm.
- **The gaps still show on a bend.** Sleepers come closer together at their inner ends there. Where that would leave a gap of less than twice a sleeper's width, they're set further apart. They're also further apart if a scene would have more than 4,000.
- **The owner sees a picture of a straight and a bend** before the rails are merged.
- **Alice's trains** (S4's measurements, 28 Dec): the rails of the track pieces are 2.02 m apart, and the wheels of the cars and engines fit. An engine's big front wheels hang just outside. `polypizza/Transport/steam-train` has rails of its own built in, so it doesn't suit drawn ones.
- **A long engine leaves the line in the middle of a bend:** by 0.3 m on a 19 m bend, and 1.1 m on a 5 m one (S4).

## 8. Tests

- Points on a circle give a circle, by the numbers in section 2. Distance along the curve is steady to 1 mm.
- The same film gives the same places on both stages, played or jumped to in any order.
- A second block carries on where the first stopped. Something elsewhere travels there first, and the block's length includes it.
- The gap between sleepers is at least twice a sleeper's width everywhere, measured at the inner ends on the tightest bend a train fits.
- The two points of a long engine stay on the line through the tightest bend it fits.
- A person's feet don't slide.
- By keyboard alone: add an oval, add a point, raise it, turn the rails off, undo it all.
- **In a browser:** a train goes round with a passenger and a camera on board, and two exports are the same.
- **On the reference Chromebook and iPad:** 30 frames a second on `low`, with a 200 m track.

## 9. Hours

Each session's own working time. S4's are S4's own. The rest are S3's estimates, for each session to correct.

| Session | Work | Hours |
|---|---|---|
| S3 | The curve and its length | 1.5 |
| S3 | `goAlong` on both stages: two points, slopes, the camera, getting there | 3 |
| S3 | Walking and flying along it | 1.5 |
| S3 | Rails, sleepers and posts | 1.5 |
| S3 | Choosing and dragging points in the scene view | 2.5 |
| S3 | Timing, exports and pictures | 1 |
| S5 | The panel, the list of points, Add a track | 5 |
| S6 | The type, the block, Tiles and the check | 2 |
| S4 | The format and its check (S4's own figure) | 1.5 |
| S4 | An open car, with seats for two (S4's own figure) | 1 |
| S2 | Handing the tracks to the stage; steps through a run | 0.5 |
| S7, D | The catalogue and rows; the words, Learn and the notes | 2 |
| | **All** | **23** |

S3's part is 11 hours. The estimate of 8 given to S1 earlier the same day left out the walking, the posts and the timing.

**The order:** the format and the type first (S4 and S6). Then S3's curve and `goAlong`, which can be tried without any editing. Then S3's dragging and S5's panel side by side. The Chromebook and iPad come last.

## 10. Left for later

Stopping a train part-way, such as by a press, linked carriages, stations, banked bends, speeding up downhill, points that choose the route, and snapping to the ends of Alice's track pieces (spec 22, section 4).

## 11. Settled by S1, 28 Dec 2026

1. **It travels to the start first** (section 3).
2. **45 degrees is the steepest in the studio,** to be tried with a rollercoaster. The file check allows 60 (S4).
3. **Things go at 2 m a second** unless told otherwise. A camera on a fast track can make some people feel sick, so the teacher guide says to keep it slow (D).
4. **Nothing stops a train part-way** in this release. A level crossing game can use short blocks.
