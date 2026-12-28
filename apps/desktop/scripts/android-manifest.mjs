// What the Android app's manifest needs beyond Tauri's template, for Play (D's store review, #993).
// Run after `tauri android init`, before the build.
//
// - The microphone, for talk to type (spec 06). The webview asks for it through wry, which asks
//   Android for RECORD_AUDIO and MODIFY_AUDIO_SETTINGS; Android refuses any permission the
//   manifest doesn't declare, so without these the learner only ever sees "StoryStage can't use
//   the microphone". A device without a microphone can still install the app.
// - Tablets and Chromebooks, not phones: the studio needs a window 1024 px wide (decision 0033),
//   and a phone would only show that StoryStage doesn't work on one (`note.tooNarrow`). Play doesn't
//   offer an app to small and normal screens when its manifest says it doesn't support them.
//
// The generated manifest is Tauri's template. If it changes shape, this fails rather than building
// an app without the change. Running it again gives the same manifest.
//
//   node apps/desktop/scripts/android-manifest.mjs [<gen/android folder>]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARK = '<!-- Made by apps/desktop/scripts/android-manifest.mjs -->';

const INTERNET = '    <uses-permission android:name="android.permission.INTERNET" />\n';

const ADDED = `    ${MARK}
    <!-- Talk to type (spec 06): the webview's microphone. Not required to install. -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />
    <!-- Tablets and Chromebooks, not phones: the studio needs 1024 px (decision 0033). -->
    <supports-screens
        android:smallScreens="false"
        android:normalScreens="false"
        android:largeScreens="true"
        android:xlargeScreens="true" />
`;

/** The manifest with the microphone's permissions and the screens the app supports. */
export function manifestForStores(text) {
  if (text.includes(MARK)) return text;
  if (text.split(INTERNET).length !== 2) {
    throw new Error("The manifest isn't Tauri's template as expected: no single INTERNET line.");
  }
  if (
    /RECORD_AUDIO|MODIFY_AUDIO_SETTINGS|android\.hardware\.microphone|<supports-screens/.test(text)
  ) {
    throw new Error(
      'The manifest already declares the microphone or its screens: check it by hand.',
    );
  }
  return text.split(INTERNET).join(INTERNET + ADDED);
}

/** Changes the generated project in `android` (`gen/android`). */
export function editManifest(android) {
  const file = join(android, 'app', 'src', 'main', 'AndroidManifest.xml');
  const before = readFileSync(file, 'utf8');
  const after = manifestForStores(before);
  if (after !== before) writeFileSync(file, after);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const android =
    process.argv[2] ?? fileURLToPath(new URL('../src-tauri/gen/android', import.meta.url));
  editManifest(android);
  console.log(`The manifest asks for the microphone and leaves out phones (${android}).`);
}
