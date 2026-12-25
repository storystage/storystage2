# 22 Games and rides

- **Covers:** variables for the whole film, progress saved on the device, tracks, on-screen and gamepad controls, the tilt trial, and the question blocks
- **Work package:** WP27
- **Owner:** S1 (this draft); S2 (27.1, 27.6), S3 (27.3), S5 (27.4), S8 (27.2, 27.5) for the sections they lead
- **Status:** first draft, 25 Dec 2026. It holds what the owner has decided and what each part must do. Each lead finishes their section, and its contract, before any code. Nothing is built until the pilot has started (0098)

## 0. Decisions this spec relies on

- [0098](../decisions/0098-games-and-rides.md): what is in, and when.
- [0099](../decisions/0099-saved-progress.md): what may be saved, for how long, and the school's switch.
- [0100](../decisions/0100-question-blocks-hidden.md): the question blocks are hidden until 27.6.
- [0101](../decisions/0101-safety-in-games.md): the rule on leaderboards and rewards, and the guidance for rides.
- [0097](../decisions/0097-scene-lengths-and-film-kind.md): films are linear or interactive.
- [0065](../decisions/0065-pupil-work-between-lessons.md): pupil folders.

## 1. Rules for every part

1. **Games are interactive films.** In a linear film, nothing here is offered except variables and tracks.
2. **An export has no player.** It gives the same film every time: variables begin at their start values, and saved progress is never read.
3. **Both editors, by keyboard alone.** Everything can be built in Blocks and in Tiles.
4. **Every way to play has another.** Nothing needs a drag, a hold, a tilt or a gamepad.
5. **Films already made don't change.**
6. **`low` holds 30 frames a second** on the reference Chromebook and iPad.
7. **Two releases of the Story API, not five** (S6), as each one moves the format, the Prompter's catalogue and S8's pins: film variables with the questions, then the rest.

## 2. Variables for the whole film (27.1, S2)

Today nothing carries over between scenes (spec 03, section 3.1; spec 18, section 3.1).

- **A film variable belongs to the film,** beside the scene variables of 7.18. Any scene reads it and sets it.
- **It begins at its start value** each time the film is played from the beginning.
- **Rehearse plays one scene,** so the maker can choose the values to try that scene with. Those are never saved in the film as its start values.
- **Changes needed:** the program (spec 01), where a variable belongs to a scene, an object or a method today (S6), and the format (spec 03), with a new version, so an older app opens a newer film to look at only. Film variables are an addition, so older films have none and nothing in them changes (S4).
- **Most of the work is in playing.** The rehearsal, the check, the Screening room and the export each start a fresh worker for each scene (S4), so each must hand the values on to the next. They go in with the scene and come back when it ends, whichever way it ends, which changes the runtime's messages (S2).
- **It follows 10.12,** as both change the format.

**To settle:**
- which types a film variable can hold. S2 and S4 suggest numbers, text, and yes or no, but not objects, as those belong to a scene. So an item someone is carrying is a yes or no, or a word;
- what going back to an earlier scene does. S4 suggests that the values return to what they were when that scene began; S2 suggests that they're kept, and only playing from the beginning resets them;
- what the Screening room does when play begins part-way through. S2 suggests the start values;
- which values the automatic check uses, as it plays each scene by itself. S2 suggests the ones that the measuring of the whole film gives, so that the check and the finished film agree.

## 3. Progress saved on the device (27.2, S8)

| Saved | Not saved |
| --- | --- |
| The scene reached | Words someone typed |
| Film variables that are numbers, or yes or no | Any other text |
| Choices from a list the maker wrote | Anything about who is playing |
| In a trail: finished stops, quiz answers and scores | Where the visitor is |

- **Opening a film with saved progress** asks "Carry on" or "Start again" before it shows any of that progress, with neither choice pushed over the other (D). "Start again" clears it, and stays easy to reach while playing.
- **It's kept** until "Start again", or until the film or trail is removed. There's no time limit.
- **Where:** on the device, apart from the `.storystage` file, inside the pupil's folder in the apps. The Player and the browser version have no pupil folders.
- **It's checked before it's used,** as any file is (spec 15). If the film has changed so that it no longer fits, play starts again and says so in plain words.
- **It's never** in a shared copy, an export, a diagnostic bundle or a request to the Prompter.
- **A school can switch it off** (a new key in spec 05). A game then starts from the beginning each time, and says so.
- **The browser version** says that the browser may clear saved progress. No words on screen promise that it's safe.
- **Teachers can't see it.** The teacher notes say so, so nobody uses a quiz as an assessment.
- **A choice from a list can still be personal,** if a maker asks about the player ("Do you have a disability?"). A line beside the blocks and one in the teacher notes say not to ask about the player themselves (D).

