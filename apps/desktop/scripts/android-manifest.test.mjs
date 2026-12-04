import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { editManifest, manifestForStores } from './android-manifest.mjs';

// As Tauri 2.12's template makes it.
const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />

    <!-- AndroidTV support -->
    <uses-feature android:name="android.software.leanback" android:required="false" />

    <application android:icon="@mipmap/ic_launcher">
    </application>
</manifest>
`;

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('manifestForStores', () => {
  test('asks for the microphone, without requiring one', () => {
    const out = manifestForStores(MANIFEST);
    expect(out).toContain('<uses-permission android:name="android.permission.RECORD_AUDIO" />');
    expect(out).toContain(
      '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    );
    expect(out).toContain(
      '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
    );
  });

  test('leaves out small and normal screens (phones), keeps large and extra large', () => {
    const out = manifestForStores(MANIFEST);
    expect(out).toMatch(/<supports-screens[^>]*android:smallScreens="false"/);
    expect(out).toMatch(/<supports-screens[^>]*android:normalScreens="false"/);
    expect(out).toMatch(/<supports-screens[^>]*android:largeScreens="true"/);
    expect(out).toMatch(/<supports-screens[^>]*android:xlargeScreens="true"/);
  });

  test('goes inside <manifest>, before <application>, and keeps the rest', () => {
    const out = manifestForStores(MANIFEST);
    expect(out.indexOf('RECORD_AUDIO')).toBeGreaterThan(out.indexOf('INTERNET'));
    expect(out.indexOf('<supports-screens')).toBeLessThan(out.indexOf('<application'));
    expect(out.replace(/ {4}<!-- Made by[\s\S]*?xlargeScreens="true" \/>\n/, '')).toBe(MANIFEST);
  });

  test('running it again changes nothing', () => {
    const once = manifestForStores(MANIFEST);
    expect(manifestForStores(once)).toBe(once);
  });

  test("fails if the template isn't as expected", () => {
    expect(() => manifestForStores(MANIFEST.replace(/ {4}<uses-permission[^\n]*\n/, ''))).toThrow(
      /INTERNET/,
    );
    const withMic = MANIFEST.replace(
      '<application',
      '<uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <application',
    );
    expect(() => manifestForStores(withMic)).toThrow(/already/);
    const withScreens = MANIFEST.replace('<application', '<supports-screens />\n    <application');
    expect(() => manifestForStores(withScreens)).toThrow(/already/);
  });
});

test('editManifest changes the generated project in place', () => {
  const android = mkdtempSync(join(tmpdir(), 'manifest-'));
  dirs.push(android);
  const main = join(android, 'app', 'src', 'main');
  mkdirSync(main, { recursive: true });
  writeFileSync(join(main, 'AndroidManifest.xml'), MANIFEST);
  editManifest(android);
  const out = readFileSync(join(main, 'AndroidManifest.xml'), 'utf8');
  expect(out).toBe(manifestForStores(MANIFEST));
  editManifest(android);
  expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toBe(out);
});
