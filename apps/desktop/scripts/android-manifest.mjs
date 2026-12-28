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
// - No emoji font from Google Play services (spec 05, 4.5). AndroidX's appcompat brings in `emoji2`,
//   which asks Play services for one as the app opens. Android then ties the app to Play services,
//   and closes it whenever they restart to update themselves. The webview draws its own emoji, so
//   nothing in the studio needs that font. Only this start-up entry goes: AndroidX's lifecycle
//   library starts through the same provider, and stays.
//
// The generated manifest is Tauri's template. If it changes shape, this fails rather than building
// an app without the change. Running it again gives the same manifest.
//
//   node apps/desktop/scripts/android-manifest.mjs [<gen/android folder>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

const APPLICATION = '    <application\n';
const APPLICATION_END = '    </application>\n';

// Films and the class list stay on the device (spec 05, 6.1). `allowBackup` stops the copy in the
// person's Google account. From Android 12 it doesn't stop a move to a new device: the rules do.
const NO_BACKUP = `        android:allowBackup="false"
        android:dataExtractionRules="@xml/no_backup"
`;

// Android looks in each of these places by itself, so leaving out `root` alone isn't enough.
const PLACES = ['root', 'file', 'database', 'sharedpref'];
const LEFT_OUT = [...PLACES, 'external', ...PLACES.map((place) => `device_${place}`)]
  .map((place) => `        <exclude domain="${place}" path="." />\n`)
  .join('');

/** What Android may copy off the device: nothing. */
export const NO_BACKUP_RULES = `<?xml version="1.0" encoding="utf-8"?>
${MARK}
<data-extraction-rules>
    <cloud-backup>
${LEFT_OUT}    </cloud-backup>
    <device-transfer>
${LEFT_OUT}    </device-transfer>
</data-extraction-rules>
`;

const NO_EMOJI_FONT = `        <!-- No emoji font from Google Play services, whose restarts would close the app (spec 05, 4.5). -->
        <provider
            xmlns:tools="http://schemas.android.com/tools"
            android:name="androidx.startup.InitializationProvider"
            android:authorities="\${applicationId}.androidx-startup"
            android:exported="false"
            tools:node="merge">
            <meta-data
                android:name="androidx.emoji2.text.EmojiCompatInitializer"
                tools:node="remove" />
        </provider>
`;

/** The manifest with the microphone, the app's screens, no backup, and no emoji font asked for. */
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
  if (text.split(APPLICATION_END).length !== 2 || text.includes('androidx.startup')) {
    throw new Error("The manifest isn't Tauri's template as expected: check its <application>.");
  }
  if (
    text.split(APPLICATION).length !== 2 ||
    /allowBackup|dataExtractionRules|fullBackupContent/.test(text)
  ) {
    throw new Error("The manifest isn't Tauri's template as expected: check its backup settings.");
  }
  return text
    .split(INTERNET)
    .join(INTERNET + ADDED)
    .split(APPLICATION)
    .join(APPLICATION + NO_BACKUP)
    .split(APPLICATION_END)
    .join(NO_EMOJI_FONT + APPLICATION_END);
}

/** Changes the generated project in `android` (`gen/android`). */
export function editManifest(android) {
  const main = join(android, 'app', 'src', 'main');
  const file = join(main, 'AndroidManifest.xml');
  const before = readFileSync(file, 'utf8');
  const after = manifestForStores(before);
  if (after !== before) writeFileSync(file, after);
  mkdirSync(join(main, 'res', 'xml'), { recursive: true });
  writeFileSync(join(main, 'res', 'xml', 'no_backup.xml'), NO_BACKUP_RULES);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const android =
    process.argv[2] ?? fileURLToPath(new URL('../src-tauri/gen/android', import.meta.url));
  editManifest(android);
  console.log(
    `The manifest asks for the microphone, and leaves out phones, backup and the emoji font (${android}).`,
  );
}
