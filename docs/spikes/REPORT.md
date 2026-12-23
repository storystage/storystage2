# Spike report (WP1.10)

One row per spike, filled in as each one finishes; go/no-go is recorded per spike in `docs/decisions/spike-1.N-<topic>.md`, so work that depends on a spike starts without waiting for the others. **The owner decides go or no-go**; S1 proposes.

| Spike | Status | Measured | Proposed | Owner decision |
|---|---|---|---|---|
| **1.2 Alice model in Babylon.js** | **built; device runs pending** (#6); Alice models wait for S4's converter (WP3b) and the licence (WP17.1) | CI (software rendering): all four presets run, from 19k triangles in 3 characters to 270k in 5. **Chromebook, 23 Dec: all four at 60 fps, no stutters** ([results](../test/results/M1-2026-12-23.md)) | **go** (S1, 23 Dec), on the Chromebook's run | pending |
| **1.3 whisper.cpp in WebAssembly** | **built and passing in CI**; device runs pending (#6) | Both tiny models transcribe a clear recording perfectly; a 5-second robotic request with 1–2 words wrong; **644–758 MB of memory**; model ready in under 0.5 s once downloaded. **Chromebook, 23 Dec: stopped once, `RuntimeError: Aborted()`, cause unknown; then 4.9 s of speech took 18.7 s the first time and 3.4 s the next** ([results](../test/results/M1-2026-12-23.md)) | decide after the M1 device runs; memory is the risk | pending |
| **1.4 Interpreter and scheduler** | **passed in CI** (Chromium, SwiftShader) | 60 fixed-step frames identical twice (pixels and scene state); live: 0 of 16 commands late with a 100 ms lookahead, worst 7.3 ms early; 60 fps. Chromebook, 23 Dec: frames identical, 60 fps, 1 of 16 late by 0.8 ms in one run, almost certainly the first, and none in two more ([results](../test/results/M1-2026-12-23.md)) | **go**, with the design rules below | **go**, 21 Oct 2026 ([record](../decisions/spike-1.4-scheduler.md)) |
| **1.5 Both code editors** | **passed in CI** (Chromium, SwiftShader); devices pending (#6) | Both editors: typed move, nested do together, object slot, wrong drops refused, arguments asked on drop, keyboard paths (6 Playwright tests). Drag: tiles 0 long frames (mouse and touch); Blockly 0–3 long frames, worst 66–150 ms | **go for both**, with the findings below; touch numbers on the reference devices still needed | **go for both**, 21 Oct 2026 ([record](../decisions/spike-1.5-editors.md)) |
| **1.6 Tauri key path** | **passed in CI** (Windows, WebView2) | Key read from Credential Manager by Rust only; reply streamed to the page in 284 ms; 3 bad requests refused before the network; key found nowhere in the webview: page, storage, IPC replies, or a DevTools heap snapshot (scanner proven by a planted key) | **go** | **go**, 21 Oct 2026 ([record](../decisions/spike-1.6-key-path.md)) |
| **1.7 Tauri Android on a Chromebook** | **built and passing in CI** (Android 14 emulator, 4 GB); Chromebook run pending (#6) | The APK (ARM and x86_64) installs and starts; Babylon.js scene with WebGL2 at 20.9 fps in software; Blockly draws all its blocks; 33 MB of JS memory | decide after the Chromebook run and the school-policy question | pending |
| **1.8 MP4 export** | **passed in CI** (Chrome, Chromium, WebKit, WebView2, WKWebView) | H.264 MP4, 10 s at 720p and 30 fps, valid everywhere; 0.65× to 3.5× real time; AAC missing in Chrome on Linux. **Chromebook, 23 Dec: 4.03× real time, and no AAC** ([results](../test/results/M1-2026-12-23.md)) | **go** for video; audio on Chromebooks: our own encoder ([0094](../decisions/0094-aac-encoder.md)) | **go for video**; audio after the Chromebook check, 21 Oct 2026 ([record](../decisions/spike-1.8-mp4.md)) |
| **14.3 Voices** (decision 0068: the bundled speech engine) | **passed in CI** (Chromium, software); devices pending (#6) | Kokoro-82M with a GPL-free phonemiser: whisper's word error rate 0–5% across eight British voices; 1.9× slower than real time on 4 cores; 86 MB model. Piper and KittenTTS fail the licence check | **go for Kokoro**, with lines prepared in advance | **go**, with an American accent switch (British by default), 10 Nov 2026 ([record](../decisions/spike-14.3-voices.md)) |
| **23.1 Projection bake** (WP23, may run before the release candidate) | **passed in CI** (Chromium, SwiftShader) | Box and building front: from the sweet spot, 99% of projector-lit pixels match the show (mean error 1.5–2.4 of 255); off to one side, 73–78%, as expected; hidden faces left unbaked; about 15 ms a frame | **go**, with the findings below | **go**, 8 Nov 2026 ([record](../decisions/spike-23.1-projection-bake.md)) |
| **23.2 Pixera build script** (WP23, may run before the release candidate) | **run by hand** in Pixera Creator 26.1 on the owner's PC; the client's tests pass in CI | Media, timeline, layers to screens, clips at the media's length, Play, Pause and Stop cues at the right frames, saved as `.avp`; it plays, and the Pause cue stops at exactly 2 s. VP9 in WebM imports unattended; a PNG sequence needs someone to answer Pixera's frame-rate dialog; screens, projectors, the timeline's frame rate and calibration are manual | **go**, with VP9 at a constant frame rate for Pixera and the findings below | **go**, 21 Nov 2026, as a guided step in the Windows app (0072) ([record](../decisions/spike-23.2-pixera-build.md)) |
| **23.10 MapMap** (WP23, the owner's request of 2 Dec 2026) | **run by hand** on the owner's PC; geometry unit-tested in CI | beta.1 on Windows draws nothing; its dev build opens StoryStage's project with the box's faces already mapped from the virtual projector, and plays H.264, VP9 and HAP; two players stay 1–3 frames apart | **go, as an addition to Pixera, once MapMap 1.0 is out**: an Export for MapMap (a project and one video per projector) in every version | **go** (2 Dec 2026): in the first update after the release candidate, built by S1 (0078) |
| **24.3 Classroom relay** (option B; decided at M1) | **probe built, passing in CI over loopback**; the school-network test needs the owner | Loopback only so far, on Linux, Windows and macOS: a right code finishes and a wrong one is turned away; 226–406 Mbit/s, round trips under 0.1 ms (`docs/spikes/24.3-classroom-relay.md`) | **A** for the pilot; run the probe at the 1.11 visits; **C** ruled out | |
| 1.9 AR | not started; **iPad-first** (decision 0042), needs the reference iPad (#6) | | | |

## 1.4 Interpreter and scheduler

**Task:** a Web Worker runs a small program with do in order, nested do together, count and a timed event; it drives Babylon.js on the main thread with correct timing; a fixed-time-step mode renders 60 frames offscreen identically twice in a row. Code: `spikes/1.4-scheduler/`. Run: `.github/workflows/spikes.yml` (results in the run's artifact).

**How it works.** The worker runs a cooperative scheduler: each running block is a generator that yields "wait this long" or "wait for these children" (do together). The scheduler is a discrete-event loop over virtual time in whole microseconds, with ties broken by thread number. It posts **relative, additive** stage commands (move by, turn by, say), each with a start time and duration on a clock shared with the main thread (`performance.timeOrigin + performance.now()`). The main thread computes the scene at any time as the starting state plus each command's eased share. That's a pure function, the same in both threads.

**Results (CI, 20 Oct 2026, Chromium 156 with SwiftShader on a GitHub runner):**

| Check | Result |
|---|---|
| Timing of do in order, nested do together, count and the timed event (unit tests, 8) | all pass, to the microsecond |
| Same commands on every run; frames unchanged whether the scheduler runs 0, 0.1 or 1 s ahead | pass |
| 60 frames at 30 fps, offscreen, twice: scene-state hashes | identical |
| … pixels, after `scene.whenReadyAsync()` | identical (33 distinct frames) |
| … pixels, **without** waiting | **differ at frame 0** (shaders still compiling) |
| Live, 100 ms lookahead | 0 of 16 commands late; worst 7.3 ms early; 60 fps |
| Live, no lookahead | 16 of 16 late, by up to 3.7 ms |
| Computing the whole 4 s timeline | under 1 ms |

**Design rules this suggests (for WP6, S2, and WP5a, S3):**
1. **The worker runs ahead of the clock** (about 100 ms) and timestamps commands on the shared clock. Messages then arrive before they're due, and the main thread never waits on the worker.
2. **Start the clock only when the worker reports ready.** The first run started the clock 50 ms after creating the worker, and the first command was 14 ms late.
3. **Virtual time in integer microseconds, with a total order (time, thread number)**, so runs repeat exactly, live or fixed step.
4. **Commands are relative and additive**, so overlapping animations on one object (moving while turning, nested do together) compose in any order.
5. **Offscreen export waits for the scene to be ready** (`whenReadyAsync`) before the first frame, and again after any model or material is added (WP5.5, WP11.3).
6. **Import Babylon.js by module, not from the package root.** The spike's root import gives a 6.8 MB bundle (1.5 MB gzipped), too big for the reference Chromebook (WP5a).

**Not covered, for WP6 to decide:**
- Anything that reads the scene back, such as functions like "distance to", clicks and collisions. These need the worker to wait for the main thread, which limits the lookahead.
- Whether moving while turning goes in a straight line (the spike) or an arc (Alice).
- The other overlap rules for events: the spike skips a run while the last one is still going.
- Timing in Safari and in the Tauri webviews, and on the reference devices. Not needed for go/no-go, but worth one run when 1.2 is measured on the devices.

## 1.5 Both code editors

**Task:** in each of option B (Blockly with an Alice-style renderer) and option C (a minimal React tile editor), build a typed `move` block with a direction dropdown and an amount, a nested do together, and an object-typed slot. Show that invalid drops are refused, arguments are asked for on drop, and keyboard navigation works. Measure drag performance on both reference devices, with touch. Code: `spikes/1.5-editors/` (`?editor=blockly` or `?editor=tiles`). Run: `.github/workflows/spikes.yml`.

**How it's built.** Both editors edit one tiny typed program with a single drop rule (`canDrop`). Option C uses that rule directly. Option B uses Blockly's connection checks (`Object` and `Number` inputs), plus one rule of its own: nothing may sit outside "when the scene starts". The Alice-style cascade that asks "Who moves? Which way? How far?" when a move lands is **one React component shared by both editors**.

**Results (CI, 20 Oct 2026, Chromium with SwiftShader on a 2-core runner; 6 Playwright tests and 7 unit tests, all passing):**

| Check | Option B (Blockly 13) | Option C (React tiles) |
|---|---|---|
| Typed move, nested do together, object slot | yes | yes |
| A number on the object slot is refused | yes: Blockly won't connect it, and our listener removes the loose block | yes: the drop zone never lights up, and the learner hears "2 can't go there" |
| A tile dropped outside the program is refused | yes (removed) | yes (no drop zone there) |
| Arguments asked for on drop | yes (shared cascade) | yes (shared cascade); Escape cancels the drop |
| Keyboard | Blockly's own navigation: Tab reaches the flyout, then the workspace; arrows move between blocks and connections | Full path built in the spike: add from the palette, answer the cascade, pick up (Space), move (arrows), put down, delete |
| Mouse drag, frames over 50 ms | 1–2 per drag, worst 66–117 ms | 0 (worst 16.8 ms) |
| Touch drag, frames over 50 ms | 0–3 per drag, worst 33–150 ms | 0 (worst 16.8 ms) |
| Bundle | the spike's whole page, both editors and React: 949 kB (269 kB gzipped), mostly Blockly | |

**Findings for WP7, WP7c and WP12:**
1. **One drop rule and one cascade can serve both editors.** That's a good sign for the switch (7.11) and the parity tests (7.12): the behaviour lives outside either editor.
2. **Blockly leaves refused blocks loose by default.** Alice-like behaviour needs our own rule: remove them, or disable them as 7.6 says. Decide which in WP7.6.
3. **Blockly fires its events asynchronously.** Anything that reacts to a drop (refusal, the cascade) happens a moment later, so tests have to wait for it. The first CI run raced on this.
4. **Blockly 13's keyboard navigation is built in and on by default.** Registering it again throws. What's still to check: inserting a block from the flyout by keyboard, and what a screen reader announces.
5. **Drop zones that grow during a drag move everything below them**, so a target shifts under the pointer or finger. The first CI run missed its target because of this. In option C, show drop zones as overlays, or reserve their space, instead of resizing them.
6. **The long frames in Blockly come at the start of a drag**, probably while a block is created from the flyout. Measure it on the reference Chromebook before WP7 sets a budget.
7. Option C's React rows must be render functions, not components defined inside the editor, or they remount on every update and lose keyboard focus. The spike hit this.

**Not covered:** the reference devices, and real touch on an iPad and a Chromebook (needs #6); programs of 500 statements (7.10); screen-reader passes; "add detail"; switching between the editors mid-task.

## 1.8 MP4 export

**Task:** WebCodecs plus Mediabunny (MPL-2.0) encode a 10-second, 30 fps, 1280×720 clip from offscreen Babylon.js frames. Test in Chrome, Safari 26 and each Tauri webview. Record where it fails, and the fallback. Code: `spikes/1.8-mp4/` (the page) and `spikes/1.6-key-path/` (the Tauri harness that runs the page inside WebView2 and WKWebView). Run: `.github/workflows/spikes.yml`.

**How it works.** Frames are drawn at a fixed time step, in a canvas that's never on screen. The scene waits for `whenReadyAsync` first (spike 1.4, rule 5). The page encodes with the first MP4 codec it can (H.264 first), using Mediabunny's `CanvasSource` with backpressure. Each clip is checked with ffprobe and decoded all the way through with ffmpeg.

**Results (20 Oct 2026; GitHub runners, software rendering):**

| Where | Video codecs it can encode | AAC audio | Encode 10 s of 720p | Clip (ffprobe; full decode) |
|---|---|---|---|---|
| Google Chrome (Playwright, Linux) | H.264, VP9, AV1 (no HEVC) | **no** | 15.4 s (0.65× real time) | H.264, 1280×720, 30 fps, 300 frames, 10.000 s; decodes |
| Chromium, open source (Linux) | H.264, VP9, AV1 | **no** | 14.7 s (0.68×) | same |
| WebKit (Playwright, Linux) | H.264, HEVC, VP9, AV1 | yes | 4.5 s (2.2×) | same |
| **Tauri on macOS (WKWebView)** | H.264, HEVC, VP9, AV1 | yes | **2.9 s (3.5×)** | same |
| **Tauri on Windows (WebView2, Edge 154)** | H.264, VP9, AV1 (no HEVC) | yes | **3.2 s (3.2×)** | same |
| Built-in browser on the owner's PC (Chromium 152, 2 cores) | H.264, VP9, AV1 | yes | 7.1 s (1.4×) | (not checked with ffprobe) |

Playwright's device presets replace the user-agent string, so the user agents in the raw results don't say which engine ran. The project names do.

**Findings for WP11 (S2; S1 for the encoder, 11.3 and 11.5):**
1. **Video works everywhere we could test.** H.264 MP4 from offscreen Babylon.js frames, with no fallback needed for video, in Chrome, Chromium, WebKit, and both desktop Tauri webviews (WebView2 and WKWebView).
2. **Audio is the gap, but only in the browser on Chromebooks and Linux.** Both desktop Tauri webviews encode AAC. **Chrome and Chromium on Linux can't**, and ChromeOS is close kin, so the browser version and the Android app on the reference Chromebook must be checked (#6). Options, for WP11.5:
   - Opus audio in the MP4: plays in most players, but not reliably in QuickTime on older Macs or iPads
   - AAC from the native layer on desktop
   - an FFmpeg sidecar on desktop, as the workplan suggests
   - export on another device
3. **Speed:** encoding, not rendering, is the cost (rendering is under 10% of the total). Software encoders on a 2-core runner are slower than real time, so export needs the progress bar and cancel that 11.3 already asks for. The reference devices set the real budget (18.3).
4. Mediabunny needs no changes. It's MPL-2.0, used unmodified, and recorded in `NOTICE`.

**Not covered:** Safari 26 itself and the reference iPad (needs #6); audio tracks (only probed, not encoded); export of a real production with transitions and captions (WP11.3, 11.4).

## 1.6 Tauri key path

**Task:** on Windows, store a key in Credential Manager and send a streamed Messages API request from Rust to the fake Claude server. Stream the events to the web UI, and prove the key never appears in the webview: no JS API returns it, and it doesn't appear in devtools. Code: `spikes/1.6-key-path/` (Rust in `src-tauri/`, page in `src/`, CI scripts in `scripts/`). Run: `.github/workflows/spikes.yml`, job "spike 1.6".

**How it works.**
- **The native layer:** reads the key from the OS store (`keyring` 3.6, Credential Manager on Windows, Keychain on macOS) only inside `prompter_send`, after a first-cut **policy enforcement point** has passed the request. The policy checks the models allowed for the mode, a 32,000-token ceiling, streaming, the SHA-256 of the pinned system prompt, a 10-a-minute cap, and anything key-shaped or auth-like in the body.
- **The reply:** it sends the request with the key added, and streams the reply to the page over a Tauri `Channel` in the transport contract's shape (#32). Each HTTP status maps to one error code, with at most two retries with backoff.
- **The test key:** CI stores a **random test key** that it makes itself; no real key is involved. The fake Claude server checks the key by its SHA-256 hash, so the key is never printed, and logs only whether it matched.
- **The scan:** CI collects everything the webview can see: the page's own report (its HTML, storage, window properties and every native reply), the live page through WebView2's DevTools port, and a full JS heap snapshot. A helper then scans all of it, plus the server log, for the key. The helper's own positive control finds a key planted in a file.

**Results (CI, 20 Oct 2026, windows-latest, WebView2 / Edge 154):**

| Check | Result |
|---|---|
| Rust unit tests (policy, SSE parsing, status codes, Credential Manager round trip) | 10 of 10 pass |
| Status reports the Prompter available, with no key in the reply | pass |
| A request streams to the page and ends, with the text whole | pass (284 ms, 8 events) |
| A request containing a key-shaped string | refused by policy, before the network |
| The wrong model for the mode / an unpinned system prompt | refused by the allowlist, before the network |
| Requests that reached the fake server | exactly 1, and it carried the stored key |
| The key in the page's report, the live page, the 2.8 MB heap snapshot, or the server log | **not found** in any (scanner proven on a planted key) |

**Findings for WP15.2 (S8) and WP13 (S7):**
1. **The design works as decided.** The webview builds the request, and the native layer checks it, adds the key and streams. The key never needs to be in web code, so no JS API returns it.
2. **Refusing before the network is cheap and testable.** The policy is plain Rust with unit tests, and the error codes match the transport contract. The real version adds tool-schema hashes, the per-day cap (24.5), policy-file settings and per-mode models from configuration.
3. **The DevTools heap-snapshot scan is a reusable test.** It belongs in WP15.2's CI and the WP18 self-test on every desktop build. The real app must **never** ship with the remote-debugging port, which the spike harness turns on.
4. `keyring` 4 now splits its stores into separate crates. The spike used 3.6 for a known API; S8 picks one for WP15.2.
5. The Tauri `--config` override let one harness embed a different page (spike 1.8) without code changes. That's useful for running the self-test (WP18.1) inside each webview.

**Not covered:** macOS Keychain and Android Keystore (the code is written for Keychain but only Windows was run); iOS; the native key wizard (the key was stored by the CI helper, not typed by a person); the human security review (recommended before the pilot).

## 1.2 Characters in Babylon.js (Alice model)

**Task:** convert three Alice models (a biped, a quadruped, a prop) to glTF with their joints. Load them in Babylon.js, and animate a turn of the head joint and a walk. Measure frame rate and memory on both reference devices, in Chrome, Safari and the Tauri app. Code: `spikes/1.2-models/`. Page: https://storystage.github.io/storystage2/1.2-models/

**What changed, and why.** Converting Alice's models needs S4's converter (`tools/convert-alice-models`, WP3b), which uses StoryStage 1's Java loader. And until CMU answers (WP17.1), Alice's models mustn't go into this public repository or onto the public spike pages. So the spike is in two halves:
1. **Now: a budget sweep with characters made in code.** A biped with VRM bone names (22 joints, or 52 with fingers) and a quadruped with Alice's joint set (27): one skinned mesh each, at a chosen triangle count, with two bone influences per vertex and a generated texture. Four presets, from 3 small characters to a crowd of 12, each turn their heads and walk. The page records frame rate, frame-time spread, stutters, draw calls, build time and memory, and **flags any measurement taken while the page was hidden** (browsers slow a hidden page to about a frame a second; that's what happened on the first local try).
2. **Later: the Alice models themselves.** The same page opens a `.glb` from the device, finds its joints by Alice or VRM name, and animates its head and walk. S4's converted models are tested that way, on the devices, without being published.

**Results so far (CI, 21 Oct 2026, SwiftShader: a CPU, no GPU, so a floor and not a budget):**

| Preset | Characters × triangles | Texture | Total triangles | Bones | Graphics memory (estimate) | fps | Frames over 50 ms in 5 s |
|---|---|---|---|---|---|---|---|
| small | 3 × 5k | 512 | 19k | 71 | 5 MB | 28.6 | 5 |
| medium | 5 × 20k | 1024 | 107k | 120 | 33 MB | 8.8 | 43 |
| large | 5 × 50k, fingers | 2048 | 269k | 210 | 124 MB | 6.4 | 31 |
| crowd | 12 × 20k | 1024 | 256k | 294 | 79 MB | 7.2 | 28 |

**For WP3.9 (S4) and WP5a (S3), once the devices have run it:** the triangle, bone and texture budgets per model and per scene come from the largest preset that holds 30 fps on the reference Chromebook at "low" (WP5 done-when). Until then, a working assumption is about 20k triangles and 1024 px textures per character, and no more than about 100k triangles per scene.

**Not covered yet:** the reference devices (#6); the three real Alice models (WP3b and WP17.1); Safari and the Tauri app on the devices. The Tauri harness from spike 1.6 can embed this page the same way it embedded 1.8.

## 1.3 whisper.cpp in WebAssembly

**Task:** the tiny model transcribes a 5-second request on both devices. Measure load time, transcription time and peak memory. Code: `spikes/1.3-whisper/`. Page: https://storystage.github.io/storystage2/1.3-whisper/

**How it works.**
- **The build:** CI builds **whisper.cpp v1.9.5** to WebAssembly with **Emscripten 6.0.13**, using whisper.cpp's own example. The only change is exporting Emscripten's file system, so the page can hand over the model.
- **The models:** the **tiny English model**, full (78 MB) and quantised q5_1 (32 MB). They come from whisper.cpp's model repository, are each checked against a pinned SHA-256, and are hosted beside the page, so devices load only from our site.
- **The clips:** a 5-second request made with espeak-ng ("Make the cat walk to the tree, and then wave hello."), and whisper.cpp's public-domain sample, President Kennedy in 1961.
- **The microphone:** a button records 5 seconds and transcribes it. The audio never leaves the tab.
- **Cross-origin isolation:** whisper uses threads, which on a web page need it. On GitHub Pages `coi-serviceworker` provides it.

**Results (CI, 22 Oct 2026, Chromium on a 4-core runner, software only):**

| Model | Memory (WebAssembly) | Model ready (after download) | Request: heard | Request: wrong words | Kennedy (4 s of speech in 11 s): heard | Kennedy: wrong words | Kennedy: time |
|---|---|---|---|---|---|---|---|
| tiny.en q5_1 (32 MB) | **644 MB** | 0.3 s | "make the catwalk to the tree and then wave the low." | 36% | exactly right | 0% | 5.0 s |
| tiny.en (78 MB) | **758 MB** | 0.4 s | "Make the catwalk to the tree and then wave below." | 27% | exactly right | 0% | 7.9 s |

The first transcription after loading took longer (13.4 s for the quantised model's first clip), so the 5-second request's times include warm-up. The device runs repeat each clip.

**Findings for WP14 (S7):**
1. **It works with no server.** whisper.cpp in WebAssembly transcribes in the page, and clear speech comes out right with the tiny model.
2. **Memory is the risk on a 4 GB Chromebook.** whisper.cpp's example reserves **512 MB at start** and grew to 644–758 MB. WP14.1 should try a smaller starting reservation, the quantised model, and freeing whisper after each request, and measure on the device (M1).
3. **The robotic test voice is hard for the tiny model** ("catwalk", "wave the low"). Children's real voices are the test that matters, so the M1 script records the owner's voice. The pilot should add children's voices, with consent (WP19).
4. **Cross-origin isolation** is needed for whisper's threads. The Tauri apps can set the headers themselves; the browser version needs them from its host (WP15.6), or the `coi-serviceworker` workaround.
5. **Licences:** whisper.cpp is MIT. OpenAI's Whisper model weights are MIT too, but check this for the shipped model in WP17. espeak-ng (GPL) was used only as a build tool to make the test clip, and isn't shipped.

**Not covered:** the reference devices (#6), and Safari and the Tauri webviews (the device runs cover Safari); children's voices; the base model (WP1.3 asks only for tiny).

## 1.7 Tauri Android on a Chromebook

**Task:** a Babylon.js scene and a Blockly workspace run in the Android build on the reference Chromebook. Record whether the school's device policy allows installing it. Code: `spikes/1.7-android/`. Run: `.github/workflows/spike-android.yml`.

**How it works.** It's a Tauri app with no native commands: one page with spike 1.2's walking characters (3 of them, 16.5k triangles) above spike 1.5's Alice-style Blockly workspace, so the code tested is the same as in those spikes. After 10 seconds the page prints one result line to the Android log. CI builds a **debug APK for ARM and x86_64**, then:
- boots an **Android 14 emulator** (x86_64, **4 GB**, software graphics)
- installs and starts the app
- reads the result line, takes a screenshot, and keeps the APK for the owner

**Results (CI, 22 Oct 2026):**

| Check | Result |
|---|---|
| The APK builds for ARM and x86_64 | yes (244 MB; a debug build, unstripped; a release build is far smaller) |
| Installs and starts on Android 14 | yes |
| WebGL2 in the app's WebView (Chrome 113 on that image) | yes |
| The scene animates | 20.9 fps, median 23 ms per frame, 12 frames over 50 ms in 10 s (software graphics) |
| Blockly draws its blocks | yes, all 8 |
| JS memory | 33 MB |

**Findings for WP15 (S8):**
1. **The Tauri Android build works for the studio's two heaviest libraries together**, Babylon.js and Blockly.
2. **Installing outside the Play Store isn't easy on ChromeOS.** A personal Chromebook needs its Android developer settings turned on (the M1 script has the steps), and a managed school Chromebook will usually allow Android apps only from **managed Google Play**. Distribution to schools therefore depends on the Play Store listing (WP15.5), and the IT-manager questions (#24) ask exactly whether Android apps are allowed.
3. **The WebView version depends on the device.** The emulator image had Chrome 113; a real Chromebook updates its Android WebView through Play. Record the real version in the M1 run.
4. The emulator in CI needed time limits on every wait, and `ANDROID_AVD_HOME` set, or it hung. That's noted in the workflow for whoever builds WP15's Android tests.

**Not covered:** the reference Chromebook (#6), and an ARM Chromebook; whether the school policy allows the install (#24); a release build's size.

## 23.1 Projection mapping: the surface bake renderer

**Task:** for each frame, render the scene from the audience's sweet spot, project that image onto the surface model, and unroll it into the surface's UV layout, giving one UV-space frame per surface. Prove it on a box and on a simple building front, and check the illusion from the sweet spot in a projector preview (WP23.1). Code: `spikes/23.1-projection/`. Run: `.github/workflows/spikes.yml`; the page is also on the spike site.

**How it works.** Each surface is a set of flat faces in metres. Its texture layout gives every face its own space in 0–1, in proportion to its real size, with a gap around each face (Pixera's rules, workplan WP23; unit-tested). Each frame:
1. **Show:** render the scene (the surface's own paint, plus a ball and a ring floating in front of it) from the sweet spot.
2. **Bake:** draw the surface flat in its texture layout. Each texel looks up its world point in the show picture, unless that point faces away from the audience or another part of the surface hides it (checked against a depth picture from the sweet spot).
3. **Check, once:** a virtual projector, standing somewhere else, sends out the surface wearing its baked texture (what Pixera or the classroom output plays). That light falls on a plain white model of the surface. The result is compared, pixel by pixel, with the show, from the sweet spot and from off to one side.

**Results (8 Nov 2026; Edge with software rendering on the owner's PC; CI keeps its own run as the `spike-23.1-results` artifact):**

| | Box (5 faces) | Building front (wall, porch, roof: 6 faces) |
|---|---|---|
| Texture | 1024², 310 texels per metre | 1024², 177 texels per metre |
| Bake one frame and read it back | 13 ms median | 16 ms median |
| From the sweet spot: projector-lit pixels that match (mean error out of 255) | 99.4% (1.5) | 99.2% (2.4) |
| From off to one side: pixels that match | 73% (21.1) | 78% (19.6) |
| Faces baked | front, right side, top: all; back and left side: none (the audience can't see them) | wall 84% (the porch hides the rest), porch front and roof 100%, porch top 100% |

**Findings for WP23 (S3, 23.3–23.9):**
1. **The bake works and is cheap.** One render plus one flat draw per surface per frame, about 15 ms in software. A 30-second show is well under a minute of baking, so 23.6's export can bake on the fly, frame by frame, as WP11's export already renders.
2. **The illusion holds only from the sweet spot.** Off to one side, things floating in front of the surface no longer line up (a quarter of the pixels differ). The Projection stage (23.4) should show the sweet spot and let learners walk the preview camera away from it.
3. **Faces the audience can't see are left empty** (the box's back, the wall behind the porch), and the export should say so rather than fill them. A second sweet spot, or a fill colour, is a later choice.
4. **One projector lights only what it sees.** The box's right side and a strip beside the porch stay dark in the preview. 23.4 should show projector shadows (the workplan already asks for them) and suggest a second projector, or one near the audience.
5. **Grazing faces need a slope-scaled depth bias.** The porch's top, seen almost edge on, first baked as stripes; dividing the bias by how squarely a face meets the camera fixed it (100% baked).
6. **The baked texture can't be sharper than the audience's picture.** The 512-pixel show picture gives stepped edges on a 1024 texture. Render the show at least as many pixels as the surface has texels where it's seen.
7. **The packing wastes space on cubes:** the box uses under half of its texture. A better packer, or a cross-shaped layout for boxes, belongs in 23.3.

**Not covered:** real projectors and real models (23.5); curved surfaces (only flat faces here); Babylon.js projection textures on spotlights for the preview, which 23.4 plans (this spike projects in its own shader); the Pixera build script (23.2, which needs a Windows PC with an NVIDIA graphics card and Pixera Creator).

## 23.2 Projection mapping: the Pixera build script

**Task:** a small script that talks to Pixera's API over TCP to add the exported media, create layers, create clips at the right times, create cues and save the project, recording which steps the API can't do (WP23.2). Also: does Pixera accept VP9 in WebM, and PNG sequences (for 23.6)? Code: `spikes/23.2-pixera/`. Its client and media tests run in `.github/workflows/spikes.yml`; the live run needs Pixera, so it was run by hand.

**How it works.** `make-package.ts` writes a test package: two surfaces, Wall and Box, each a 4-second, 25 fps PNG sequence at 480×270 (a coloured frame with a white bar that sweeps across once a second and a block added each second, so a wrong frame rate shows), the Wall again as VP9 in WebM (recorded in Edge), a WAV soundtrack, and three cues (Start, Play at 0 s; Hold, Pause at 2 s; End, Stop at 4 s). `build.ts` connects to Pixera's API port and builds the show: it checks every command it uses with `getHasFunction`, makes `Media/StoryStage/<title>`, adds the media, makes a timeline with a layer per item (sent to the screen of the same name if there is one), a clip at frame 0 at the media's own length, a cue layer and the cues, and saves the project under a new name. Each step and every request and reply go into a report.

**Results (21 Nov 2026; Pixera Creator 26.1 R 52, API revision 481, on the owner's Windows PC; checked in Pixera's preview through Windows desktop control):**

| | Result |
|---|---|
| Connection | JSON-RPC 2.0 over TCP, each message ended by `0xPX` ("JSON/TCP(dl)"). The port must be added in Settings > API first: Pixera listened on 1400 but answered nothing until it was |
| Commands | all 25 the script uses exist |
| VP9 in WebM | **imports with no dialog and plays correctly** (the frame at 0.5 s, on a flat screen, matches Edge's). Pixera read Edge's recording as 60 fps and 3.91 s, so its clip was 234 frames, not 240 |
| WAV | imports with no dialog; 4.000 s, a 240-frame clip |
| PNG sequence | **imports only when someone answers a dialog in Pixera** ("Import as Image Sequence?", asking the frame rate, 60 by default). The API call waits until it's answered. Answered with 25, each became one 4-second resource at 25 fps that plays at the right speed (seen at 0.52 s and 3.33 s) |
| Timeline | made and named; 60 fps, which the API can't change |
| Layers | made and named; sent to screens by name (Generic Box, Decoframe) |
| Clips | at frame 0, as long as their media in the timeline's frames |
| Cues | at the right frames (00:00:00:00, 00:00:02:00, 00:00:04:00) with Play, Pause and Stop; playing the timeline, the Pause cue stopped it at exactly 2 s |
| Save as | works, given a path ending `.avp` |

**Findings for WP23 (S3, 23.6 and 23.7):**
1. **The script works.** Everything the done-when asks for that the API has, it does, and the result plays.
2. **Video is the media for an unattended build.** VP9 in WebM goes in and plays with no one at Pixera. 23.6 should write it at a **constant frame rate equal to the show's**, and exactly the show's length: Edge's MediaRecorder writes neither, so the clip came out 6 frames short. Pixera also failed to make its own preview thumbnail of that file ("could not extract image" in its log), although it played.
3. **A PNG sequence needs the operator at Pixera,** to answer the frame-rate dialog once per surface; the script prints what to type and waits up to 10 minutes. "Remember my Choice" wasn't kept. A folder's "Watch Folder" setting has an "Auto Detect Image Sequence" option that might avoid the dialog; it wasn't tried. So PNG sequences stay possible (all versions can write them), with a step in the operator guide.
4. **Pixera Creator crashed three times** in the session (dumps in `C:\ProgramData\AV Stumpfl\Pixera\dumps`). Two came after sequence dialogs were answered for calls that had already timed out and closed their connection; when the call was still waiting, and when the sequence was imported by hand, it didn't crash. The script now waits; it's a likely cause, not a proven one, and worth reporting to AV Stumpfl with the dumps if it recurs.
5. **One call at a time, and only known commands.** Pixera answers a connection's calls in order, and never answers a command it doesn't have, so one wrong name stops that connection. The script checks every command with `getHasFunction` before using it.
6. **Times are in the timeline's frames.** A new timeline is 60 fps and the API can't set it, so the script reads the rate and places clips and cues from it; the show's own frame rate only matters to the media. The operator can change the timeline's FPS in its properties.
7. **`saveProjectAs` needs `.avp`.** Without it, Pixera wrote a file with no extension and took ".2" in "23.2" as one, naming the project "StoryStage spike 23". The script adds `.avp`.

**Still by hand in Pixera (the operator guide, 23.7):** import each surface's model and make it a screen, named as in the package, before running the script, so the layers find their screens (the API can't create or import screens); create and place projectors (the API only sets existing ones); set the timeline's frame rate if wanted; answer the image-sequence dialog for PNG sequences; map projectors to outputs and calibrate.

**Not covered:** real surfaces and projectors (23.5); HAP (the desktop app's FFmpeg sidecar, 23.6); Pixera's Watch Folder route for sequences; a multi-machine Pixera system (the API port was the local one).

## 23.10 Projection mapping: MapMap as well as, or instead of, Pixera

**Task:** a close look at MapMap 1.0.0-beta.1 (23 Nov 2026, GPL-3.0-or-later) as a destination for learners' projection exports: installing it in schools, which of 23.6's media it plays and keeps in step, whether StoryStage can write its project, how it sits beside 23.5, whether learners can use it, and the licence (the owner's request of 2 Dec 2026). Code: `spikes/23.10-mapmap/`.

**How it works.** `bake-frames.ts` asks spike 23.1's page for five seconds of the box (`?surface=box&frames=150`) and writes each frame of its texture layout as a PNG, with the layout. `encode.ts` makes the media 23.6 might export, all 1024², a constant 30 fps and 150 frames: H.264 in MP4, VP9 in WebM, HAP in QuickTime, and H.264 with the frame number burnt in. `projects.ts` writes a MapMap project for each: **one source, the whole texture layout as one video, and a layer for each face that turns towards the projector**, a 2×2 mesh from the face's rectangle in the video to its corners in the projector's 1920×1080 picture, as 23.1's virtual projector sees them (`geometry.ts`, unit-tested). Every face plays from the same video, so no face can drift from another. `osc.ts` sends MapMap an OSC message on this computer. MapMap's source and issues were read at the tag through GitHub's API.

**Results (2 Dec 2026; the owner's Windows PC, NVIDIA; MapMap 1.0.0-beta.1's Windows zip, and its dev branch as built by its own CI that morning, d0428cd2):**

| | Result |
|---|---|
| Installing on Windows | A 35 MB zip with MapMap.exe and its Qt and FFmpeg DLLs: unzip and run, **no installer and no administrator**. The program isn't code-signed, so a zip downloaded in a browser meets SmartScreen's warning (inferred: this one came through GitHub's CLI, with no mark of the web) |
| macOS, iPad, Chromebook | A universal dmg for macOS 13 or later, not tried (no Mac to hand); whether it's notarised is unknown. No iPad or Chromebook version |
| **beta.1 on Windows** | **Draws no picture at all**: the box's video, a PNG still and the owner's own import by hand all stay black, with hardware or software OpenGL, and nothing in its log. No issue reports it; MapMap's Windows build has had little use |
| **dev on Windows** | **Draws correctly.** Its drawing was rewritten with shaders after beta.1 ("Remove the legacy drawing calls", #621). Everything below is the dev build |
| The project StoryStage wrote | **Opens with both faces in place**, the top and the front, the right way up, mapped from the one video where the virtual projector sees them, with nothing placed by hand. The right side faces away from this projector and isn't mapped, as 23.1 found (its finding 4). The dev build reads beta.1's format |
| H.264 MP4, VP9 WebM, HAP | **All three show and play** through Qt Multimedia's FFmpeg back end (HAP decoded in software: "No HW decoder found"). A PNG still shows; image sequences aren't a source type |
| Playing | The project opened paused; OSC `/mapmap/play` (or the Play button) started it. It loops |
| Two players | Two sources of the same video, started together, stayed **one to three frames apart** (0.03–0.1 s) over several loops. Hence one video per projector, holding every face |

**What MapMap is** (from its source and issues; see also spike 23.2's table for Pixera):

| Area | MapMap 1.0.0-beta.1 |
|---|---|
| Mapping | Flat sources warped onto triangles, 2D meshes (a 2×2 mesh is a quad), and ellipses, on **one output window** (one projector, or one wide desktop). No surface model, no projectors, no calibration from a model, no edge blending |
| Timing | No timeline or cues (open requests #170, #273, #543). Each video has its own player and loops by itself |
| Sound | Each video plays its own sound; there's no separate sound source. So the soundtrack goes inside the show's video |
| Project file | JSON (`.mmp`), undocumented in beta.1: every property a string except ids, a source's x and y, and vertices; media paths absolute; layers[0] on top. **Dev's beta.2 documents it** (`docs/project-format.md`), writes plain numbers, reads paths relative to the project file, and adds the output resolution; it reads beta.1's files. So the format changes before 1.0, but towards what an export needs |
| Control | OSC over UDP 12345, from this computer only unless the operator allows the network: play, pause, rewind, layer and vertex moves, but not adding sources or layers, or opening and saving. An MCP server (off by default; HTTP on loopback with a token printed at launch; not in the Windows build) can do those. A missing file opens a modal "please locate" box |
| Learners | Undo and an undo history, a full keyboard shortcut list, a welcome window, seven languages (English, French, German, Spanish, Portuguese, Chinese). No accessibility names on its controls; the manual is dated |
| Health | Unmaintained from October 2022 to January 2026; then 286 commits in 2026, 198 of them in November, by its two original authors with Art Plus Code's support. 205 open issues, 3 open PRs. Its old mapmap.info domain now points elsewhere (#633): link to GitHub |
| Licence | GPL-3.0-or-later. StoryStage ships none of its code and links none: it would only write a project file and media, as MapMap's own converters do. No statement covers the file format either way (not legal advice; D checks) |

**Findings for WP23 (23.5, 23.6, 23.7, 23.9):**
1. **StoryStage can export a show that opens in MapMap ready mapped.** StoryStage already knows each face's place in the texture (23.3) and where the virtual projector sees it (23.4), which are exactly a MapMap layer's two meshes. Pixera's API can't import a surface or place a projector (23.2), so this is the one route where the operator starts from a mapped show and only nudges corners to fit the real box.
2. **It needs no API and no Windows-only step:** a project file and one video per projector, so every version could write it, the browser's included. The operator needs MapMap on Windows, macOS or Linux; not on an iPad or a Chromebook.
3. **One video per projector, holding every face and the soundtrack.** MapMap has no timeline and separate players drift by a frame or more, so 23.6's export for MapMap should be one video per projector (the texture layouts of every surface that projector lights, packed together) with the sound inside it. H.264 in MP4 is the safe choice; VP9 and HAP also play.
4. **Wait for MapMap 1.0, and write its documented format.** beta.1 draws nothing on Windows; the dev build does. Beta.2's format, with relative paths and the output size, is what an export should write; build it against 1.0 and test it on the reference Windows PC and a Mac first.
5. **MapMap overlaps 23.5 (classroom projection).** It does per-face warping onto a box from a free program on the same desktop. 23.5 could stay as planned (corner-pin and mesh warp in the app, nothing else to install), become a whole-output corner-pin only, with per-face mapping in MapMap, or become "Open in MapMap". That's the owner's choice.
6. **Fixed in spike 23.1:** its bake didn't move the ball and ring between frames (a render target drawn on its own doesn't update world matrices), so every frame was frame 0. Harmless to 23.1's check, which used one frame, but 23.6's export must update them; `place()` now does.

**Still by hand:** the box on a real projector and a second display (MapMap's `-F` fullscreen output), with the corners nudged to fit; macOS; sound in the video.

**Not covered:** multi-projector shows (one MapMap per projector, or one wide output); edge blending; MapMap 1.0 itself (not out yet); whether 11 to 18 year olds manage its interface, which needs a class.

## 14.3 Voices: the bundled speech engine

**Task:** choose the open-source speech engine bundled with StoryStage for speak line (decision 0068), on every platform including the browser, with voices for adults and children, men and women, and animals, after a licence and size check. Code: `spikes/14.3-voices/`. The licence check: `docs/spikes/tts-engines.md`. Run: `.github/workflows/spikes.yml`; the page is on the spike site.

**How it works.**
- **The engine:** Kokoro-82M (8-bit ONNX, Apache-2.0) runs in ONNX Runtime Web (MIT), WebAssembly only, in the page.
- **Pronunciation:** text becomes Kokoro's phonemes through HeadTTS's English phonemiser (MIT) and the CMU dictionary (BSD), not eSpeak NG (GPL-3). British voices get British pronunciations: our own rules over the CMU dictionary, Reece Dunn's RP list (BSD-2-Clause) for content words, and a short hand list (owner, 10 Nov).
- **What it does:** ten test lines are spoken in eight British voices, plus six presets (woman, man, girl, boy, small and big animal). The presets are made by shifting pitch and formants together, then restoring the length.
- **The intelligibility check:** whisper (tiny English, quantised, from spike 1.3) transcribes every clip, and the word error rate is counted.
- **Pinned assets:** every asset is fetched pinned by SHA-256 into `public/`, which git ignores.

**Results (10 Nov 2026):**

| | CI (GitHub runner, 4 cores, Chromium) | Owner's PC (Edge, 8 cores) |
|---|---|---|
| Model download | 86 MB, plus 0.5 MB a voice | same |
| Load (phonemiser, download, session) | 0.4 s, 3.0 s, 2.4 s | 0.4 s, 2.3 s, 2.2 s |
| Time to speak a line, as a multiple of its length | **1.9×** (median, every voice) | **1.5×** |
| whisper's word error rate, eight British voices | **0–5%** (mean per voice) | (no whisper locally) |
| Presets (woman, man, girl, boy, small and big animal) | 0% on 10 of 12 clips | |
| Making a preset from a line | under 0.1 s | same |

The few misses are mostly whisper's small model ("5s" for *five*, "brothers") and one word, *key*, which two voices blur ("cave", "KU"). The girl and big-animal presets inherit that from their base voices. For comparison, spike 1.3's robotic eSpeak NG request scored 27–36%.

**Findings for WP14b (14.3):**
1. **Kokoro is the only candidate that passes the licence check.**
   - Piper's British voice is built on research-only recordings ("lessac": no commercial use, no redistribution).
   - KittenTTS's models are under a revocable community licence with revenue limits.
   - The npm package `phonemizer`, which kokoro-js uses, is labelled Apache-2.0 but is eSpeak NG (GPL-3) inside.
2. **Lines must be prepared in advance.** Speaking takes 1.5–1.9× a line's own length on a PC, so slower still on a 4 GB Chromebook. Spec 06 section 4.6 already plans it: each line's sound is made in a worker as the code changes, and Rehearse and export reuse it.
3. **Understood almost perfectly.** It is far clearer than eSpeak NG, in every British voice, and the presets keep it.
4. **British pronunciations need our own rules,** because no British word list with a clean licence and enough words was found (`tts-engines.md` section 6). The rules and the RP list give Southern British on the test lines. The owner judges the accent by ear on the spike page; D may check the MFA UK list (CC BY 4.0) as a bigger source.
5. **Children's and animals' voices are made from adult voices.** That's because no openly licensed children's voice model exists. They stay as intelligible as the voice they come from. Whether they sound right is for the owner to judge by ear: the clips are in the CI artifact and on the page.
6. **For D (WP17):** Kokoro was partly trained on audio from closed commercial speech services (its model card). Whether those services' terms allow that needs checking before release. Credits for its CC BY training sets (Koniwa, SIWIS) and the RP list's notice go in `NOTICE` and the About screen.

**Not covered:**
- the reference Chromebook and iPad (memory and speed, #6);
- WebAssembly memory (browsers don't report it);
- a full British word list;
- the presets' sound, judged by people;
- lip sync (14.4).