**How it's stored (S8's proposal, 25 Dec 2026):**
- **One small file for each film,** `progress.json`, in the film's folder in the app's own storage. It goes to the bin and comes back with the film, and "Collect" doesn't carry it. Autosave removes any file there that it doesn't know (`tidy` in `class-folders.ts`), so this one needs an exemption and a test.
- **The Player** has one store for the device.
- **When:** at a change of scene or a finished stop, not each time a number changes, and only in a real play, never in Rehearse. A failed save never stops the film.
- **A choice is saved as its place in the maker's list,** never as its words. Nothing worked out from a typed answer is saved either. The runtime holds to that, as the storage can't tell.
- **A fingerprint of the film** is saved with it. If the film has changed, play starts again and says so.
- **The school's switch is `progress.save`:** on with no policy, off if the policy can't be read. A file that a learner made can turn it off but not on. A misspelt `progress.` key also means off. A school sets it for the Player separately, as that's another app.
- **While it's off,** nothing is read or written.

**The threats it must meet,** as rows for spec 15 (S8):

| Threat | Control |
| --- | --- |
| A pupil sees another's answers or scores | Kept in the pupil's own folder. On a shared desktop login, the risk accepted in spec 15 applies |
| A changed or damaged file breaks the film | A size limit and a strict shape; only scenes, variables and choices the film has; otherwise start again. A pupil can still edit their own score, so scores are never evidence for marking |
| Typed words or names get in | The file has no place for text, checked on writing and on reading |
| It leaves the device | Never in the film's file, an export, "Collect", a study log, the Prompter's data or the diagnostic bundle, with a test for each |
| It fills the disk or slows play | One small file for each film, and limited writes |
| Saving goes on after the school turns it off | The policy is checked at each read and write |
| It outlives the film | Removed with the film when the bin is emptied, and at once by "Start again" |

**To settle:**
- **for the owner, with the DPIA:** whether a school's own "off" also deletes what's already saved. D and S1 suggest that it does, and says so. A policy that can't be read must never delete anything (S8);
- whether a film edited since should always start again, or only when the saved progress no longer fits;
- whether a text variable set only by the maker's own blocks counts as a choice.

## 4. Tracks (27.3, S3)

- **A track is a line through several points,** open or looped. It's drawn and edited in the scene view, by pointer and by keyboard. It's part of the scene's set-up, as markers are, and a program can't change it while the film plays.
- **It's stored as a path:** its points, each with a height and, if wanted, a direction. The stage draws the rails and sleepers along it, so hills need no sloped models (S4). It has no upside-down loops.
- **A "follow the track" block** works on anything that moves, the camera included. It takes a speed or a time, never both; a direction; and whether to face along the track.
- **Laps are a number.** A block that never ended would stop the scene being timed (S3). For "forever", the block goes inside a loop, with no jolt between laps.
- **The speed is steady,** with no slowing at each point unless asked. The block's length is known before it plays, so scene lengths still work (10.11).
- **Long vehicles follow the line at two points,** front and back, or an engine's nose would swing off the rails on a bend (S3). A train rides on top of the rails and tips with a slope; a walking person stays upright.
- **Passengers and a chase camera** use what's there: "ride on" and the follow shot. A ride starts at a gentle speed, as a camera on board can make some people feel sick.
- **An export draws it the same every time,** and the fake stage keeps step with the real one. Both use StoryStage's own curve code, not Babylon.js's `Path3D`, as `timeline.ts` and the fake stage don't use Babylon.js (S3).
- **A camera's ride belongs in the set-up too.** Today a set-up can't hold one, so it takes a "set vehicle" block (S6).
- **Models (S4):** Alice's train engines, cars, station and trestle track pieces come with the next Backstage. A looped railway needs no more. A simple rollercoaster has no slopes, banked bends or open car yet; the stage draws the first two, and S4 makes the car.
- **Lining up with Alice's pieces:** the straight is 10 m long and the curves have a radius of about 19 m, measured by S3 and S4. A drawn track can match them if its points hold a direction.

**Later steps, not in 27.3,** with S3's estimates: linked carriages (1 week), stations (0.5), banked turns (1), speeding up downhill (1, worked out from the track's height, without physics), points that choose the route (1.5), and snapping to the ends of Alice's pieces (0.5, mostly S5's).

**To settle:** whether something that isn't at the track's start jumps there or travels there first.

