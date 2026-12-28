# 24 Tracks

- **Covers:** 27.3, tracks for trains, rides and cameras. It gives the detail of [spec 22](22-games-and-rides.md), section 4
- **Status:** draft design, 28 Dec 2026, not built. S3 leads, with S4, S5, S6 and S2
- **Relies on:** decisions [0098](../decisions/0098-games-and-rides.md) and [0105](../decisions/0105-release-plan-of-27-december.md), and markers in blocks (7.21), which it copies where it can

## 1. What a learner does

1. In the scene view they press **Add a track**, and choose a shape: **Straight line**, **Circle**, **Oval** or **Figure of eight**.
2. It appears on the ground where they're looking. They drag its points to change it, or use the buttons and boxes in the set-up panel.
3. In Blocks or Tiles they add **go along {track}** to the train.
4. In Rehearse the train goes to the start of the track, and round it once.

Starting from a finished shape means nobody has to draw a railway point by point, and it's the same by mouse, touch and keyboard.

## 2. What a track is

- **2 to 64 points, open or looped.** A loop needs at least 3. Each point has a place and, if wanted, a direction. Points next to each other are at least 10 cm apart.
- **The curve goes through every point.** At a point without a direction, it takes the direction of the circle through that point and its two neighbours. Tried on 28 Dec: four points make a circle 5 m in radius true to 1.4 mm. Two points with directions follow Alice's 19 m curve to 0.1 mm.
- **It can go up and down hills, but never straight up or upside down.** The steepest slope is 45 degrees. A point dragged past that stops there.
- **A program can't change it** while the film plays.
- **It has rails, or it's a hidden line.** Rails come with sleepers, and with posts under any part more than 30 cm off the ground. A hidden line is for a path through a wood or a camera's move: it shows in the scene view while editing, and never in the film.

## 3. Go along a track

`goAlong(track)` is on everything that can move and turn, the camera included.

| Detail | What it takes | If it's left out |
|---|---|---|
| `speed` | metres a second, above zero | a person's or animal's own walk; 2 m a second for anything else |
| `duration` | seconds | worked out from the speed |
| `direction` | forwards or backwards along the track | forwards |
| `laps` | a number above zero | 1 |
| `faceAlong` | yes or no | yes |

- **Speed or duration, never both.** The editors offer one or the other, and the program check refuses both.
- **Laps** are for a loop, and can be a part, such as 0.5. On an open track the block always goes once, to the end, and the check says so if laps are given.
- **The speed is steady** from start to finish. `animationStyle` can make it start and end gently.
- **Its length is known before it plays.** The stage answers `naturalDuration`, as it does for a walk, so a scene's length and Rehearse's timing need nothing new.

### Getting to the track (the open point in spec 22)

**It travels there first.** S1 leans the same way.

- **If it's already on the track,** within 10 cm, it carries on from where it is. So two blocks of half a lap make a whole one, and a "go along" inside a loop has no jolt between laps.
- **If it isn't,** it goes to the start in a smooth curve, at the same speed, and arrives facing along the track. Going backwards, it goes to the end instead.
- **The way there is part of the block.** At a set speed, it adds to the time. With a set duration, the whole block, the way there included, takes that long.
- **It goes in a straight run, not round things,** as "move to" does.

**Why not a jump:** a train that vanishes and appears elsewhere looks like a fault, and a learner can't tell why. Travelling shows where the track starts. Somebody who does want a jump can put a "move to" of no length before it.

**On an open track in a loop,** the train would travel back to the start each time, through the scenery. The guide's answer is a looped track, or two blocks: forwards, then backwards.

### How each thing sits on it

- **A vehicle or any other thing** stands on top of the rails, or on the line if there are none. It follows at two points, 35% of its length in front of its middle and behind, so its nose doesn't swing off on a bend. It tips with the slope.
- **People and animals on foot** stay upright, turn along the track, and walk with their own steps, at the block's speed.
- **Birds and fish** are level along the line, and tip with a slope. Birds beat their wings, as they do on any move through the air.
- **The camera** keeps the height above the track that it had when the block began, or it would film from the ground. It's level from side to side, and looks along the track unless `faceAlong` is no. Then it keeps looking the way it was.
- **`faceAlong` no** keeps anything facing as it was, for a crab or a boat that drifts.
- **Riders** need nothing new: "ride on" and the follow shot already work on something that moves.
- **Something moved by another block at the same time** does both, as with "move" today.

## 4. In the film's file (S4)

