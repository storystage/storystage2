// Signs the Android release bundle with Play's upload key (WP15.5, spec 05 section 4.5), after
// `tauri android init`. Play App Signing keeps the key that signs what learners install; this is the
// upload key, which proves to Play that a bundle came from us.
//
// Tauri's guide writes the passwords into `keystore.properties`. Here the generated
// `app/build.gradle.kts` reads them from the environment instead, so no password is written to
// disk:
//
//   STORYSTAGE_UPLOAD_KEYSTORE           the keystore's path (store.yml decodes it from a secret)
//   STORYSTAGE_UPLOAD_KEYSTORE_PASSWORD  its password
//   STORYSTAGE_UPLOAD_KEY_ALIAS          the key's alias
//   STORYSTAGE_UPLOAD_KEY_PASSWORD       the key's password
//
// Without STORYSTAGE_UPLOAD_KEYSTORE the release build stays unsigned, as Tauri makes it.
//
//   node android-signing.mjs [gen/android]

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

const MARK = "// StoryStage: Play's upload key";

const SIGNING_CONFIGS = `    ${MARK}, from the environment (android-signing.mjs, WP15.5).
    signingConfigs {
        create("upload") {
            val keystore = System.getenv("STORYSTAGE_UPLOAD_KEYSTORE")
            if (keystore != null) {
                storeFile = file(keystore)
                storePassword = System.getenv("STORYSTAGE_UPLOAD_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("STORYSTAGE_UPLOAD_KEY_ALIAS")
                keyPassword = System.getenv("STORYSTAGE_UPLOAD_KEY_PASSWORD")
            }
        }
    }
`;

const RELEASE_SIGNING = `            if (System.getenv("STORYSTAGE_UPLOAD_KEYSTORE") != null) {
                signingConfig = signingConfigs.getByName("upload")
            }
`;

const BUILD_TYPES = '    buildTypes {\n';
const RELEASE = '        getByName("release") {\n';

/** The app's Gradle script with the upload key's signing added. Unchanged if it's there already. */
export function gradleForStores(text) {
  if (text.includes(MARK)) return text;
  if (text.includes('signingConfigs')) {
    throw new Error("build.gradle.kts already has signingConfigs: Tauri's template has changed");
  }
  for (const [name, anchor] of [
    ['buildTypes', BUILD_TYPES],
    ['the release build type', RELEASE],
  ]) {
    if (text.split(anchor).length !== 2) {
      throw new Error(`build.gradle.kts should have ${name} once: Tauri's template has changed`);
    }
  }
  return text
    .split(BUILD_TYPES)
    .join(SIGNING_CONFIGS + BUILD_TYPES)
    .split(RELEASE)
    .join(RELEASE + RELEASE_SIGNING);
}

/** Edits `app/build.gradle.kts` in the generated Android project. */
export function editGradle(android) {
  const file = join(android, 'app', 'build.gradle.kts');
  writeFileSync(file, gradleForStores(readFileSync(file, 'utf8')));
  return file;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const android = process.argv[2] ?? join(here, '../src-tauri/gen/android');
  console.log(
    `${editGradle(android)}: the release build signs with the upload key when it's given`,
  );
}
