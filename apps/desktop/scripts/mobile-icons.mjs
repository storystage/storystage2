// Puts StoryStage's own icons into the generated Android and Xcode projects. Run after
// `tauri android init` or `tauri ios init`, before the build.
//
// `tauri icon` (apps/desktop/scripts/make-icons.mjs, #934) writes the mobile icons to
// `src-tauri/icons/android` and `src-tauri/icons/ios` when the generated projects don't exist, and
// `tauri android init` and `tauri ios init` never copy them: the projects come with Tauri's own
// icons. `gen/` isn't committed, so without this the apps CI builds carry Tauri's icons.
//
// - Android: `icons/android` is copied over the project's `res/`. Its PNGs take the place of the
//   template's, of the same names; its adaptive icon (`mipmap-anydpi-v26`) and background colour
//   are added. The manifest gains `android:roundIcon`, beside its `android:icon`, so a launcher
//   that asks for a round icon gets #934's round one.
// - iPad: `icons/ios` is copied into `Assets.xcassets/AppIcon.appiconset`, and every file its
//   `Contents.json` names must be one of ours.
//
// The generated files are Tauri's template. If it changes shape, this fails rather than building
// an app with Tauri's icons. Running it again gives the same project.
//
//   node apps/desktop/scripts/mobile-icons.mjs android|ios [<gen/android or gen/apple folder>]
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICONS = fileURLToPath(new URL('../src-tauri/icons', import.meta.url));
const ROUND = 'android:roundIcon="@mipmap/ic_launcher_round"';

/** The manifest with the round icon beside the launcher icon. */
export function manifestWithRoundIcon(text) {
  const icons = [...text.matchAll(/android:icon="([^"]*)"/g)];
  if (icons.length !== 1) {
    throw new Error(`Expected one android:icon in the manifest, found ${icons.length}.`);
  }
  if (icons[0][1] !== '@mipmap/ic_launcher') {
    throw new Error(`The manifest's icon is ${icons[0][1]}, not @mipmap/ic_launcher.`);
  }
  const rounds = [...text.matchAll(/android:roundIcon="([^"]*)"/g)];
  if (rounds.length === 1 && rounds[0][0] === ROUND) return text;
  if (rounds.length) throw new Error('The manifest already names another round icon.');
  // On the icon's own line, indented as it is.
  const line = text.match(/^([ \t]*)android:icon="@mipmap\/ic_launcher"/m);
  if (!line) throw new Error("The manifest's android:icon isn't on a line of its own.");
  return text.replace(line[0], `${line[0]}\n${line[1]}${ROUND}`);
}

function files(folder) {
  return readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split('\\').join('/'));
}

function copyAll(from, to) {
  const names = files(from);
  for (const name of names) {
    mkdirSync(join(to, name, '..'), { recursive: true });
    copyFileSync(join(from, name), join(to, name));
  }
  return names;
}

/** Puts the Android icons into `android` (`gen/android`). Gives the files copied. */
export function androidIcons(android, icons = join(ICONS, 'android')) {
  const main = join(android, 'app', 'src', 'main');
  const res = join(main, 'res');
  if (!existsSync(res)) throw new Error(`No res folder at ${res}.`);
  const manifest = join(main, 'AndroidManifest.xml');
  const before = readFileSync(manifest, 'utf8');
  const after = manifestWithRoundIcon(before);
  const ours = files(icons);
  for (const needed of [
    'mipmap-anydpi-v26/ic_launcher.xml',
    'mipmap-xxxhdpi/ic_launcher.png',
    'mipmap-xxxhdpi/ic_launcher_round.png',
    'values/ic_launcher_background.xml',
  ]) {
    if (!ours.includes(needed)) throw new Error(`${icons} has no ${needed}.`);
  }
  const copied = copyAll(icons, res);
  if (after !== before) writeFileSync(manifest, after);
  return copied;
}

/** Puts the iPad icons into `apple` (`gen/apple`). Gives the files copied. */
export function iosIcons(apple, icons = join(ICONS, 'ios')) {
  const set = join(apple, 'Assets.xcassets', 'AppIcon.appiconset');
  const contents = join(set, 'Contents.json');
  if (!existsSync(contents)) throw new Error(`No Contents.json at ${set}.`);
  const ours = new Set(files(icons));
  const named = JSON.parse(readFileSync(contents, 'utf8'))
    .images.map((image) => image.filename)
    .filter(Boolean);
  const missing = named.filter((name) => !ours.has(name));
  if (missing.length) throw new Error(`${icons} has no ${missing.join(', ')}.`);
  if (!named.length) throw new Error("The app icon set's Contents.json names no files.");
  return copyAll(icons, set);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [platform, folder] = process.argv.slice(2);
  const gen = (name) =>
    folder ?? fileURLToPath(new URL(`../src-tauri/gen/${name}`, import.meta.url));
  if (platform === 'android') {
    const copied = androidIcons(gen('android'));
    console.log(`StoryStage's Android icons are in the project (${copied.length} files).`);
  } else if (platform === 'ios') {
    const copied = iosIcons(gen('apple'));
    console.log(`StoryStage's iPad icons are in the project (${copied.length} files).`);
  } else {
    throw new Error('Say android or ios.');
  }
}