- `SceneSetup` gains `tracks`, a list, left out when there are none. Each has an `id`, its `points` (`position`, and `heading` in turns if it has one), `looped`, and `rails`.
- **Each track is a field of the scene,** of type `Track`, with no starting value, as a marker is. So renaming, undo and "where is this used" come with it.
- **It only adds,** so it needs no change to older films. S4 gives the number.
- **The file check refuses** too few or too many points, two together, a slope over 45 degrees, a number that isn't one, or two tracks with one name.

## 5. The blocks (S6)

- **`Track` is a class of its own,** not something that can move or turn, so no block runs on it and none can go to it. Markers needed a list of what they can't do (spec 02, section 2a). A track starts without that.
- **`goAlong` is its only use in this release,** with a new command of the same name. The words are D's (28 Dec): "{this} go along {track}". "Follow" is left to the camera's follow shot, which follows a character.
- **"Track" is the word learners see** (D, 28 Dec). The app never uses it for sound, where they see Speech, Music and Sound FX. The teacher guide's one "three tracks" changes when this comes out.
- **A new track is named as a marker is:** `track1`, then `track2`.
- **The Alice import needs nothing,** as Alice has no such thing.

## 6. Editing it (S5, with the stage's part from S3)

**On the picture**
- Each point of the chosen track has a handle, at least 44 px across to touch. Dragging it moves the point along the ground. With Shift it goes up and down, as an object does.
- A press on the line itself chooses the track. Dragging the line moves the whole of it.
- A small plus half-way between two points adds one there when pressed.

**In the set-up panel,** where everything can be done by keyboard alone
- **The track:** its name, **Loop**, **Show the rails**, and **Remove**.
- **Its points,** as a list: "Point 3 of 8". For the chosen one: across, along and height in metres, **Direction**, with "worked out" as the first choice, **Add a point after this**, **Put on the ground** and **Remove this point**.
- **The arrow keys** move the chosen point 10 cm, or 1 m with Shift, as in the Move things strip (spec 23).
- **Each change is one step of undo,** and a drag is one step. Each is said to a screen reader.
- **Remove** says which blocks use the track, as it does for a marker.

**What the stage offers S5:** `EditTarget` gains a track, with a point if one is chosen; `pick`, `onTap` and `onEdit` report them; `setTrack(id, track)` changes one without reloading; and the four starting shapes come from one shared function, so both the studio and the kit can use it.

## 7. On the stage (S3)

- **The curve is our own code,** without Babylon.js, so the test stage and the real one can't differ. It measures its length once, and finds the place for a distance along it. The same distance always gives the same place, so exports match.
- **The rails are one mesh,** built again only when the track changes. They cast and take shadows. A person walks over them, and never round them.
- **The gauge** should fit Alice's engines and cars. S4 measures it.

## 8. Tests

- Points on a circle give a circle, by the numbers in section 2. Distance along the curve is steady to 1 mm.
- The same film gives the same places on both stages, played or jumped to in any order.
- A second block carries on where the first stopped. Something elsewhere travels there first, and the block's length includes it.
- The two points of a long engine stay on the line through the tightest bend it fits.
- A person's feet don't slide.
- By keyboard alone: add an oval, add a point, raise it, turn the rails off, undo it all.
- **In a browser:** a train goes round with a passenger and a camera on board, and two exports are the same.
- **On the reference Chromebook and iPad:** 30 frames a second on `low`, with a 200 m track.

## 9. Hours

Each session's own working time. All are S3's estimates, and the other sessions' are for each of them to correct.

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
| S4 | The format and its check; the trains and their gauge | 1.5 |
| S2 | Handing the tracks to the stage; steps through a run | 0.5 |
| S7, D | The catalogue and rows; the words, Learn and the notes | 2 |
| | **All** | **22** |

S3's part is 11 hours. The estimate of 8 given to S1 earlier the same day left out the walking, the posts and the timing.

**The order:** the format and the type first (S4 and S6). Then S3's curve and `goAlong`, which can be tried without any editing. Then S3's dragging and S5's panel side by side. The Chromebook and iPad come last.

## 10. Left for later

Linked carriages, stations, banked bends, speeding up downhill, points that choose the route, and snapping to the ends of Alice's track pieces (spec 22, section 4).

## 11. To settle

1. **How steep:** 45 degrees is S3's choice, to be tried with a rollercoaster (S4).
2. **The starting speed for things,** 2 m a second. Spec 22 asks for a gentle one, because of cameras on board.
3. **Whether anybody can stop a train,** such as by a press. Nothing stops a block part-way today, so a level crossing game would use short blocks. S2 and S6 to say if games need more.
