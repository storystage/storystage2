# 0092 AR runs through native plugins on iPad and Android

- **Status:** settled
- **Decided:** 13 Dec 2026, by the owner (S1's four cards)
- **Source:** S1's review of the AR plugin contract, 13 Dec 2026, asked for by the owner after WP25 was joined to the AR work (0088)

## Decision

1. **Native AR on both platforms.** The StoryStage apps and the StoryStage Player run AR through a native plugin: ARKit on iPad and iPhone (21.3), and ARCore on Android (21.2).
   - The plugin runs the camera and tracking behind a see-through web view, where the stage draws the scene from the poses the plugin sends.
   - Chrome's WebXR stays, for the browser version on Android only. There, printed markers are found from the QR code in the page.
   - One contract in `@storystage/ar` hides the route, and one printed marker (a QR code inside a textured border) serves every route. Spec 11 section 3 has the details.
2. **A reference Android phone for WP25.** Trail visitors use their own phones, so Android AR in the Player is tested on a real device, not left as "works where supported" (0042). The owner had already bought an Android phone (told S1 on 13 Dec 2026); spike 1.9 first checks it is on Google's ARCore list (Google Play Services for AR installs and runs). Android tablets in AR design mode stay as 0042 says until the schools' answers (1.11).
3. **S8 builds the Android ARCore plugin**, as it already writes the apps' Kotlin plugins and runs the trails spike. S1 writes the contract and the iPad plugin, and reviews S8's plugin.
4. **Spike 1.9 tests the contract** after the launch and before WP21, as schedule item WP21s. It is widened to:
   - both platforms;
   - the drawing delay (3.2);
   - the marker generator and detection (3.4);
   - recording (3.5).

   S1 writes spec 11 section 3 first (done in this decision's pull request).

## Why

**Android's system WebView, which Tauri's Android app uses, has no WebXR.** WP21.2 planned WebXR in the Android app, but that runs only in the Chrome browser.

**No browser tracks printed images by default.**
- Chrome's image tracking has stayed behind a flag, and Chromium says it isn't pursuing it in its current form.
- The W3C group is discussing QR-code marker tracking instead.
- ARKit and ARCore both find printed images natively, with their printed size.

**Drawing the scene in the web view, over a native camera view, keeps one renderer: the stage.** Drawing it natively would need a second renderer for every scene.

## What follows

- **Google's ARCore notice:** Google requires apps using Google Play Services for AR to say so prominently, naming Google's privacy policy. The Player's aim of "no data collected" store labels (0088) and the DPIA (25.11) must account for it.
- **Android needs ARCore:** the Android app declares ARCore optional, so phones without it get the non-AR route (25.9).
- **Mixed-reality film (22.8)** is recorded natively, since the camera picture is in a native view.
- **The schedule:**
  - WP21s, spike 1.9: S1, 3 weeks after the launch.
  - WP21a, the ARCore plugin: S8, 3 weeks after the spike.
  - WP21 now waits for the spike. WP22b (the player's AR mode) and WP25a (the Player) wait for the ARCore plugin.
  - The release candidate, the launch and the pilot don't move.
  - With WP21 waiting for the spike, the forecast moves M13 from 12 Mar to 9 Apr 2027, and M14 from 1 Apr to 29 Apr 2027.

## Options set aside

- **Android via Chrome**, a web app installed from Chrome. Android's Player would then be a different app from iOS's, and markers would rely on finding the QR code in the browser.
- **Keep WebXR in the Android app (21.2 as written).** It wouldn't run in the WebView.
- **Draw AR scenes natively** (RealityKit, SceneView). That would be a second renderer, and taps, branching and captions would have to be built again.

## Added 26 Dec 2026: Babylon Native and Babylon React Native

The owner asked whether these had been studied. They hadn't, so S1 read both projects' documents and parts of Babylon Native's source that day (at `4e2b8b31`; Babylon React Native 2.0.10). Neither has been tried. Both are MIT. **The owner then agreed two points:**

1. **Neither is used for the apps.**
   - **They draw without a web page.** Blocks, the Storyboard and every other screen are web pages, so those would have to be built again, or sit in a web view over the scene. Babylon React Native also needs a React Native app, and ours are Tauri's.
   - **Babylon Native has gaps that matter here:** no sound, one finger only, and only some picture effects.
   - **It isn't settled.** It calls itself a public preview, in source form only, whose contract can still change.
   - **It may be no faster.** On an iPad a web view compiles JavaScript as it runs, and React Native may not. Babylon's own guide says that only measuring both would tell.
2. **Babylon Native is the fallback for drawing AR scenes,** if the see-through web view can't keep the scene and the camera picture together (spec 11, section 3.2). It isn't the second renderer set aside above, as it runs Babylon.js, so much of the stage's code could be used again. It has its own ARKit and ARCore support, printed images included. Babylon's guide names AR on iPad as the strongest case for Babylon React Native, for the same reason.

**It's tried only if it's needed.** Spike 1.9 measures the web view first. If that passes, nothing more is done. If it fails, S1 brings the owner the figures, and what a trial of Babylon Native would cost, before any is built. No dates change.
