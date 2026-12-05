import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { editGradle, gradleForStores } from './android-signing.mjs';

// The parts of Tauri 2.12.3's `app/build.gradle.kts` template the edit relies on, as rendered.
const GRADLE = `android {
    compileSdk = 37
    namespace = "org.storystage.storystage2"
    defaultConfig {
        applicationId = "org.storystage.storystage2"
    }
    buildTypes {
        getByName("debug") {
            isDebuggable = true
        }
        getByName("release") {
            optimization {
               enable = true
            }
        }
    }
}
`;

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('gradleForStores', () => {
  test('adds the upload key, read from the environment, before the build types', () => {
    const out = gradleForStores(GRADLE);
    expect(out.indexOf('signingConfigs {')).toBeLessThan(out.indexOf('    buildTypes {'));
    expect(out).toContain('create("upload")');
    for (const name of [
      'STORYSTAGE_UPLOAD_KEYSTORE',
      'STORYSTAGE_UPLOAD_KEYSTORE_PASSWORD',
      'STORYSTAGE_UPLOAD_KEY_ALIAS',
      'STORYSTAGE_UPLOAD_KEY_PASSWORD',
    ]) {
      expect(out).toContain(`System.getenv("${name}")`);
    }
  });

  test('signs only the release build, and only when the keystore is given', () => {
    const out = gradleForStores(GRADLE);
    const release = out.slice(out.indexOf('getByName("release") {'));
    expect(release).toMatch(
      /^getByName\("release"\) \{\n {12}if \(System\.getenv\("STORYSTAGE_UPLOAD_KEYSTORE"\) != null\) \{\n {16}signingConfig = signingConfigs\.getByName\("upload"\)/,
    );
    const debug = out.slice(out.indexOf('getByName("debug")'), out.indexOf('getByName("release")'));
    expect(debug).not.toContain('signingConfig');
  });

  test('writes no password or path into the file', () => {
    const out = gradleForStores(GRADLE);
    expect(out).not.toMatch(/storePassword = "/);
    expect(out).not.toMatch(/keyPassword = "/);
    expect(out).not.toContain('keystore.properties');
  });

  test('is the same when run twice', () => {
    expect(gradleForStores(gradleForStores(GRADLE))).toBe(gradleForStores(GRADLE));
  });

  test("stops if Tauri's template changes", () => {
    expect(() =>
      gradleForStores(GRADLE.replace('    buildTypes {\n', '    buildTypes{\n')),
    ).toThrow('buildTypes');
    expect(() =>
      gradleForStores(GRADLE.replace('getByName("release")', 'named("release")')),
    ).toThrow('release');
    expect(() =>
      gradleForStores(GRADLE.replace('android {\n', 'android {\n    signingConfigs {}\n')),
    ).toThrow('signingConfigs');
  });
});

describe('editGradle', () => {
  test('edits app/build.gradle.kts in the generated project', () => {
    const android = mkdtempSync(join(tmpdir(), 'android-signing-'));
    dirs.push(android);
    mkdirSync(join(android, 'app'));
    writeFileSync(join(android, 'app', 'build.gradle.kts'), GRADLE);
    editGradle(android);
    expect(readFileSync(join(android, 'app', 'build.gradle.kts'), 'utf8')).toBe(
      gradleForStores(GRADLE),
    );
  });
});