## 5. Controls (27.4, S5)

- **An on-screen joystick and up to two buttons,** shown only when a scene uses them.
- **One set of control events,** so the same program works by keyboard, touch and gamepad.
- **Access:** reachable by keyboard, named for screen readers, with targets large enough for WCAG 2.2 AA, and a way to play without holding or dragging, such as one press to go and one to stop.

- **The way to play without holding is designed first,** as ordinary buttons on the screen, not only keys: a screen reader keeps the arrow keys for itself while reading (S5). The joystick is added to that.
- **It's tried** on a real iPad, the reference Chromebook and a real gamepad.

**To settle:**
- what a film does that uses both kinds of event. The key events we have stay, as films and Alice worlds use them, so control events are added beside them (S6). "Move with the arrow keys" moves a fixed step for each press;
- which touches belong to the joystick, in a scene that also uses clicks and drags;
- who adds the same controls to the StoryStage Player (WP25), where a game shared outside school is played. No estimate counts that yet.

## 6. The tilt trial (27.5, S8)

It runs after 27.4, on an iPad, an iPhone and an Android phone, in the browser and in the apps.

- **It uses** the browser's own orientation events. On iOS these need permission, given after a tap. S8 read Apple's page for the web view's own permission request (iOS and iPadOS 15) and expects Apple's prompt to appear without a plugin, but hasn't tested it. A small native plugin is the fallback.
- **It finds out** whether the prompt comes back every session, whether the app needs a line saying why it uses motion, and whether Android's web view gives tilt at the app's own address.
- **The iPhone** is tested in Safari, then in the Player, as StoryStage itself isn't planned for iPhones. The half in the apps needs the reference iPad (#6), an iPhone and the finished Apple account.
- **It needs** a "set level" button, smoothing, a sensitivity setting and care when the screen turns.
- **Off in AR,** where moving the device already moves the view.
- **It passes if** a learner can steer round a simple course on all three devices, and refusing permission leaves a touch control that works.

## 7. The question blocks (27.6, S2)

"Ask yes or no", "ask for words", "ask for a number" and "ask for a whole number" stop the program until the player answers.

- The question box works by keyboard, touch and screen reader.
- In an export and in a linear film, nobody answers. The answer is then no, empty text or 0, and the maker is told before exporting.
- An answer in words can be used while playing and is never saved.
- They come back to both editors' menus when they work.

**To settle:**

- whether the scene's clock stops while a question is open, timers and speech included. S2 suggests that it does;
- whether these and the trails' `ask question` block (25.7, multiple choice) share one question box.

## 8. Safety

- StoryStage itself adds no leaderboards, streaks, reminders to come back or rewards for time spent. This rule is fixed.
- **Rides in AR** stay on the tabletop for now. S1 looks into it with the AR work, and the owner decides before rides are offered in AR.
- **Reduced motion:** a ride or a chase camera can offer a steady view where the device asks for reduced motion. The maker chooses. Today films play as normal whatever the device asks (spec 07, section 2).

## 9. Changes in other specs

Each of these specs except 01, 05, 07 and 20 has a "planned" note now. Each lead makes the full change with their contract, before the code.

| Spec | Change |
| --- | --- |
| 01, 03 | Film variables; tracks in a scene's set-up; new versions and migrations |
| 02 | The track block, the control events, the question blocks |
| 05 | The school's switch |
| 07 | "Carry on" and "Start again", drawing a track, the on-screen controls |
| 08 | What an export does with variables, controls and questions |
| 15 | Saved progress as something to check, with its threat rows |
| 18 | Film variables from scene to scene; control events; waiting for an answer |
| 20 | A trail's saved stops, quiz answers and scores |

## 10. Tests

| What must hold | Level |
| --- | --- |
| A three-scene treasure hunt keeps its score and items from scene to scene, and carries on after the app is closed and opened again | End to end |
| "Start again" clears it, and a second pupil's folder doesn't show it | End to end |
| The shared `.storystage` file, the export, the diagnostic bundle and the Prompter's request don't hold it | Unit |
| Words someone typed are never written to the device | Unit |
| Damaged or out-of-date progress starts the film again, with a message | Unit |
| A train goes round a looped track at a steady speed with a passenger and a camera on board, and two exports of it are the same | Browser |
| One program plays the same by keyboard, touch and gamepad | Browser |
| All of it can be built in Blocks and in Tiles by keyboard alone | End to end |
| The scene holds 30 frames a second at `low` on the reference Chromebook and iPad | By hand, on the devices |
