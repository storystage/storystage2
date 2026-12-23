# M1 Spikes: manual test script (device runs)

**Gate:** each spike passes on the reference devices, or the plan changes (WP1.10). CI has already run each spike in its browsers (see `docs/spikes/REPORT.md`). This script adds the numbers only real devices can give. **Who:** the owner, on the reference Chromebook and iPad (WP1.1, #6), and a Windows PC. Results: `docs/test/results/M1-<date>.md`, with each device's model, OS version and browser version.

**The spike pages:** open **https://storystage.github.io/storystage2/** on each device. It lists the pages (published by `.github/workflows/spike-pages.yml`, owner's approval of 21 Oct 2026). They are static, collect nothing and load nothing from elsewhere; the index shows which build you're on.

Before each spike: close other apps and tabs, plug the device in, and note the battery level and whether it is warm. **Keep the page in view, with the screen on, until its results appear:** browsers pause a hidden page's animation, and spike 1.4 then never finishes.

## 1.2 Characters in Babylon.js (`spikes/1.2-models`)

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open the page in Chrome on the Chromebook, and in Safari on the iPad. Tap **Run the budget sweep** and keep the page in view for about 30 seconds. | Walking figures appear, four times, each time with more or bigger ones. The results show `"warning": null` (if not, run it again without switching away). | |
| 2 | For each of `small`, `medium`, `large` and `crowd`, note `fps`, `p95Ms`, `stutters` and `buildMs`. | ______ (copy the whole result into the results file) | |
| 3 | Does the motion look smooth to you in each? Where does it start to feel jerky? | ______ | |
| 4 | Only once S4 has converted Alice models (WP3b): tap **Choose file** and pick a converted `.glb` on the device. It stays on the device. | It loads, its head turns and its legs walk. Note `loadMs`, `fps` and `triangles`. Never put Alice's models on the shared site until the licence is cleared (WP17.1). | |

## 1.3 Speech to text on the device (`spikes/1.3-whisper`)

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open the page in Chrome on the Chromebook, and in Safari on the iPad, on Wi-Fi (the first visit downloads about 110 MB of model). It reloads itself once; that's expected. | The page says Ready. | |
| 2 | Tap **Run the test clips** and keep the page in view (a few minutes). | For each model: `loadMs`, `wasmMemoryMb`, and for each clip `heard`, `wordErrorRate` and `transcribeMs`. Copy the whole result into the results file. | |
| 3 | Choose the quantised model, tap **Talk for 5 seconds**, and say "make the dog jump, then turn around". Allow the microphone when asked. | `heard` is close to what you said. Note `transcribeMs`: ______. Repeat with the full model. | |
| 4 | Turn on airplane mode after step 1 and repeat step 3. | It still works: speech never needs the network once the model is on the device. | |

## 1.4 Interpreter and scheduler (`spikes/1.4-scheduler`)

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open the page in Chrome on the Chromebook, and in Safari on the iPad. Wait for the results to appear (under a minute). | `pixelsIdentical: true`, `statesIdentical: true`. | |
| 2 | Note `live.lookahead100ms`. | `lateCommands: 0`. Note `worstMarginMs` and `fps`: ______ | |
| 3 | Watch the two boxes while it runs. | The orange box stands still for the first second (it is "speaking", but this page has no sound and shows no words). Then both boxes move together, and the orange one turns three times. The motion looks smooth. | |

## 1.5 Both code editors (`spikes/1.5-editors`), by touch

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open `?editor=tiles`. With a finger, drag **do together** into the program, then **move** into it. | Drop places light up as you drag; the "Who moves?" menu appears when you let go. Answer it by touch. | |
| 2 | Drag **2** onto the "the dog" slot. | It won't go in, and nothing changes. | |
| 3 | Drag tiles around quickly for ten seconds. | Does it keep up with your finger? Note any stutter: ______ | |
| 4 | Open `?editor=blockly` and do 1–3 there. | Same behaviour. Note stutter, especially as a drag starts: ______ | |
| 5 | Which felt easier to use by touch, and why? (Your impression; the study decides later.) | ______ | |
| 6 | On a keyboard (the Chromebook): in `?editor=tiles`, Tab to **move**, press Enter, and answer the menu with the arrow keys and Enter. Then press Space on the new tile, Up, and Space again. | The tile is added, then moved, with the focus outline always visible. | |

## 1.7 The Android app on the Chromebook (`spikes/1.7-android`)

ChromeOS installs Android apps from the Play Store; installing one from a file needs its developer settings. Do this on **your own** Chromebook (the Acer), signed in with your own account, not on a school-managed one. **Before you start:** as far as I know from Google's guide ("Set up ADB for Android apps on ChromeOS"), turning ADB debugging on needs a restart, and **turning it off again needs a Powerwash, which erases the Chromebook**. So do this while the Acer has nothing on it you'd mind losing, and check Google's current guide first.

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | On a PC: GitHub → Actions → "Spike 1.7 (Android)" → the latest green run → Artifacts → download `spike-1.7-apk` and unzip it. | A file ending `universal-debug.apk`. Copy it to the Chromebook's Downloads folder (a USB stick or Google Drive). | |
| 2 | On the Chromebook: Settings → About ChromeOS → Developers → **Linux development environment** → Turn on (this takes a few minutes). Then in the same place: **Develop Android apps** → turn on **Enable ADB debugging**, and restart when asked. | A Linux terminal app appears. | |
| 3 | In the terminal: `sudo apt install -y adb`, then `adb connect arc` (accept the prompt that appears on screen), then `adb install ~/Downloads/` followed by the APK's name (move the APK into "Linux files" first if it isn't found). | `Success`. "StoryStage spike 1.7" appears in the launcher. | |
| 4 | Open it and keep it in view for 10 seconds. | Three figures walk above a Blockly workspace with tiles; then the numbers appear. Note `fps`, `p95Ms`, `stutters`, `jsHeapMb` and the Chrome version in `userAgent`: ______ | |
| 5 | Drag a Blockly tile by finger, and with the touchpad. | It drags smoothly, and the "Who moves?" menu appears when it lands. | |
| 6 | Leave ADB debugging on until all the M1 device runs are done. To turn it off afterwards, Powerwash the Chromebook (Settings → Advanced → Reset settings), which erases it. | | |

## 1.8 MP4 export (`spikes/1.8-mp4`)

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open the page in Chrome on the Chromebook. Wait for the result (up to a few minutes). | Note `probe.video.avc` and **`probe.aac`** (CI found AAC missing in Chrome on Linux; ChromeOS is the question): ______ | |
| 2 | Note `encode.totalMs` and `encode.speed`. | ______ | |
| 3 | Click **Download the clip** and play it in the Chromebook's own player. | It plays for 10 seconds: four coloured boxes circling, with the camera turning. | |
| 4 | Repeat 1–3 in Safari on the iPad, and play the clip in Photos or Files. | Same. Note `speed`: ______ | |

## Later spikes

1.9 (AR) is added here when S1 builds it. 1.6 (the key path) needs no device run: it ran on Windows in CI.

## Record

For each device: model, OS version, browser version, battery and warmth, and every number above. Then record go or no-go for each spike in its file in `docs/decisions/`.
