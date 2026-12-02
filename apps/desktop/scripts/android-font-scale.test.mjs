import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  activityWithFontScale,
  handleFontScale,
  manifestWithFontScale,
} from './android-font-scale.mjs';

// As Tauri 2.12's template makes them.
const CHANGES =
  'orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode';
const MANIFEST = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application>
        <activity
            android:configChanges="${CHANGES}"
            android:launchMode="singleTask"
            android:name=".MainActivity"
            android:exported="true">
        </activity>
    </application>
</manifest>
`;
const ACTIVITY = `package org.storystage.storystage2

import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }
}
`;

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the manifest', () => {
  test('adds fontScale to what the activity handles, and nothing else', () => {
    const out = manifestWithFontScale(MANIFEST);
    expect(out).toBe(MANIFEST.replace(CHANGES, `${CHANGES}|fontScale`));
    expect(out).not.toMatch(/density/);
  });

  test('gives the same manifest when run again', () => {
    const once = manifestWithFontScale(MANIFEST);
    expect(manifestWithFontScale(once)).toBe(once);
  });

  test('refuses a manifest that is not the template', () => {
    expect(() => manifestWithFontScale('<manifest/>')).toThrow(/found 0/);
    expect(() => manifestWithFontScale(MANIFEST + MANIFEST)).toThrow(/found 2/);
    expect(() => manifestWithFontScale(MANIFEST.replace('uiMode', 'uiMode|density'))).toThrow(
      /density/,
    );
  });
});

describe('MainActivity', () => {
  test('keeps the webview and sets its text zoom when the font size changes', () => {
    const out = activityWithFontScale(ACTIVITY);
    expect(out).toContain(
      'import android.content.res.Configuration\nimport android.webkit.WebView\n',
    );
    expect(out).toContain(
      'override fun onWebViewCreate(webView: WebView) {\n    super.onWebViewCreate(webView)\n    studio = webView',
    );
    expect(out).toContain('studio?.settings?.textZoom = (newConfig.fontScale * 100).toInt()');
    // The template's own code is kept as it was.
    expect(out).toContain(
      '  override fun onCreate(savedInstanceState: Bundle?) {\n    enableEdgeToEdge()',
    );
    expect(out.match(/^class MainActivity/gm)).toHaveLength(1);
  });

  test('gives the same activity when run again', () => {
    const once = activityWithFontScale(ACTIVITY);
    expect(activityWithFontScale(once)).toBe(once);
  });

  test('refuses an activity that is not the template', () => {
    expect(() => activityWithFontScale('class MainActivity : AppCompatActivity() {\n}\n')).toThrow(
      /template/,
    );
    const handled = ACTIVITY.replace(
      '  override fun onCreate',
      '  override fun onConfigurationChanged(c: Configuration) {}\n  override fun onCreate',
    );
    expect(() => activityWithFontScale(handled)).toThrow(/already/);
  });
});

test('changes the generated project in place', () => {
  const android = mkdtempSync(join(tmpdir(), 'font-scale-'));
  dirs.push(android);
  const main = join(android, 'app', 'src', 'main');
  const java = join(main, 'java', 'org', 'storystage', 'storystage2');
  mkdirSync(java, { recursive: true });
  writeFileSync(join(main, 'AndroidManifest.xml'), MANIFEST);
  writeFileSync(join(java, 'MainActivity.kt'), ACTIVITY);
  handleFontScale(android);
  handleFontScale(android);
  expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toContain(
    `${CHANGES}|fontScale"`,
  );
  expect(readFileSync(join(java, 'MainActivity.kt'), 'utf8')).toBe(activityWithFontScale(ACTIVITY));
});
