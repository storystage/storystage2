import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { androidIcons, iosIcons, manifestWithRoundIcon } from './mobile-icons.mjs';

const ICONS = fileURLToPath(new URL('../src-tauri/icons', import.meta.url));

// As Tauri 2.12's template makes it.
const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name">
        <activity android:name=".MainActivity" android:exported="true">
        </activity>
    </application>
</manifest>
`;

const dirs = [];
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'mobile-icons-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the manifest', () => {
  test('adds the round icon below the launcher icon, as indented', () => {
    expect(manifestWithRoundIcon(MANIFEST)).toBe(
      MANIFEST.replace(
        '        android:icon="@mipmap/ic_launcher"\n',
        '        android:icon="@mipmap/ic_launcher"\n        android:roundIcon="@mipmap/ic_launcher_round"\n',
      ),
    );
  });

  test('gives the same manifest when run again', () => {
    const once = manifestWithRoundIcon(MANIFEST);
    expect(manifestWithRoundIcon(once)).toBe(once);
  });

  test('refuses a manifest that is not the template', () => {
    expect(() => manifestWithRoundIcon('<manifest/>')).toThrow(/found 0/);
    expect(() => manifestWithRoundIcon(MANIFEST + MANIFEST)).toThrow(/found 2/);
    expect(() =>
      manifestWithRoundIcon(MANIFEST.replace('@mipmap/ic_launcher"', '@drawable/logo"')),
    ).toThrow(/not @mipmap\/ic_launcher/);
    expect(() =>
      manifestWithRoundIcon(
        MANIFEST.replace(
          'android:label="@string/app_name"',
          'android:roundIcon="@mipmap/other"\n        android:label="@string/app_name"',
        ),
      ),
    ).toThrow(/another round icon/);
  });
});

function androidProject() {
  const android = folder();
  const main = join(android, 'app', 'src', 'main');
  // Two of the template's own: an icon ours replaces, and a drawable ours leaves alone.
  mkdirSync(join(main, 'res', 'mipmap-xxxhdpi'), { recursive: true });
  mkdirSync(join(main, 'res', 'drawable'), { recursive: true });
  writeFileSync(join(main, 'res', 'mipmap-xxxhdpi', 'ic_launcher.png'), "Tauri's icon");
  writeFileSync(join(main, 'res', 'drawable', 'ic_launcher_background.xml'), "Tauri's drawable");
  writeFileSync(join(main, 'AndroidManifest.xml'), MANIFEST);
  return { android, main, res: join(main, 'res') };
}

describe('Android', () => {
  test("puts every one of the repository's Android icons in the project", () => {
    const { android, main, res } = androidProject();
    const copied = androidIcons(android);
    expect(copied).toContain('mipmap-anydpi-v26/ic_launcher.xml');
    expect(copied).toContain('values/ic_launcher_background.xml');
    for (const name of copied) {
      expect(readFileSync(join(res, name))).toEqual(readFileSync(join(ICONS, 'android', name)));
    }
    expect(readFileSync(join(res, 'drawable', 'ic_launcher_background.xml'), 'utf8')).toBe(
      "Tauri's drawable",
    );
    expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toBe(
      manifestWithRoundIcon(MANIFEST),
    );
  });

  test('gives the same project when run again', () => {
    const { android, main } = androidProject();
    androidIcons(android);
    androidIcons(android);
    expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toBe(
      manifestWithRoundIcon(MANIFEST),
    );
  });

  test('copies nothing from an icon folder without the adaptive icon', () => {
    const { android, main, res } = androidProject();
    const icons = folder();
    mkdirSync(join(icons, 'mipmap-xxxhdpi'));
    writeFileSync(join(icons, 'mipmap-xxxhdpi', 'ic_launcher.png'), 'ours');
    expect(() => androidIcons(android, icons)).toThrow(/mipmap-anydpi-v26/);
    expect(readFileSync(join(res, 'mipmap-xxxhdpi', 'ic_launcher.png'), 'utf8')).toBe(
      "Tauri's icon",
    );
    expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toBe(MANIFEST);
  });
});

function appleProject(images) {
  const apple = folder();
  const set = join(apple, 'Assets.xcassets', 'AppIcon.appiconset');
  mkdirSync(set, { recursive: true });
  writeFileSync(join(set, 'Contents.json'), JSON.stringify({ images, info: { version: 1 } }));
  return { apple, set };
}

describe('iPad', () => {
  test("puts the repository's iPad icons in the icon set, keeping its Contents.json", () => {
    const { apple, set } = appleProject([
      { filename: 'AppIcon-76x76@2x.png', idiom: 'ipad', scale: '2x', size: '76x76' },
      { filename: 'AppIcon-512@2x.png', idiom: 'ios-marketing', scale: '1x', size: '1024x1024' },
    ]);
    const contents = readFileSync(join(set, 'Contents.json'), 'utf8');
    const copied = iosIcons(apple);
    expect(copied).toContain('AppIcon-83.5x83.5@2x.png');
    for (const name of copied) {
      expect(readFileSync(join(set, name))).toEqual(readFileSync(join(ICONS, 'ios', name)));
    }
    expect(readFileSync(join(set, 'Contents.json'), 'utf8')).toBe(contents);
  });

  test('refuses an icon set that names a file we have not made', () => {
    const { apple } = appleProject([{ filename: 'AppIcon-1024x1024@1x.png', idiom: 'universal' }]);
    expect(() => iosIcons(apple)).toThrow(/AppIcon-1024x1024@1x\.png/);
  });

  test('refuses a project without the icon set', () => {
    expect(() => iosIcons(folder())).toThrow(/Contents\.json/);
  });
});
