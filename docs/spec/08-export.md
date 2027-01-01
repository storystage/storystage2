# 08 Export and the Screening room

- **Covers:** Playing a production, the rough cut, compare, retake notes, export, captions, titles, credits
- **Work package:** WP11 (11.1 to 11.4; 11.6 is WP11c), and the driver Rehearse uses (WP6.4, WP7.4)
- **Owner:** S2 (S1 for the encoder, 11.3 and 11.5)
- **Status:** written for WP11b. The code it governs: `packages/playback`, `packages/screening`, and `packages/export` outside `encoder/`.

## 0. Decisions this spec relies on

- [0017 Export](../decisions/0017-export.md): MP4 export in the first release.
- [0067 Playback and Screening room packages](../decisions/0067-playback-and-screening-packages.md): where this code lives.
- [0049 Models in the production file](../decisions/0049-models-in-the-production-file.md): packed models carry their credits.
- [Spike 1.8](../decisions/spike-1.8-mp4.md): the encoder, WebCodecs first.
- `03-production-format.md` section 3.1: how a production plays, scene by scene (`packages/production`, `player.ts`).
- `07-ux.md` sections 1 and 7.4, and mock-ups 03 (the Screening room) and 09 (export).
- `18-runtime.md`: the runtime and its messages.

## 1. Playing a production (`packages/playback`)

The driver plays a production, or one scene, on the page. It joins three things it doesn't own:

- the **runtime** in a Web Worker (`serve`, spec 18);
- the **stage** (`Stage`, S3);
- the production's **player** (`ProductionPlayer`, S4), which decides what plays next.

The driver owns only the wiring. The rough cut, Rehearse (WP7.4) and the export all use it.

