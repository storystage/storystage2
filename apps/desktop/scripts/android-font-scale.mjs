// Keeps the studio open when the system's font size changes on Android (owner's decision, 2 Dec
// 2026; follow-up to #915). Run after `tauri android init`, before the build.
//
// Android recreates an activity for any configuration change it doesn't declare it handles, and
// Tauri gives a recreated activity a new webview, which loads the studio again at its start
// screen: saved work is kept, but the learner's place and undo history are not. Tauri's template
// handles rotation, the keyboard, window size, language and dark mode itself, but not font size.
//
// WebView takes the system's font size as its text zoom only when it is made (probe #922: at a
// font scale of 1.3, 16 px text shows at 20.8 px after a fresh start, and stays 16 px after a live
// change). So the activity declares `fontScale` and, when it changes, sets the webview's text zoom
// to match, as a fresh start would. Display size (`density`) is left to restart the studio:
// handled live, the page keeps its old layout size (#922).
//
// The generated files are Tauri's template. If it changes shape, this fails rather than building
// an app without the change. Running it again gives the same project.
//
//   node apps/desktop/scripts/android-font-scale.mjs [<gen/android folder>]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARK = '// Made by apps/desktop/scripts/android-font-scale.mjs';

const IMPORTS = 'import android.content.res.Configuration\nimport android.webkit.WebView\n';

const MEMBERS = `  ${MARK}: when the system's font size
  // changes, the studio stays open and its text follows, as it would on a fresh start.
  private var studio: WebView? = null

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    studio = webView
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    studio?.settings?.textZoom = (newConfig.fontScale * 100).toInt()
  }

`;

/** The manifest with `fontScale` among the main activity's `configChanges`. */
export function manifestWithFontScale(text) {
  const found = [...text.matchAll(/android:configChanges="([^"]*)"/g)];
  if (found.length !== 1) {
    throw new Error(`Expected one android:configChanges in the manifest, found ${found.length}.`);
  }
  const changes = found[0][1].split('|');
  if (changes.includes('fontScale')) return text;
  if (changes.includes('density')) {
    throw new Error('The manifest handles density, which leaves the page at its old size (#922).');
  }
  return text.replace(
    found[0][0],
    `android:configChanges="${[...changes, 'fontScale'].join('|')}"`,
  );
}

/** MainActivity.kt with the webview kept and its text zoom set when the font size changes. */
export function activityWithFontScale(text) {
  if (text.includes(MARK)) return text;
  const head = 'class MainActivity : TauriActivity() {\n';
  const imports = 'import android.os.Bundle\n';
  if (text.split(head).length !== 2 || text.split(imports).length !== 2) {
    throw new Error("MainActivity.kt isn't Tauri's template as expected.");
  }
  if (/onConfigurationChanged|onWebViewCreate/.test(text)) {
    throw new Error('MainActivity.kt already handles configuration or the webview.');
  }
  return text.replace(imports, imports + IMPORTS).replace(head, head + MEMBERS);
}

function find(folder, name) {
  return readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name === name)
    .map((entry) => join(entry.parentPath, entry.name));
}

function edit(file, change) {
  const before = readFileSync(file, 'utf8');
  const after = change(before);
  if (after !== before) writeFileSync(file, after);
}

/** Changes the generated project in `android` (`gen/android`). */
export function handleFontScale(android) {
  const main = join(android, 'app', 'src', 'main');
  edit(join(main, 'AndroidManifest.xml'), manifestWithFontScale);
  const activities = find(join(main, 'java'), 'MainActivity.kt');
  if (activities.length !== 1) {
    throw new Error(`Expected one MainActivity.kt, found ${activities.length}.`);
  }
  edit(activities[0], activityWithFontScale);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const android =
    process.argv[2] ?? fileURLToPath(new URL('../src-tauri/gen/android', import.meta.url));
  handleFontScale(android);
  console.log(`The main activity handles font size changes (${android}).`);
}
