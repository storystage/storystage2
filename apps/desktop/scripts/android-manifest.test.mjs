import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { NO_BACKUP_RULES, editManifest, manifestForStores } from './android-manifest.mjs';

// As Tauri 2.12's template makes it.
const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />

    <!-- AndroidTV support -->
    <uses-feature android:name="android.software.leanback" android:required="false" />

    <application
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name">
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
    const rest = out
      .replace(/ {4}<!-- Made by[\s\S]*?xlargeScreens="true" \/>\n/, '')
      .replace(/ {8}android:allowBackup[^\n]*\n {8}android:dataExtractionRules[^\n]*\n/, '')
      .replace(/ {8}<!-- No emoji font[\s\S]*?<\/provider>\n/, '');
    expect(rest).toBe(MANIFEST);
  });

  test("takes out only emoji2's start-up entry, inside <application>", () => {
    const out = manifestForStores(MANIFEST);
    const provider = /<provider[^>]*androidx\.startup\.InitializationProvider[\s\S]*?<\/provider>/;
    const [found] = out.match(provider);
    // The provider itself is merged, not removed: AndroidX's lifecycle library starts through it.
    expect(found).toContain('android:authorities="${applicationId}.androidx-startup"');
    expect(found.split('<meta-data')[0]).toContain('tools:node="merge"');
    expect(found.match(/tools:node="remove"/g)).toHaveLength(1);
    expect(found).toMatch(
      /android:name="androidx\.emoji2\.text\.EmojiCompatInitializer"\s+tools:node="remove"/,
    );
    expect(out.indexOf(found)).toBeGreaterThan(out.indexOf('<application'));
    expect(out.indexOf(found)).toBeLessThan(out.indexOf('</application>'));
  });

  test('lets Android copy nothing off the device', () => {
    const [application] = manifestForStores(MANIFEST).match(/<application[^>]*>/);
    expect(application).toContain('android:allowBackup="false"');
    expect(application).toContain('android:dataExtractionRules="@xml/no_backup"');
    // Android looks in each place by itself, for a backup and for a move to a new device.
    for (const kind of ['cloud-backup', 'device-transfer']) {
      const [, rules] = NO_BACKUP_RULES.match(new RegExp(`<${kind}>([^]*)</${kind}>`));
      const places = [...rules.matchAll(/<exclude domain="(\w+)" path="\." \/>/g)];
      expect(places.map(([, place]) => place)).toEqual([
        'root',
        'file',
        'database',
        'sharedpref',
        'external',
        'device_root',
        'device_file',
        'device_database',
        'device_sharedpref',
      ]);
      expect(rules).not.toContain('<include');
    }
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
    expect(() => manifestForStores(MANIFEST.replace('</application>', ''))).toThrow(/application/);
    const withStartup = MANIFEST.replace(
      '    </application>',
      '        <provider android:name="androidx.startup.InitializationProvider" />\n    </application>',
    );
    expect(() => manifestForStores(withStartup)).toThrow(/application/);
    const withBackup = MANIFEST.replace(
      '    <application\n',
      '    <application\n        android:allowBackup="true"\n',
    );
    expect(() => manifestForStores(withBackup)).toThrow(/backup/);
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
  expect(readFileSync(join(main, 'res', 'xml', 'no_backup.xml'), 'utf8')).toBe(NO_BACKUP_RULES);
  editManifest(android);
  expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toBe(out);
});