**One path, live or not.** The runtime always runs in fixed steps. Each frame (`frame(t)`, with `t` the film's time), the driver:

1. advances the runtime to the scene's time plus a lookahead of about 100 ms, and waits for its answer, so the runtime runs ahead of the picture (spike 1.4, rule 1);
2. seeks the stage to the scene's time;
3. gives the player the scene's time, `now(t)`, which it keeps calling after the runtime has finished, until the player says `end`.

The scene's time starts at 0 on each `load`. Live play calls `frame` every frame with a clock's time (`LiveClock`). The export, measuring and tests call it once per frame at a fixed rate. So pause and speed belong to the clock, and live play and the export take the same path.

Once the scene's code has stopped (a `stop`, a `sceneChange` or an `error`), the driver stops advancing the runtime, which would never answer. The picture and the player carry on alone, through a fade out or the rest of a crossfade, until the next scene loads.

**What the driver does with each runtime message.**

| Message | What the driver does |
|---|---|
| `commands` | Hands them to `stage.schedule`, then to the player |
| `ask` | Sends `stage.answer(query)` back to the runtime as `answer` |
| `watch` | Hands it to `stage.watch` |
| `highlight` | Tells its listeners the whole set of blocks running now (several, inside a do together), each time it changes. Rehearse passes them straight to the editor contract's `highlight(nodes, 'rehearse')` |
| `finished`, `sceneChange` | Passes them to the player, and tells its listeners |
| `error` | Passes it to the player, which stops. Tells its listeners, with the block, the code and the error in plain words (6.3), so the studio needs no table of its own |
| `stopped` | Ignores it |

**What it does with each player action.**

| Action | What the driver does |
|---|---|
| `load` | `stage.load(setup)` and schedules the action's commands. Then sends the runtime `load` and `start`, and starts the scene's clock at 0 |
| `stageCommands` | Hands them to `stage.schedule` |
| `crossfade` | Reported as an event. The `load` that follows passes its length to the stage (`stage.load(setup, { crossfade })`), which draws the old scene fading out over the new one |
| `stop` | Sends the runtime `stop` |
| `preload` | Hands the next scene's set-up to the stage's `preload` (S3), so a cut or crossfade doesn't wait. Not waited for; it never fails play |
| `next` | Ends a Rehearse run and tells its listeners "Next: <heading>" |
| `fault` | Tells its listeners. The player sends `end` straight after |
| `end` | Ends play, and tells its listeners once, however play ended. Its `fadeOut` is always empty: the player sends any fade first |

**Rules.**

- **One worker, scene after scene.** The driver reuses one runtime worker: a new `load` resets it (spec 18 section 3.1).
- **Chance** (spec 18 section 3.3). An interactive film with a random block has a new seed each time the Screening room plays it from the beginning, and is followed live. A jump, the check, Rehearse, measuring and the export keep the fixed seed, so two exports are the same, and playing a film never changes its export.
- **Questions to the viewer** (spec 18 section 3.2; spec 22 section 7). With `viewer: true`, in an interactive film, the driver stops the picture at a question's exact moment, however late the clock, and says so with `question`; the host holds its clock and what's heard there. `answer(id, value)` goes on from it, and counts as the viewer taking part (`viewer`). Meanwhile a click or a key does nothing, and nothing can be moved.
    - **`ScreeningPlayer` and `Rehearsal`** both have `state.question` and `answer(id, value)`, for one question box (S5). The film is still `playing` meanwhile: Pause, Stop and a jump work, and a question answered while paused goes on at Play. A film that asks is followed live, as one that waits for the viewer is.
    - **With nobody there,** in an export, a linear film, the check and measuring, each gets its empty answer. Running ahead does too, up to the time or the block it's going to. The export's window names each scene that asks.
    - **A run where something was asked** doesn't set how long the scene is now, nor when its music fades out: another answer may make it another length.
- **The film's own variables** (spec 18 section 3.1). The driver keeps what they hold from scene to scene, says it as each scene starts, and takes the values to begin with (`PlaybackOptions.variables`). The measured film has them for each scene, so:
    - **a jump in the Screening room** starts its scene with what the measured film had there, and shows what the export does;
    - **the check** plays a scene that uses them with what the film brings to it, by running through the scenes before it first (section 9.2);
    - **Rehearse** begins with the start values, or those the learner chose to try (`RehearsalOptions.variables`), which are never saved.
- **Only the current scene's messages.** After sending a `load`, the driver drops everything from the worker until that `load`'s `loaded` comes back. Messages from one worker arrive in order, so the old scene's leftovers can't reach the new one.
- **Stage events** (clicks, keys, collisions, proximity, view) go to the runtime as `event`, at the worker's present.
- **Things the viewer moves** (spec 23). The driver switches the stage's moves on (`stage.viewer.allow`) only for a run with a viewer (`PlaybackOptions.viewer`: Rehearse and the Screening room), while it plays. A pause, Stop, an error, the end and leaving switch them off, which lets go of what's held. A move counts as the viewer taking part, as a click does (`viewer`). The program hears only what something is dropped on.
- **Listeners.** Callers subscribe to the driver's events rather than asking it: running blocks, scene started, finished, next (with the next scene's heading, for the studio's own words around it), error, ended. Each subscription returns a function that stops it.
- **Its stage and worker.** The driver takes the stage it's given: Rehearse gives it the scene view's own. Disposing of it stops listening and ends the worker, for when the learner leaves the Production stage.
- **Controls (6.4):**
    - **Pause** and **speed** (½×, 1×, 2×) are the clock's: the driver isn't called while paused.
    - **Restart** starts a new driver, and with it a new player, with the same seed and the same first scene. Each scene's seed is the run's seed plus its start number, so a player that has already run would give different seeds.
    - **Stop** works from outside at any moment: the studio stops a rehearsal when the code changes. It reloads the scene's set-up, so the stage is exactly as it started, rather than undoing anything.
- **Fast-forward.** The driver plays in fixed steps without drawing, then carries on live. It goes:
    - **to a time,** for the rough cut's jumps within a scene;
    - **to a block,** for Rehearse's "Rehearse to here": it stops when the picture reaches the first moment that block is running. If the block never runs, it plays to the end and says so in its result (`reached: false`), so the studio can say "That block didn't run this time". Give the driver `trace: true` for this: it then finds the block at the moment it starts from the runtime's `ran`, even a block that starts and ends between frames, which the `running` snapshots miss.
- **Measuring.** A fixed-step run that draws nothing gives the timeline:
    - when each scene starts and how long it lasts;
    - when each block ran;
    - every `say`, `think` and speak line, for captions.

    The rough cut and the export start with one. A deterministic run (6.5) gives the same timeline every time.

    It's `measure` in `packages/playback`: the driver in fixed steps at 30 a second, with the runtime's `trace`, so a block's time is when it started, even one that starts and ends between frames (spec 18, section 1). A scene that waits on the viewer is measured with `viewerWait` of 0, so it ends after its last stage command and the run goes on; it's marked `waits`. A line a scene change cuts short is cut short in the timeline too. The run stops at the 10-minute cap, or at an error, which the timeline gives in plain words.

    **A game that never ends (S1, 30 Dec 2026):** the Screening room's measuring also stops, as `goesOn`, once a scene that waits for the viewer has gone on for a minute past its planned length (`waitsPast`). Ten minutes of a busy game could take longer than that to measure, before Play could be pressed. Such a film is played live, so only the bar is shorter: a note under it says that the film plays on, and that the scenes after it can't be jumped to. A saved place in one of those scenes still carries on there. An export, the credits' measuring and the automatic check leave `waitsPast` out, so they measure to the cap. Until the credits' measuring is done, the Export dialog takes such a film to be as long as a film can be.

**Rehearse (WP7.4)** is the driver with one scene, live, on the scene view's own stage, from the scene's set-up. A block that ends the scene (`goToScene`, `crossfade`, `fadeToBlack`) ends the rehearsal and says what would play next (spec 03 section 3.1, rule 9).

The worker's own file is `packages/runtime/src/worker.ts`: `serve(self, STORY_LIBRARY)`. The driver starts it with `new Worker(new URL(…), { type: 'module' })`.

**Planned for the bigger release after 0.1.2 (WP27, 0105, [spec 22](22-games-and-rides.md)), not built:** an export has no player, so film variables begin at their start values, and saved progress is never read.

## 2. The rough cut (11.1)

The Screening room's left column, as on screen 03, at the widths in `07-ux.md` section 1.2: a right column of 560, 544 or 420 pixels, and the player at 16:9 in what's left.

- **The player** fills the column at 16:9, with a label in its top corner: "Scene 2 · Frame 2.3". **Play** and **Pause** share one button.
    - **The button is Pause in the press itself** (`ScreeningState.starting`), though the film may not play yet: its scene has to start, its sounds be read, and its speak lines be made, which can take minutes each time the film is opened. Pressed again, it stops the film from starting. Lines being made go on, so the next Play waits less. Leaving the tab stops it too.
    - **While speak lines are made,** a note under the bar says that the film will start by itself, and, with more than two lines left, that it can take a few minutes, over a progress bar of how many are done. A wait of under 0.3 seconds shows neither.
    - **A jump meanwhile** is where the film then plays from.
- **While the film is measured,** a note says "Getting the film ready…" in place of the buttons and the bar. After 20 seconds a second line comes under it, which a screen reader reads by itself, once: "Still getting ready. This can take a few minutes if a film is long or has a lot in it." (D's words, 31 Dec 2026). A scene with hundreds of objects takes that long, and longer on a slow computer.
- **The bar under the player** is the whole film, from the measuring run:
    - one segment per scene, numbered in running order; each segment's name is its number and heading;
    - the time so far and the length, as "0:38 / 1:12".

    It's a slider, with `aria-valuetext` such as "0:38 of 1:12".
- **Jumping:** clicking a scene's segment or card plays from that scene's start. Clicking inside a segment fast-forwards to that point (section 1). Arrow keys on the bar move by 5 seconds, and Home and End go to the ends.
- **The running order strip** shows one card per scene: its number, heading, length and status. Dragging a card changes the running order, and so does the keyboard, in the Storyboard's own way (`07-ux.md` sections 1.3 and 6.4: the handle, Enter, the arrows, Enter). It's one undo step, through the production's session (WP8.2).
- **A scene that waits on the viewer** (`waitsForViewer`) has no fixed length. Its segment ends in a small "waits for the viewer" mark, and the time shows "1:12+".
    - **The film really waits there** (the owner's choice, 25 Dec 2026), as a viewer would find it. Measuring can't know how long the viewer takes or where a click leads, so in a film with such a scene the run on the stage leads, not the measuring run: the label, the captions, the voices, the music, the sounds and the studio's place all follow the picture, as they do in Rehearse (`LiveFilm`, in `packages/screening`). Before, only the picture waited, and the rest played on into the next scenes (S6's find).
    - **The bar holds** just before the end of the waiting scene's segment, and a note under it, scrolled into view, says the scene is waiting for the viewer, and whether for a click, a key, something to be moved (spec 23) or more than one of them (`viewerActs`; D's words). When the viewer's click or key leads to another scene, the bar goes to that scene's segment: the next one after this, or else its first. A scene the measured film never plays has no segment, so the bar stays where it was, and the label names the scene. At the film's end the bar is at its end.
    - **Lines and sounds a click starts** are captioned and heard. They stop where their scene ends, as the export's do.
    - **Paused, a click or a key does nothing,** here and in Rehearse (`Playback.paused`): it would show nothing until Play, then happen all at once. A key let go still counts, so one held while the film pauses isn't stuck down.
    - **Keys need no click on the picture first,** here and in Rehearse, as that click could set off the scene's own click block. While a scene that listens for keys plays, a letter, a number or an arrow pressed with the focus on the play buttons, or on nothing, goes to the picture (`useViewerKeys`). Space and Enter still work the button, so a scene whose code looks for one of those, or for any other key, needs the picture clicked first, and its note says to.
    - **Every other film, and so every linear one,** plays from the measuring run, as the points below say.
- **The current frame** is the frame linked to the block that ran most recently. If no block is linked, it's the frame whose planned length covers this moment, counting from the scene's start.
- **The place:** the studio shares one current scene and frame between its tabs. The Screening room is told it, and tells the studio when it changes, through a type of the same shape as the studio's (`{ scene, frame }`), since it can't import the studio.
- **Full screen** shows the player alone. Escape leaves it.
    - **Where the device gives no real full screen,** the player fills the app's own window instead (`full-screen.ts`). Android's web view, in the Google Play version, accepts the request and then drops it, so the player looks at what really happened, for half a second after full screen starts. A slow device can take longer to drop it, so while the window hasn't been as big as the screen, it looks for three seconds. Those seconds are counted in pictures drawn, a picture counting for a quarter of a second at most: a page held up, as when a stage starts, hears that full screen has gone only when it next draws, and a timer would run out first. A viewer who leaves real full screen after the first half-second goes back to the page. If the device hasn't answered after two seconds, the player fills the window, and turns down a full screen that comes later.
    - **To leave it:** the **Leave full screen** button in its top right corner, Escape, or Android's Back button. Back works because filling the window adds an entry to the page's history, which leaving takes away again. A slow page may take that step back after the viewer has filled the window again, so the new entry waits for it.
    - **The focus** goes to that button and comes back to **Full screen**. Everything behind the player is `inert`, except a screen reader's announcer. A dialog that opens meanwhile shows over the player, and Escape is then the dialog's.
    - **Keys** reach the film as they do beside the play buttons (`useViewerKeys`).
- **Music, background sounds and Sound FX** (decision 0076) play from the measuring run, as the export mixes them (section 4): S3's `LiveSounds` is given every scene from the one playing, at its measured start and length, then each sound the film played that isn't over yet, so one already playing is heard from part-way through. They play through the studio's one audio output, at the film's volumes, and the audio is first made in the Play press. Pause goes quiet; Play, and a jump while playing, give them again from where the picture is, so a sound effect goes on after a pause as it does in the film. Fast-forwarding plays nothing.
- **Speak lines** are voiced in the rough cut as the export voices them (the owner's choice of 29 Nov 2026): each one the measuring run spoke, at its start, with the sound the studio's line cache made for it (the export's `FilmVoices`), cut where the next starts or its scene ends (`speechParts`, shared with the export), with a 10 ms fade at a cut. `ScreeningSpeech` (in `packages/screening`) plays them on the Speech track of the same output. On the first Play the lines not made yet are made, as the export prepares them, so the first Play may wait while they are, and says so (above); a line with no sound is silent, with its caption. Pause, a jump and the film's end stop them over 10 ms; Play and a jump while playing say them again from where the picture is, one under way from part-way through, coming in over 10 ms. The music goes down under each line heard (`LiveSounds.speech`, with the lines' measured places), one under way included, so it dips where the exported film's does.
- **Captions** show under the picture while playing (section 6). They're always on in the Screening room (`CLAUDE.md` rule 7).
- **When the device loses its graphics,** the player says so, with **Show the film again** (`07-ux.md` section 7.2). The film comes back where it was, paused, without being measured again (`ScreeningPlayer.measured`). Play, or a jump along the bar, brings it back too. A film that waits, asks or goes by chance comes back at its beginning, as a jump into it doesn't know this viewer's answers. If it was part-way through, a line over the picture says so until Play (D's words). An automatic check that loses its graphics stops too, and says that it couldn't finish. A still for Compare is drawn again once they're back. An export has graphics of its own: if it loses them it stops, saves nothing and says so.
- **Errors** stop play. They show in plain words, the block's frame is marked, and **Fix on the Production stage** opens that block: the Screening room calls `onOpenProductionStage(node)` with the block, and the place if it changes, so the Code editor can open the block's method and put focus on it.

## 3. Compare and retake notes (11.2)

The right column, as on screen 03.

- **Compare with storyboard** shows two pictures side by side for the current frame, with arrows to step through frames:
    - **Your sketch:** the frame's layout, drawn as the Storyboard draws it.
    - **Film still:** the stage's picture (`Stage.picture`, 5.7) just before the frame ends (the owner, 25 Dec 2026). That's the moment the automatic check compares with the sketch (section 9), from the same spans, so the sketch, the still and the check agree. A scene's last frame ends with the scene's own blocks (`ownSpans`), as just after them there's a fade's black, or the next scene. The check looks a moment later, at the scene's end: by then nothing the script began is still moving.
- **No still is ever sent anywhere.** It's drawn on the device and thrown away. The Prompter never sees it (owner, 31 Oct 2026).
- **Retake notes:** each scene has a note, in the learner's own words, kept with the production on its storyboard card (`SceneCard.retakeNotes`, spec 03, S4's #231). It's typed, or dictated (decision 0060), and written through the production's session, so it has undo like everything else. Its length limit is spec 07's (section 6.9).
- **The automatic check** (11.6) sits under Compare. It's WP11c. Until then its panel says "Coming soon".
- **In code:** `Compare`, `RetakeNotes` and `CheckSoon` in `packages/screening`. The sketch is the studio's read-only `FramePicture` (S5), through `drawFrame`. The still comes from `ScreeningPlayer.still`: for a moment the scene on the stage has already played past, it's drawn without moving the film; for any other, the film plays there first, as the stage knows only what the blocks have done so far. Compare starts on the first frame and follows the frame playing until the learner chooses one with the arrows. **Following the film, it never moves it by itself** (`stillPlace`, `stillHere`). Where the film has stopped with the frame's moment behind it, the still is drawn from the stage as it is, once the film has rested for a fifth of a second, so moving quickly along the film draws only the last one. Anywhere else, as while the film plays or when the tab opens, a button in the still's place, **Show this frame's still**, does what the arrows do: it stops the film, moves it to the frame's moment and draws the still. Compare follows the film again once the learner moves along it. As the button goes, keyboard focus stays in the still's place, and a screen reader says when a still asked for, by the button or an arrow, is there. **No second stage is opened for a still**: in a film with heavy models it took a quarter to two-fifths more memory, too much for a small device. A still is never of another moment: the shown frame's own, once drawn, is kept. The one exception is a scene a click has changed, which has no such moment: its still is as the film is now, with the time under it. Play starts from the beginning of a frame chosen with the arrows, unless the learner has moved along the film since. A frame chosen before the film is ready, or before it changes, gets its still when the film is ready. While the film runs ahead to a moment the stage shown draws nothing (`hold`): at that speed a light or sky change could flash. Retake notes are for the frame compared's scene, written with `studio.commit` under one key per scene, so a run of typing is one undo step; they don't measure the film again, since only the program, the set-ups, the running order and the script change what plays.

## 4. Export for distribution (11.3)

**Export film** opens a dialog, as on screen 09.

- **Choices:**
    - **Title card:** on by default, with a byline the learner types, such as "A film by Willow Class".
    - **Captions on the picture:** on by default. The caption files (section 6) are always saved beside the film, either way. A film with no captions has neither: this choice isn't shown, the film is saved by itself, and the words say only that it's saved.
    - **Resolution:** 720p (the default), 1080p, or, in the Windows app only, 4K (3840 × 2160; decision 0103). **On an iPad or iPhone, 720p only** (`sizesOn`; the owner's decision of 1 January 2027 for iPads, until newer ones have been tried; S1 added iPhones, which nobody has tried). In Safari on the reference iPad, with StoryStage 0.1.4, a 1080p export seemed to crash the page and a 720p one worked: one try of each, and the cause isn't known. The dialog then says the size plainly, with no choice to make, and that a computer can make 1080p.
    - **File size:** an estimate from the length, title and credits included, and the resolution.
    - The choices are locked while exporting.
- **Progress** comes in three steps, as drawn: drawing every frame, adding captions and credits, and saving the MP4 file. A film with speak lines has a step before them, preparing the voices. A bar shows the time left. **Stop export** stops at once and keeps nothing. **Keep working** closes the dialog while the export goes on.
- **Frames.** The driver plays the production in fixed steps at 30 frames a second, on a second stage that's never shown. For each frame:
    - the stage draws (`renderFrame`);
    - the export adds the captions, and the title or credits where they fall;
    - S1's `exportMp4` encodes it.
- **Waiting for the scene.** Each new scene waits for its stage to be ready before its first frame (spike 1.4, rule 5).
- **Measuring first.** The export measures the film on the same hidden stage, with the export's own `viewerWait` (`VIEWER_WAIT`, 5 seconds), so its timeline is the film it makes: the length, and the lines the captions come from. A film that stops with an error, or that the player gives up on, isn't exported: the dialog gives the error in plain words.
- **In code:** `exportFilm` in `packages/export`. The title card fades in from black and out into the film over half a second each way. The credits roll at about 3 seconds a screenful of 12 rows, with a screen more to clear. A credit line longer than 60 characters wraps between words onto more rows, so it stays within the picture at any resolution, and a row still too wide is squeezed to fit (S1, 3 Dec: Sketchfab credits ran off both edges). Chinese, Japanese and Korean letters and emoji count as two characters, and a single word longer than a row is broken.
- **Sound: speak lines** (spec 06 sections 4.5 to 4.7). Each speak line the measuring run spoke (a line of `kind: 'caption'`) is voiced at its caption's start, on the film's clock after the title card, with the sound the studio's line cache made for it (`LineCache` in `@storystage/speech`, S1). The export is the same as Rehearse:
    - **Which sound:** the export asks the studio for each line's sound by its scene, speaker (`object`), words, script line and the block's own time in seconds (`seconds`, before any cut at the scene's end), so it finds the sound Rehearse plays. Choosing the character's voice is the studio's, not the export's. `exportFilm` takes `voices: { sampleRate, prepare(lines, signal), sound(line) }`: `prepare` is given every line the film speaks, and `sound` gives a line's samples, already fitted to its time, or `undefined`.
    - **One at a time:** a line is cut where the next speak line starts, as Rehearse's `LinePlayer` does, and where the scene ends, fading out over 10 ms so the cut doesn't click.
    - **Preparing first:** before drawing anything, the export has the studio prepare every line's sound (`voices.prepare`, which the studio does with `LineCache.prepare`), shown as a first step, **Preparing the voices**. A line that couldn't be made, or isn't ready, is silent, and keeps its caption (rule 7). When it's done, the dialog says how many lines are silent. In the browser version the voices are a download, once, with agreement (spec 06 section 4.6), so the Screening room and Export film both offer it, with its size, as the Production stage does, until they're on the device; an export started while they download waits for them (the owner's find, 10 Dec 2026: a film exported from app.storystage.org without them was silent, with nothing in the Screening room to say why).
    - **The track:** one channel at 48 kHz, encoded as AAC. The cache's sounds (24 kHz) are resampled to it, since AAC encoders in browsers take 44.1 or 48 kHz. A film with no voiced line has no sound track. On a browser that can't encode AAC itself, such as Chrome on the reference Chromebook, the browser version encodes it with its own encoder (WP11.5, decision 0094; S1's licence check, `docs/spikes/aac-encoder.md`):
        - **What it is:** FFmpeg's AAC encoder (LGPL-2.1-or-later) as WebAssembly, in `@mediabunny/aac-encoder` 1.66.8 (MPL-2.0), pinned to the exact version; a test checks the WebAssembly's SHA-256 is the build its source names. Only its standalone worker, `mediabunny-aac-encoder.worker.js`, is used: the package's JavaScript, which carries a second copy inline, is never imported. `packages/export`'s `AacFallbackEncoder` drives the worker and writes MP4's AAC, `mp4a.40.2`: our own code (Apache-2.0), written to Mediabunny's public `CustomAudioEncoder` API and the worker's three messages (`init`, `encode`, `flush`), so no MPL file is changed (S1, rule 8). A worker that can't load or stops fails everything waiting on it, so the export ends rather than waiting for ever; closing the encoder ends its worker.
        - **Where it is:** a file of its own, `aac-encoder/mediabunny-aac-encoder.worker.js`, beside the browser version, with `COPYING.LGPLv2.1.txt`, `LICENSE-MPL-2.0.txt` and `SOURCE.txt` (what it is, our copy of its exact source, the release `aac-encoder-source-v1.66.8`, and how to put another build in its place); `build/aac-encoder.ts` serves them in development and copies them into the build. The apps encode AAC themselves and leave it out: when Tauri builds them (`TAURI_ENV_PLATFORM`) nothing is copied, and the studio doesn't turn it on inside an app.
        - **When it's used:** only when the browser has no AAC of its own (Mediabunny's `canEncodeAudio` asks the browser first), and only once its worker has started, tried at the first export after the page loads; it never replaces the device's own encoder. Someone's own build of the file in its place is used from the next page load: the export's end-to-end test serves changed bytes at the same address and checks the changed worker ran. There's no check of the worker's hash when it runs, only in the build's tests.
        - **If it can't load** (offline before it was cached, or the file is missing), the film is saved silent and the dialog says so, as before.
        - **Its speed:** 44.2 times real time on the Chromebook, 247 MB at most, for 10 minutes of sound with the package's own encoder (`docs/test/results/M1-2026-12-23.md`); ours did 10 minutes in 12.1 s (49.7 times) on S2's PC, where the package's did 43.7.
        - **Checked in the builds:** `node apps/studio/build/aac-encoder-check.ts present|absent <dist>` looks in every file for 200 characters of the worker's own WebAssembly string: the browser version's build has it in the worker file only (the browser workflow), and the app's has it nowhere (the desktop workflow).
        - **Credits:** `NOTICE`, and the browser version's About screen (`AAC_ENCODER_CREDITS` in `@storystage/export/credits`; S5, D); a film's roll doesn't list it.
- **A device that can't put sound into a film** (no AAC encoder of its own, and ours can't start). The dialog asks as it opens, for a film with a speak line, a sound effect or music (`canMakeSound`, `hasSound`), and says before the export that the film will be silent, that its captions will still be there if it has any, and how to make it with sound on another computer. The film can still be exported. Once it's saved, the dialog says the same of the film made.
- **Sound: Sound FX and music** (decision 0076, workplan 11.7). The film has three tracks, **Speech** (the speak lines above), **Music** and **Sound FX**, mixed into the one track at the film's volumes (`mixOf`), and kept within ±1 (`mixFilm`). It's mixed a second at a time, as the encoder takes it just ahead of the picture, so a long film's sound is never all in memory (11.11):
    - **Sound FX:** each sound a `playAudio` block played, as the measuring run gives it (`Timeline.sounds`: the stage's `sound` commands not marked `missing`), from its trim's start, at its start on the film's clock after the title card, for the time it played, cut by its scene's end. Its last 10 ms fade out, wherever it stops, so it doesn't click, as Rehearse's player does. A sound the film hasn't got is silent, and noted (section 9).
    - **A block's own part, volume and fades** (workplan 11.13) come with its `sound` command (`SoundPart`: `playFrom`, and `level` as points to ramp between), so the measured film has them, and Rehearse, the Screening room and the export play them alike (`effectGain` in `@storystage/sound`). They're inside the part chosen when the sound was imported, and on top of the Sound FX volume. The block takes only as long as the part it plays, so what follows starts sooner. Fades that together are longer than the part are both shortened to fit. A block left with nothing to play takes no time, and its sound isn't credited.
    - **Music:** each scene's cues as S3's `musicPlays` places them (spec 03 section 2.3), given every scene played with its measured start and length: fades, loops, carrying on over cuts, and the equal-power crossfade, as Rehearse plays them. "Stop here" ends what carries on over the stop's own fade. One at 0 fades it at the end of the scene before in the running order, or stops it at the cut, over 10 ms, if the film jumps there from another scene.
    - **Background sounds** (workplan 11.13, the owner's choice of 28 Dec 2026): the same, from `Scene.background`, worked out on their own, so neither line fades the other. They're lowered under speech as music is, and play at Sound FX's volume.
    - **Music under speech** (the owner's numbers, 27 Nov 2026): while a speak line is voiced, the music plays at 0.4 of itself, about 8 dB down. It goes down over 0.3 s, ending as the line starts, and back up over 0.6 s after it; lines less than 1 s apart count as one stretch. A `say` bubble is silent, so it isn't speech here. `duckOf` in `@storystage/sound` gives it as points, so Rehearse's player lowers the music the same way.
    - **The files:** the studio decodes each sound the film plays (`exportFilm`'s `sounds`: `FilmSounds`, `prepare` then `sound`), as it makes the voices: the Screening tab gives the export `filmSoundFiles` (in `packages/screening`) over the film's imported files (the App's `FilmSounds`), each decoded once by the browser on an offline context at 48 kHz, and made one channel. A shelf sound's file is the shelf's (`SoundSource.shelf`, the model source's `shelfBytes`; spec 17 section 2b), decoded in the same way, and the rough cut and the export are given the shelf's lengths (`shelf`), so it's timed and heard in both. A loop of a whole file joins where its decoded audio ends when its end is within 1 ms of it or past it (S3's `loopEndOf`), as Rehearse's does, since a shelf sound's `length` is to the millisecond. The MP3 encoder's delay and padding need no allowance in Chromium: Edge 158 and Chrome 157 trim both by the file's LAME tag, sample for sample (S3's measurement, 29 Nov 2026, with the shelf build's own ffmpeg settings; without the tag a 128k file starts 1,105 samples late), so the shelf's build must keep writing it. The Chromebook runs the same decoder (the owner's device run confirms it). Safari, on the reference iPad, is unconfirmed: if it keeps the delay, the export and Rehearse correct it there together. A sound it couldn't play is silent, and the dialog says how many: "2 sounds couldn't be played on this device, so they're silent in the film." (`FilmExport.sound.unplayed`). A film with nothing to hear has no track.
    - **Not yet:** the learner's recorded lines and narration, which need their times in the film first.
- **A scene that waits on the viewer** (in an interactive film only: spec 03 section 1.8) can't be exported as it plays, because there's no viewer. The dialog says so first, in plain words, with the scene's planned length. Such a scene ends 5 seconds after its last stage command, and goes on with its transition, but it lasts no longer than its length in the storyboard, or than its own blocks need if that's longer (spec 03, rule 11; decision 0097, issue 1293). So a timer can't keep it going, and no line is cut off.
- **4K, in the Windows app only** (11.10, decision 0103). The browser version and the other apps say nothing of it (`inWindowsApp`).
    - **Offered only where it works** (`canMake4K`), asked the first time the dialog opens: H.264 at that size, at least 8 GB of memory (`navigator.deviceMemory`), and a canvas and a texture drawn whole at twice the size, 7680 × 4320, as an export is. Each frame's size is checked again as it's drawn, as a graphics card that can't manage it gives a smaller picture without saying. On a computer that can't, the dialog says so.
    - **Up to 2 and a half minutes,** title and credits included (`LONGEST_4K`): about 430 MB, as an app saves files of at most 512 MiB (`FILE_LIMIT`) and the film is held in memory until it's saved. The dialog says so before exporting, and `exportFilm` refuses it before drawing anything.
    - **At a steady bitrate,** about 22.8 Mbit/s (`steadyBitrate`), so the size follows the length. The other sizes keep to a quality instead, and a film full of moving detail came to 3.6 times its estimate at 1080p. At a steady bitrate the same film came to 1.04 times its estimate in 4K.
    - **Stopped if it grows too big,** as soon as it does, with plain words, rather than when it's saved: at any size in the apps (`maxBytes`).
    - **Speed:** on S2's PC (RTX 2060), a 12-second film of stand-ins took 50 seconds in 4K and 21 at 1080p. The stage averages each drawn frame down with `halve`, 8 to 16 times faster than before and the same to the pixel.
- **Length cap:** 15 minutes where the device can write the film to the disk as it's made (Chrome and Edge on a computer, and the Windows app), and 10 where it's held in memory until it's saved (`longestFilm`; the owner's choice of 26 December 2026, 0103). Three have a line of their own in `size.ts` (`LONGEST_ON`; S1, 29 December 2026), so that each can be 10 until a real 15-minute film has been made on one. **A Chromebook** has 10 at every size: once one passes, 15 at 720p alone. **A Mac** has 15, but the dialog doesn't say so: once one passes, its words name the Mac too, and if one fails, it's 10. **The Windows app** has 15: on 31 December 2026 it made four, at 1080p with speech and music, each whole to the last picture with its captions in step, and its memory stayed under 2.4 GB and was given back. Those ran on GitHub's computers, which have no graphics card: none has been made in the app on a real PC yet. The dialog names the app while its line is 15. The rough cut, the check and the film's credits go by the longest, `FILM_CAP`, on every device, so the whole film can be watched where it can't all be exported. A longer film stops at the cap. The dialog says so before exporting: which scene is still playing then, that the scenes after it won't be in the film, and where a longer film can be made. A scene whose own blocks never finish, such as a loop for ever, reaches any cap. So where the film was still playing at 15 minutes, when measuring stops, it suggests looking for such a loop, and names nowhere else, as that wouldn't help (D).
- **Licences (3.12).** If the production uses a model whose licence is non-commercial or "not sure", **Export for distribution** is refused before it starts, with the reason and the models named. Watching the rough cut is never refused. A "not sure" model of the film's own is the learner's to set if they find out (`settableModels`, from the studio's `filmModelAsks`): "We don’t know where Robot came from, so this film can’t be shared outside school. If you find out, choose Where the models came from in the Film menu, then export again." A class model, whose licence was answered when it was imported, and a read-only film keep the general words.
    - **Pictures** (the owner, 30 Dec 2026; format 1.21.0): the same goes for each picture a billboard or shape shows (`usedPictures`). The words say where it is, and never its description: "the front of sign in scene 2", or "crate in scene 1" for a shape. All those with the same problem share one reason, naming the first two places, as an Alice world can bring 50. A "not sure" one can be set with **Where it came from…** beside it on the Production stage, so the words say so.
    - **Sounds** (decision 0076, format 1.11.0; the owner's choice of 28 Nov 2026): the same goes for an imported sound the film uses (`usedSounds`): one a music cue plays in a scene of the running order, or one a value in the code names (`soundUses`), whether or not this run plays it. A non-commercial one is named as a model is. One that's "not sure", as every sound from before 1.11.0 opens, is the learner's to set: "We don’t know where Birdsong came from, so this film can’t be shared outside school. If you find out, set it in Sound, then export again." A shelf sound's licence is checked when the shelf ships (spec 17 section 2b); all of its sounds may be shared.
- **Before exporting,** the whole-production check runs and lists its flags, and the learner can export anyway (11.6, with WP11c).
- **Saving** uses the host's file saving (decision 0028): the MP4 and its two caption files, named after the title, or the MP4 alone if the film has no captions (a browser that can't pick a folder then downloads the film itself, not a zip; Android's zip holds just the film). Nothing leaves the device unless the learner sends it. Where the film is held in memory until it's made, the apps save the three together (`saveFilm`), and Firefox and Safari download one `.zip`, so "allow multiple downloads?" can never lose the captions. A learner who backs out of saving keeps the film made, and **Save it** tries again.
- **The place first** (11.11). Where the device can write the film as it's made (`startFilm`, spec 05 section 6.5), **Export film** asks where it goes, in the press itself, and then starts (`choosePlace`, `ExportJob.startIn`). Backing out starts nothing. The film is saved there by itself once it's made.
    - **In Chrome and Edge** it's a folder. The dialog says so before the press: to make a new folder for their films, or choose one made before; that the browser won't save straight into Documents, Desktop or Downloads, but a folder inside one of them is fine; and to allow it if the browser asks (D's words, 29 December). Chrome and Edge refuse those folders and the home folder themselves ("contains system files"), but not folders inside them; Videos is allowed (the owner's choice, 5 December). The picker starts in Videos, then wherever the last film went. Nothing there is replaced: a second film of the name is "Our film (2)", which is the name the dialog gives.
    - **Room:** where the host says how much is free, the export doesn't start without twice the film's estimate, or a fifth more than it in 4K, whose bitrate is steady (`roomFor`). The browser never says.
    - **When it goes wrong:** a full disk, and a place that can't be used any more, such as a USB stick taken out, each say so, and what was written is taken away. If an older film of the name is open in a player, the film is kept for **Save it**. If only the captions couldn't be saved, the dialog says the film is, and **Save the captions** tries those alone.
    - **Closing the browser's tab** while a film is made, or is made and not saved, asks first, in the browser's own words. The apps ask in theirs (spec 05 section 6.7).
    - **Stop export** takes away what was written. One that comes as the film goes into its place is too late, and the dialog says the film is saved.
    - **The asset kit** opens the live web app and presses its buttons, so a kit that works both ways has to be out before this is.
- **In the studio:** the export runs in the Screening tab (`ExportJob`, `ExportDialog` in `packages/screening`). **Keep working** closes the dialog and the export goes on anywhere in the studio: the App keeps it (`exportSlot`), above the tabs, and stops it when the studio closes. **Opening another film doesn't change it** (31 Dec): from the press until it ends, the export holds its own film's models, sounds and pictures, which the studio otherwise lets go. **Nothing goes missing without a word:** as each scene loads to be drawn, what it can't find is compared with what it couldn't when the film was measured. A model or backdrop that was there then stops the export before the scene's first picture, with words, and nothing is saved. One that was missing all along shows as it does on the stage. Its hidden stage draws with WebGL2, for the same pixels on every machine.
- **A hidden page isn't frozen while a film is made** (`stayRunning`, 11.11). Edge freezes a page that has been hidden for some minutes (tried on 31 December 2026: 6 minimised, 10 covered by another window), and the film then stops until somebody comes back to it. In Edge 159 it didn't freeze one that held a Web Lock (one run each way that day, for 9 and 12 minutes), so the export holds one, of a name of its own, until it ends. No other page waits for it, and a browser without locks exports as it did before. A film still takes longer while its window is hidden, from about one and a half times to nearly twice as long in Edge, so the dialog's advice stays.
- **The screen stays on while a film is made** (`stayAwake`, 11.11), as a device that goes to sleep part-way stops making it. It's asked for again when the page comes back, as a browser lets go when the page is hidden. A device that can't keep it on, or won't (a low battery), exports as it did before. Closing a laptop's lid still puts it to sleep.
- **StoryStage stays in sight while a film is made.** A film of 15 minutes stood still for over an hour while another window covered Edge, and went on once Edge was in front (31 December 2026). So the export window says to keep StoryStage in sight, on every device and for films of every length (S1). Where the film is written to the disk as it's made, it says the film may stop and wait (`export.keepInSight`). Where it's held in memory, as on phones and tablets, the system may close a hidden page and lose the film, and nobody has tried it. So there it promises nothing (`export.keepOnScreen`; D). A screen reader says it once, as the film starts.

## 5. Titles (11.4)

- **The title card** comes first, for 4 seconds: the production's title, and the byline under it. It fades in from black and fades into the first scene.
- **An empty title** gives "Untitled film". An empty byline leaves its line out.
- **A long title** is broken over lines between words, evened out, with at most 32 characters on a line (the owner, 27 Dec 2026: long titles ran off both sides). When it needs more than four lines, or has a word too wide for one, its letters get smaller, in three steps. Only a title still too long at the smallest is broken inside a word, never inside an accent or an emoji, or cut with an ellipsis. The byline does the same, from 60 characters on a line (`card.ts` in `packages/export`).
- **What fits:** the storyboard's title box stops at 80 characters and says so, and 80 always fit, whatever they are. A title from a file can be longer: about 325 characters of English fit a 16:9 picture, and about 185 an upright one. The byline's box stops at 120.
- **Every size and shape:** the letters are sized by the picture's shorter side, so the card fits at 720p, 1080p and 4K, and an upright or square picture too. The captions are sized the same way, and the credits by the width when the picture is narrower than 16:9.
- **Right to left:** a title, a byline or a credit whose first letter is Hebrew, Arabic, Syriac or Thaana is drawn from right to left.

## 6. Captions (11.4)

**Where they come from:** every `say`, `think` and speak line in the measuring run, with its start and length. A speak line's words are its script line's words.

**A think** is captioned as a thought: the name, then "(thinks)", then the words in italics, on the picture, in the rough cut and in both caption files (the owner's choice, 4 Dec 2026; D's wording). Only the words are in italics, as italic text is harder for some young and dyslexic readers, and the name then reads as a say's does: "OWL (thinks): _Cats scare me. Should I give it back?_", in the files `OWL (thinks): <i>Cats scare me. Should I give it back?</i>`. The film draws no bubbles, so without a caption a think would vanish from the film (D's finding on The Owl and the Key). "thinks" is interface wording, translated with the interface's language (`captionsFor`'s `thinks`; Welsh "yn meddwl" in release 1.1, for the translator to confirm); the learner's own words never are.

**Who says it:**

- the character's name from the script, if a dialogue line in that scene has the same words (ignoring case, spacing and the marks at the end);
- otherwise the object's name, with its first letter in capitals.

It's written as "OWL: Here is the key." in capitals, as a script writes names, and a thought as "OWL (thinks): …".

**Rules.**

- A caption lasts as long as its bubble or line, and at least 1 second.
- Two at once are stacked, earliest first, and at most two show at a time: when more overlap, the two that started last.
- On the picture they sit centred near the bottom, in Atkinson Hyperlegible on a dark panel, sized to the picture's height (decision 0031). A caption wider than 86% of the picture wraps between words onto more lines, each on its panel.
- **WebVTT** (`.vtt`) and **SRT** (`.srt`) files hold the same captions. Times are `00:00:01.000` in WebVTT and `00:00:01,000` in SRT. The text is escaped, so a learner's `<`, `>` and `&` stay text.
- Times count from the start of the film, title card included.

## 7. Credits (11.4)

The credits roll after the last scene, upwards at a steady pace, about 3 seconds a screenful, with lines in this order:

1. **The learners' own credits, first** (11.8, section 7a): the headings and names they wrote to come before the rest (`manifest.ownCredits.above`, spec 03; format 1.16.0), in their order. An empty name is left out, and so is a heading with nothing in it or under it.
2. **Cast, Props, Set and Backdrops:** each model the production uses, its credit line from Backstage, grouped by S4's `creditsBySection`. A packed model (decision 0049) is marked "Imported". Shipped models from one source are grouped, as "Cat, Owl and Robot from the StoryStage Cast": the lines whose words after "by" or "from" are the same. A CC BY model's line gives its licence's name and deed, and a VRM model's (Seed-san) the VRM Public License 1.0's name and address. A CC0 line gives none.
   **Pictures** come next (the owner, 30 Dec 2026; format 1.21.0): each picture a billboard or shape shows (`usedPictures`), by its own credit line, marked "Imported", A to Z. Pictures with the same line, such as "Picture, made by our class", share one. A CC BY picture's line gives its licence's name and deed. **A picture's description is never shown,** as it may name a child, and its file's name isn't kept at all.
3. **Music** and **Sound effects:** each sound the export mixes (`playedSounds`, from the measuring run), once: under Music if a played scene's music cue plays it, and otherwise under Sound effects, background sounds included. Each is its imported clip's own credit line, marked "Imported", A to Z; a CC BY sound's line gives its licence's name and deed, as a model's does. A heading with none is left out. A shelf sound the film plays is credited by its own Backstage line (`Backstage.sounds`, `exportFilm`'s `shelf`; spec 17 section 2b, rule 7), A to Z with the imported ones, not marked "Imported"; its CC BY line links its deed in the same way.
4. **Sound:** each recording's label, if there are any.
5. **Voices:** when the film's speak lines are voiced by StoryStage's bundled engine (a film with speak lines, exported with the studio's voices, at least one of which has a sound: not in the browser version before the voices are downloaded), "Kokoro-82M by hexgrad" with the Apache License 2.0's name and address, as `NOTICE` credits it (spec 06 section 4.6; the owner's choice of 2 Dec 2026, closing 14.3). Then the CC BY recordings it was trained on in part, each with its licence's address (decision 0083): "Trained in part on readings by TV Nishi-Nippon’s announcers, from Koniwa" (CC BY 3.0) and "Trained in part on the SIWIS French Speech Synthesis Database by Junichi Yamagishi, Pierre-Edouard Honnet, Philip Garner and Alexandros Lazaridis" (CC BY 4.0). The lines are `VOICES_CREDITS`, which the About screen's credits use too; each recording's line also has its `source` (Koniwa's repository, SIWIS's DOI), which About shows as **Where it came from** and the roll doesn't (decision 0083). Left out otherwise.
6. **Notices** a licence requires, such as Carnegie Mellon University's acknowledgement for models made from Alice's, each once. Each model's record will say which notice it needs (spec 17, section 3a, rule 5); until it does, the caller passes `notices`.
7. **The learners' own credits, after those** (`manifest.ownCredits.below`), as item 1.
8. **Made with StoryStage 2,** always last.

Items 2 to 6 are the ones a film must have (`mandatoryCredits`), and `filmCredits` is all eight.

The credits are the same whatever language the interface is in, apart from the headings.

## 7a. The Credits section (11.8)

Under the rough cut, the Screening room has a **Credits** section (the owner, 24 Dec 2026), so learners see what their film credits and add their own. From the top, in the order they roll:

1. **Above StoryStage’s credits:** any number of headings of the learners’ own, each with its names, one on each line. **Add a heading** adds one and puts focus on it. Each can move up or down, or be removed, with buttons, so the keyboard, touch and a screen reader all have the same way; focus stays with a heading that moves, and where it went is said.
2. **StoryStage’s credits,** the ones the film must have ("mandatory" isn't a word for this age group, D): read-only, with a line saying why. They're `mandatoryCredits`, the export's own code, so they're the lines the film will roll and never a second list, and they change as the film does.
3. **Below StoryStage’s credits:** as the first.
4. **Preview the credits:** the whole roll, drawn by the export's `drawPart` at its own pace, without exporting. It rests on a still screen at a time (`creditsScreens`), turned with arrows, and **Play the credits** rolls it. Where the device asks for less motion there are only the still screens.

Rules:

- **First names:** a reminder to use first names only, unless a teacher, parent or carer says full names are fine, is always beside each list of names and read out with it. It blocks nothing.
- **Nothing is filled in** from the class list or anywhere else, and the Prompter is never sent the credits.
- **Saved in the film** (`manifest.ownCredits`, spec 03), one undo step for the typing in a field and one for each heading added, moved or removed. Changing them doesn't measure the film again. Limits: spec 07 section 6.9. When typing or a pasted list goes over one, the box says what was cut.
- **The byline** the Export film dialog offers comes from the names under the first heading that has any, when there are four or fewer and the line is at most 60 characters (`offeredByline`), which is one line of the title card. It follows them until the learner types their own.
- **What the film plays** decides its music, sound effects and voices, so the section needs the measuring run. The rough cut's does, except for a film with a scene that waits on the viewer: the export gives that scene 5 more seconds and may reach music the rough cut's run doesn't, so the section measures that film again as the export does (`measureForExport`). That gives way while the film plays, is checked or is exported, or the tab is out of sight, and starts again after (S1). Voices are credited if one has a sound for a line, asked of the same line cache as the export's. One such line is enough, so the section doesn't wait for the rest to be made, and it's finding out again if the voices load or change after the film. Downloading the voices adds them.
- While it isn't known, the section says so: still finding out, or the film stops with an error, which has to be fixed first. The learners' own can be written meanwhile.

## 8. Tests

| Rule | Test | Level |
|---|---|---|
| The driver's wiring, both modes, dropping the old scene's messages, asks, `watch`, events, listeners, controls, fast-forward to a time and to a block (section 1) | `packages/playback`, against `FakeStage` and `serve` over in-memory ports | Unit |
| The measuring run gives scene times, block times and lines, the same every time | `packages/playback` | Unit |
| The rough cut: segments, jumping, current frame, a scene that waits, errors (section 2) | `packages/screening`, with Testing Library | Unit |
| Compare picks the right moment for a frame (section 3) | `packages/screening` | Unit |
| Export: frame count, title card and credits where they fall, cancel, refusal for licences (section 4) | `packages/export`, with a fake encoder | Unit |
| Captions: who says it, timing, stacking, WebVTT and SRT, escaping (section 6) | `packages/export` | Unit |
| Sound: each speak line at its caption's start after the title card, cut by the next line and the scene's end with a fade, silent lines counted, no track with no voiced line, silent with a note when AAC can't be encoded (section 4) | `packages/export`, with a fake line source and encoder | Unit |
| Credits: order, grouping, imported models, notices (section 7) | `packages/export` | Unit |
| Credits: the learners' own above and below, empty ones left out, the byline offered (sections 7, 7a) | `packages/export` | Unit |
| The Credits section: add, move and remove by keyboard with focus kept, the reminder beside every list, read-only film, still screens and less motion (section 7a) | `packages/screening` | Unit |
| The section lists exactly what an exported film rolls, with voices and without, and with music only the export reaches (section 7a) | `apps/studio` | Unit |
| Credits for the pictures shown, without their descriptions; refusing one that may not leave school (sections 4, 7) | `packages/export` | Unit |
| Credits for the sounds played; refusing a sound that may not leave school (sections 4, 7) | `packages/export` | Unit |
| A three-scene production exports to an MP4 that plays, with captions and credits (WP11 done-when) | Playwright in CI, then the owner's device run on Windows, macOS, iPad and ChromeOS | End to end, device |
| Keyboard path through the Screening room, axe clean, at the three sizes | Playwright | End to end |

## 9. The automatic check against the storyboard (11.6)

WP11c, decision 0071: `packages/check` (`@storystage/check`). It compares what the code does with what the storyboard planned, from the scene's state rather than from pictures. It works without the Prompter and without a network. No picture is taken, and nothing is sent anywhere.

### 9.1 Where it runs

- **Check this frame** and **Check this scene**, on the Production stage (S5): the frame's scene, or one scene.
- **Check the whole film**, in the Screening room: every scene in the running order. It runs before **Export for distribution** and lists any flags; the learner can export anyway (section 4).

### 9.2 How it runs

The driver plays the scene offscreen in fixed steps on a hidden stage, in deterministic mode (6.5), with the runtime's `trace` (spec 18 section 1). A scene that waits on the viewer ends as it does in the export (section 4), with the same `VIEWER_WAIT` and the same length. A scene that uses the film's own variables is played with what the film brings to it: the scenes before it are run through first, on the same stage (`filmStarts`). A scene the film never gets to has the start values. At the end of each frame, it asks the stage where things are, using questions it already answers (`transform`, `isVisible`, `size`, `lens`); it also notes when each character was last on screen during the frame. As S3 describes the stage:

- **On screen** is worked out here, not asked: `isVisible` only says a character is showing (its opacity above 0). A character is on screen when it's showing and some part of it up its height is in front of the camera, nearer than 256 m (the stage's far clipping), and inside the picture: its middle (its origin, at its base, plus half its height up), or else its head (90% of its height up), then its top, then further down. So a close-up, which shows only head and shoulders, has its character on screen (S1, 3 Dec). Its place on the picture is that part's.
- **The picture:** the camera looks along its +Z with +Y up, in a right-handed scene, so its +X is on the picture's **left**. The lens is the vertical viewing angle in **turns** (radians = lens × 2π), and the horizontal angle follows from the picture's 16:9 shape.
- **Facing:** a model faces its own +Z, so its facing is its rotation applied to (0, 0, 1).

### 9.3 A frame's span in the film

The frames of a scene, in storyboard order, share the scene's run:

- **A frame starts** when the first of its linked blocks (`Frame.links`, 10.8) first starts in the scene's run, unless that's before the frame before it starts. Otherwise it starts where the frame before was planned to end (that frame's start plus its planned length); the first frame starts with the scene.
- **A frame ends** where the next frame starts. The last frame ends with the scene. A frame whose next frame starts no later than it does ends at its own start plus its planned length, but no later than the scene's end.
- **For setting the plan** ("Plan 7 s", decision 0097), the scene ends where its own blocks do (`ownSpans`), so a wait for the viewer isn't added to the last frame's length.

### 9.4 What it compares

Each comparison gives an item: **passed**, or a **flag**. A few give a **note**, which is never a flag. The tolerances are chosen so that a frame that matches its storyboard gives no flags.

- **Who is on screen.** The characters are the frame's sketches whose `item` is the model of an object in the scene's set-up, or one of the scene card's cast; marks (`mark/…`) and backdrop sketches (`backdrop/…`) aren't characters. A cast member sketched with no object in the set-up isn't on screen, and is flagged. When several objects share a model, a sketch doesn't say which it is, so those on screen at the frame's end are taken first, each with the nearest sketch across the picture; only a sketch left over is given one that's off screen, and the flag gives the model's name ("Fir tree") where it can't tell which one is missing. A character sketched but not visible at the frame's end is flagged. A character who was visible during the frame, moved, and is off the picture at its end has **walked off camera**, and that's what the flag says. One that stayed where it was (the camera turned away) or was hidden just isn't on screen. A character visible but not sketched is a note, except a placed light (class `Light`), which can't be seen itself.
- **Where they are.** Each character's place on the picture comes from its position, the camera's transform and the lens. It's flagged when it's on the opposite side of the middle from its sketch, with both more than 15% of the picture's width from the middle (a **mirrored position**). For two characters both on screen, their left-to-right order is compared with the sketch's, and swapped characters are flagged, unless they're within 10% of the picture's width of each other.
- **Two characters in each other** (the owner's ask, 27 December 2026). A note, never a flag, and nothing is moved: "Shark and Narwhal are partly inside each other at the end of this frame".
    - **How it knows:** once the scene has played, the check goes back to each frame's end (`Stage.seek`) and asks the stage how deep two characters are in each other (`Stage.overlap`), by rounded rods fitted to each one's head, neck and trunk (`packages/stage/src/rods.ts`). It asks only about people and animals that are showing and whose boxes touch.
    - **What's noted:** at least 5 cm deep and as deep as the thinner part is thick (a share of 1), and also either 10 cm deep or a share of 2. These were measured over the starters, the finished class films and pairs set out on purpose, and chosen so that a miss is likelier than a false alarm.
    - **What isn't:** arms and legs, so a held hand or an arm round someone; light contact, such as a hug; a rider and what they ride, or two riding the same thing; things and lights; and anything outside the picture, where a waiting cast is often parked on one spot.
    - **Its block** is the one that last moved either character, when only one fits. A frame gives its ten deepest pairs at most.
    - **Time:** a model is fitted once a scene, one at a time with a pause between, so the window never freezes for long.
    - **Saved** with the kind `position`, since an older StoryStage drops a frame's whole result if it holds a kind it doesn't know. Its `id`, `overlap:` then the two objects' names with a `+` between, is what tells it from other positions, so it's part of the format and mustn't change.
    - The Screening room lists it under **Check the whole film** with the flags, but with nothing to keep. When only these are left, it says "Every frame matches its storyboard. The list above has something else to look at." Other notes are only on the frame's card.
- **Which way they face.** A character's facing towards the camera is front (within 30°), three-quarter (30° to 75°), side (75° to 120°) or back (beyond 120°), and for a side view, left or right. Unflipped, a side or three-quarter sketch faces the picture's left, and `flipped` turns it to the right (the sketch renderer's `VIEWS`, `packages/sketches/src/render.ts`). It's flagged only when it's two steps or more from the sketch's facing (front against side or back, say), or a side view faces the other way from the sketch's (`flipped`).
- **The shot.** It checks that every character the shot frames is on screen. A close-up should fill at least 40% of the picture's height with its first character; a wide shot should leave each person or animal no more than 60% of it (by the object's class; a house, a boat or a cave's mouth can fill more, and a wide shot with no person or animal on screen isn't judged). Medium and two-shots are checked for the characters on screen only.
- **Pinned script lines.** Each dialogue line pinned to the frame (`pinnedFrame`) should be said (a `say`, or a speak line's `caption`) with the same words, compared as captions compare them (section 6), during the scene's run. A line never said in the scene is flagged. A line said in another frame of the scene is a note ("said in frame 2.4").
- **Speak lines** (spec 06 section 4.1). Each speak line spoken during the frame (a `say` whose bubble is `caption`) is compared with the script, once for each block. The block is the `speakLine` block whose run started at the caption's start; the item names it (`node`), so the frame card can link to it.
    - With a line (`line`, the script line it was made from): when the line's words and the block's are the same, compared as captions compare them, it's passed, unless that line is pinned to the frame and so already has its item. When they differ, it's flagged, whichever of them changed since the block was made. The frame card offers **Use the new words** (`scriptWords`, section 9.7, an undoable edit) and **Keep these** (keeping the flag). A line no longer in the script is a note.
    - Without a line: dialogue the script hasn't got. That's allowed, so it's a note, not a flag. If its words are one of the scene's dialogue lines, it's passed instead, and names that line.
    - A block that never runs is spoken in no frame, so it gives no item. It's flagged when it's more than half as long again, or less than half, with a second's grace either way. So a frame twice its planned length is flagged, and one a little over is not.
- **Problems while it runs.** An error that stops the run, endless loops included, is flagged on the frame it happened in, with its words (6.3). A model the stage couldn't find (section 1's `missing`) is a note on every frame of the scene. So are the posed joints a model hasn't got (spec 03 section 2.2), one note for each object naming its joints: "Owl has no joint called tailFan, so that part of its pose isn't shown." A sound the film hasn't got (decision 0076: a clip taken out, or a shelf sound this Backstage hasn't got) plays silent, and is a note only on the frame it plays in, once for each block, linked to that block: "A sound played here isn't in this film, so it's silent." The rough cut says the same for each scene, counting a scene's sounds ("In scene 2, 2 sounds that are played aren't in this film, so they're silent."), and shows no note for a scene with nothing to say.
- **A list item that isn't there** (spec 22 section 2.2) is a note at its block, on the frame it happened in, once for each block: "There’s no item 9 in squares, so nothing changed. Its items go from 0 to 8." It's left out where an answer nobody could give may be why (spec 18 section 3.5). Where it stops the film, the problem has those words.

### 9.5 The words

Plain words, as screen 07's checklist draws them, with the character's name from the script where it has one and otherwise from the set-up:

| Item | Passed | Flag |
|---|---|---|
| On screen | "Owl is on screen" | "Owl isn't on screen at the end of this frame" |
| Off camera | | "Owl walks off camera during this frame" |
| Position | "Owl is on the left, as in your sketch" | "Owl ends on the left; your sketch has it on the right" |
| Order | | "Owl and Fox are the other way round from your sketch" |
| In each other | | a note: "Owl and Fox are partly inside each other at the end of this frame" |
| Facing | "Owl faces the camera, as in your sketch" | "Owl faces away; your sketch has it facing the camera" |
| Shot | "The close-up frames Owl" | "The close-up doesn't fill the picture with Owl" |
| Line | "Line 2.3 is said" | "Line 2.3 is never said" |
| Speak line | "Owl says line 2.3 as written" | "Owl's words aren't the same as line 2.3 in the script" |
| Length | "This frame lasts about 3 seconds, as planned" | "This frame lasts 6 seconds; you planned 3" |
| Problem | | the error's own words (6.3) |

Each item says which block (`node`) and which sketch (`sketch`) or line (`line`) it's about, so the frame card can link to them.

As built (19 Nov), asking the Prompter about a flag: each flag on the frame card also has **Ask the Prompter** while the Prompter is waiting for a question (not in the browser version, not while it's off, not set up or busy, and not in a study task). It opens the panel if it's folded, switches it to Explain, and asks "Why does the check flag this on frame 2.3?" with the frame and the flag named (`PrompterPanel.ask(text, { frame, item })`), so the request carries the frame's saved check with the flag marked `asked` (spec 04, `check_frame`). The flag's words are in the button's name but never in the question (20 Nov, after S7's review): they're saved in the film, so a shared film could make them say anything, and a question is taken as the learner's own words. Without the Prompter, the checklist works as before.

### 9.6 The result, saved in the film

Each frame's latest result is saved on the frame (`Frame.check`, a production format change for S4), with the flags the learner chose to keep:

- `basis`: a hash of what the result depends on: the program, the scene's set-up, the frame itself and the frames beside it, the script lines pinned to it, and the other script lines its items name (a speak line's, so a change to that line's words makes the result stale). Where the scene uses the film's own variables, also every scene's set-up, the running order and, in an interactive film, the frames' planned lengths, as what the scenes before it do can change it (`usesFilmVariables`). The order of the keys doesn't count, so a film saved and opened again keeps its results. Until #1433 the order did count, so a result saved with that older hash still fits if it matches worked out that way too; this can go after the end of 2027. Both rules leave out the marks "made with AI" and count the program's version as `1.0.0`, whatever it is, as neither changes what plays (`01-ast.md` section 4.7): a frame stays Checked through a mark, and through the update that brought them. When neither matches, the result is **stale**. It still shows, marked as from before the last change, but the frame isn't Checked.
- `items`: each item's `id` (stable across runs, such as `onScreen:owl` or `line:<lineId>`), `kind`, `outcome` (`passed`, `flag` or `note`), `words`, and `node`, `sketch` and `line` where they apply.
- `kept`: the `id`s of the flags the learner chose to keep. A kept flag stays in the checklist but doesn't hold the frame back.

A frame is **Checked** (07-ux section 2.3) when its result isn't stale and every flag in it is kept. A flag not kept marks it **Look at**. The Prompter's `check_frame` (spec 04) reads this result. It doesn't run the check.

Agreed with S4 for the format (1.3.0, `CHECK_KINDS`, `CHECK_OUTCOMES`, `CHECK_LIMITS` in `@storystage/production`):

- **Limits:** at most 200 items a frame, each `id` unique in it; `words` at most 300 characters (a problem item carries the error's words); `id`, `node`, `sketch` and `line` at most 200 each; `basis` at most 128; `kept` at most 200 ids. `node`, `sketch` and `line` aren't checked against the program or the frame: a stale result may name something since deleted, and the frame card just doesn't link it. A kept id that matches no flag is allowed, and is simply ignored: it isn't pruned, since only the learner's own steps change `kept`.
- **A `check` that doesn't fit the shape** is dropped quietly when the file opens; the frame opens without it and the file isn't refused. A **stale** result is kept: only this package can tell stale, from `basis`.
- **Undo:** running a check doesn't add an undo step. Its result (`basis` and `items`) is written outside the history with `ProductionSession.annotate` (#338) and stays across undo and redo, which `basis` keeps correct. `annotate` leaves each frame's `kept` alone. Keeping a flag, or letting it go, is the learner's choice, an undoable step through `change`.
- **The words are data.** In a file someone has edited by hand, `words` can say anything. The studio draws them as plain text, and the Prompter's `check_frame` passes the result inside its `<check_result>` data block (spec 04 section 2.4), never as instructions.

### 9.7 The package's API

Agreed with S5, who builds the frame card, the frame strip and the Check buttons on it:

- **Running:** `checkFrame({ production, stage, startWorker, frame, signal?, onProgress? })` and `checkScene({ …, scene })`, and the Screening room's `checkFilm`. As with `exportFilm`, the caller makes, prepares and disposes of the hidden stage, one a run; the runner never disposes of it. A run gives each frame's `CheckResult` (`basis` and `items`, the stored shape without `kept`), ready for `annotate`. `onProgress(done, total)` counts frames, for "Checking frame 2 of 5…". **It gives way to Play** (S1, 30 Dec 2026): while the Screening room or Rehearse plays, the check waits (`giveWay`, asked before each step), so the picture doesn't stutter, and then goes on from where it was, with the same results. Opening Export film pauses the film, so that a game that never ends can't hold the check up.
- **Writing back:** results go to `session.annotate(results)` (S4's, not an undo step). Keeping a flag is `keepFlag(production, frame, itemId, keep)`, a pure helper giving the next production, for the studio's undoable `commit`, labelled "Keep the flag on frame 2.3".
- **Status,** cheap enough for every frame on every render: `frameStatus(frame, production)` gives `'checked'`, `'lookAt'` or `null` (no result, or a stale one, so the frame shows the studio's own status); `checkState(frame, production)` gives `{ stale, flags, kept }` or `null`. `basis` is cached per program and scene.
- **Order:** `ITEM_ORDER` lists flags first, then notes, then passed items, so every view lists them the same way.
- **Use the new words:** `scriptWords(production, item)` gives the edit that puts a speak line's script words into its block (`setArgument` on the block's `text`), for the studio's undoable step labelled "Use the script's words for line 2.3"; `null` when the item isn't a speak line whose line is still in the script.
- **The run alone:** `traceScene({ …, scene, events? })` plays one scene as a check does and gives what it did, comparing nothing: each step's transforms, which blocks ran and when, every `say` and speak line with who said it, and any error. `events` (a click, a key: the Story API's `StageEvent`) are played in just after the first step at or after their `at`, once the runtime's listeners have started, so each takes effect within about a tenth of a second after its `at`, as a click in Rehearse does; compare times with that allowance, never exactly. A click whose listener starts something can make the scene longer (a `say` starts the viewer wait again). An event whose `at` is after the scene ends is never played, and the run lists it in `unplayed`. For the study's Check my step (spec 14, 6.4), added by S6 on 17 Nov 2026 for S2's review.
- **Rehearsed** (07-ux section 2.3) stays the studio's: a Rehearse run doesn't compare anything with the storyboard. A frame counts as rehearsed when a Rehearse run's `ran` events include one of its `links`; a frame with no links, when the run reaches the scene's end. So unlinked frames still move on.

### 9.8 Tests

| Rule | Test | Level |
|---|---|---|
| Spans from links and planned lengths (9.3) | `packages/check` | Unit |
| Each comparison, its tolerances, and its words (9.4, 9.5) | `packages/check`, from scene states made in the test | Unit |
| The done-when: five planted differences (a missing character, a mirrored position, an unsaid line, a frame twice its planned length, a character off camera) each flagged, and no flags on a matching frame | `packages/check`, through the runner on `FakeStage` and the real runtime | Unit |
| A stale result, kept flags and Checked (9.6) | `packages/check` | Unit |
| Speak lines: the same words, changed words, a line taken out of the script, and words not in the script, each on the frame it's spoken in, with its block; `scriptWords` (9.4, 9.7) | `packages/check`, through the runner on `FakeStage` and the real runtime | Unit |
