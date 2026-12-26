// Builds and changes the update manifests (spec 05 sections 4.2 to 4.4). Used by release.yml and
// channel.yml. The functions are tested in update-manifest.test.mjs.
//
//   node update-manifest.mjs build <version> <folder with bundles and .sig files> <out.json>
//   node update-manifest.mjs rollout <manifest.json> <percent>
//   node update-manifest.mjs rollback <good manifest.json> <bad version> ...
//   node update-manifest.mjs carry <new manifest.json> <the channel's manifest now.json>
//
// What people read comes from the environment, never the command line: NOTES (what's new) for
// `build`, and REASON (why it was withdrawn) for `rollback`. `build` also needs
// STORYSTAGE_UPDATER_PUBKEY, the public key in the app, and MAC, which is `true` if this release
// has a Mac app.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RELEASES = 'https://github.com/storystage/storystage2/releases/download';

/**
 * Which file serves which platform. The macOS build is universal, so it serves both. Tauri's
 * updater looks for `{os}-{arch}-{installer}` first, so an MSI install is updated with the MSI and
 * never with the per-user setup .exe; the plain Windows key is for builds that don't say.
 */
const BUNDLES = [
  { suffix: '-setup.exe', platforms: ['windows-x86_64', 'windows-x86_64-nsis'] },
  { suffix: '.msi', platforms: ['windows-x86_64-msi'] },
  { suffix: '.app.tar.gz', platforms: ['darwin-aarch64', 'darwin-x86_64'], mac: true },
];

/**
 * The version inside an update signature. Tauri's CLI writes it in the trusted comment, which the
 * signature covers: `timestamp:...\tfile:...\tversion:1.4.2`.
 */
export function signedVersion(signature) {
  const text = Buffer.from(signature, 'base64').toString('utf8');
  const comment = /^trusted comment: (.*)$/m.exec(text)?.[1] ?? '';
  const field = comment.split('\t').find((part) => part.startsWith('version:'));
  return field?.slice('version:'.length);
}

/**
 * The number of the key a signature was made with, or a public key's own. Both are Minisign's: two
 * letters, then the number, in the second line.
 */
export const keyNumber = (text) =>
  Buffer.from(Buffer.from(text, 'base64').toString('utf8').split('\n')[1] ?? '', 'base64')
    .subarray(2, 10)
    .toString('hex');

/** The app cuts longer text (4.5), so it would end in the middle of a sentence. */
const TEXT_LIMIT = 600;

/** Words for the person using the app: a few plain sentences, with no links or formatting. */
function plain(text, what) {
  const words = (text ?? '').trim();
  if (!words) throw new Error(`Give ${what}`);
  if ([...words].length > TEXT_LIMIT) throw new Error(`Cut ${what} to ${TEXT_LIMIT} characters`);
  if (/https?:|[<>]/i.test(words)) throw new Error(`Take links and tags out of ${what}`);
  return words;
}

/** A release's manifest from its bundles' names, and their signatures and sizes by name. */
export function buildManifest(version, names, signatures, sizes, notes, date, publicKey, withMac) {
  const ours = keyNumber(publicKey ?? '');
  if (ours.length !== 16) throw new Error('Give the public key in the app');
  const platforms = {};
  for (const { suffix, platforms: keys, mac } of BUNDLES) {
    const name = names.find((n) => n.endsWith(suffix));
    // Everything in the folder is published, so what nobody asked for stops the release.
    if (mac && !withMac) {
      if (name) throw new Error(`${name} isn't part of this release`);
      continue;
    }
    if (!name) throw new Error(`No bundle ending ${suffix}`);
    // GitHub changes spaces in the names of release files, so the URL would point at nothing.
    if (name.includes(' ')) throw new Error(`Rename ${name}: release files have no spaces`);
    const signature = signatures[name];
    if (!signature) throw new Error(`No signature for ${name}`);
    // The app refuses an update signed for another version (4.5), so it would reach nobody.
    const signed = signedVersion(signature);
    if (signed !== version) throw new Error(`${name} is signed for ${signed}, not ${version}`);
    // Tauri only warns of this, and every app would refuse the update.
    if (keyNumber(signature) !== ours) throw new Error(`${name} is signed with another key`);
    const bytes = sizes[name];
    if (!(bytes > 0)) throw new Error(`No size for ${name}`);
    const url = `${RELEASES}/v${version}/${encodeURIComponent(name)}`;
    for (const key of keys) platforms[key] = { signature, url, bytes };
  }
  return { version, notes: plain(notes, "what's new"), pub_date: date, platforms };
}

/**
 * `manifest`, still withdrawing what the channel's manifest `now` withdraws. A device may be on a
 * bad version for months, and a release's own manifest knows nothing of it.
 */
export function withWithdrawn(manifest, now) {
  const withdrawn = [...new Set([...(now.withdrawn ?? []), ...(manifest.withdrawn ?? [])])];
  if (withdrawn.length === 0) return manifest;
  if (withdrawn.includes(manifest.version)) throw new Error(`${manifest.version} was withdrawn`);
  const withdrawnReasons = { ...now.withdrawnReasons, ...manifest.withdrawnReasons };
  return { ...manifest, withdrawn, withdrawnReasons };
}

/** The same build, offered to `percent` of devices. */
export function withRollout(manifest, percent) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    throw new Error(`A rollout is a whole number from 0 to 100, not ${percent}`);
  }
  return { ...manifest, rollout: percent };
}

/**
 * The build to move to, with the bad versions withdrawn: the whole of a rollback (4.3). It may be
 * a newer one that mends them, and has to be where the film format has changed since.
 */
export function withRollback(goodManifest, badVersions, reason) {
  if (badVersions.length === 0) throw new Error('Name the version to withdraw');
  if (badVersions.includes(goodManifest.version)) {
    throw new Error(`${goodManifest.version} is the build being restored`);
  }
  // `v1.4.3` would match no device, and nobody would be told.
  const wrong = badVersions.find((version) => !/^\d+\.\d+\.\d+$/.test(version));
  if (wrong !== undefined) throw new Error(`Write ${wrong} as numbers only, like 1.4.3`);
  const withdrawn = [...new Set([...(goodManifest.withdrawn ?? []), ...badVersions])];
  const why = plain(reason, 'the reason');
  const withdrawnReasons = { ...goodManifest.withdrawnReasons };
  for (const version of badVersions) withdrawnReasons[version] = why;
  const restored = { ...goodManifest, withdrawn, withdrawnReasons };
  delete restored.rollout;
  return restored;
}

function main([command, ...args]) {
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  const write = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  if (command === 'build') {
    const [version, folder, out] = args;
    const names = readdirSync(folder);
    const signatures = Object.fromEntries(
      names
        .filter((name) => name.endsWith('.sig'))
        .map((name) => [name.slice(0, -4), readFileSync(join(folder, name), 'utf8').trim()]),
    );
    const sizes = Object.fromEntries(
      names.map((name) => [name, statSync(join(folder, name)).size]),
    );
    const date = new Date().toISOString();
    const { NOTES, STORYSTAGE_UPDATER_PUBKEY: key, MAC } = process.env;
    write(out, buildManifest(version, names, signatures, sizes, NOTES, date, key, MAC === 'true'));
  } else if (command === 'rollout') {
    const [path, percent] = args;
    write(path, withRollout(read(path), Number(percent)));
  } else if (command === 'rollback') {
    const [path, ...badVersions] = args;
    write(path, withRollback(read(path), badVersions, process.env.REASON));
  } else if (command === 'carry') {
    const [path, now] = args;
    write(path, withWithdrawn(read(path), read(now)));
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
