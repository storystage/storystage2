import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  buildManifest,
  signedVersion,
  withRollback,
  withRollout,
  withWithdrawn,
} from './update-manifest.mjs';

const base64 = (text) => Buffer.from(text).toString('base64');
/** A signature laid out as Tauri's CLI writes it, with stand-ins for the signed parts. */
const sign = (
  file,
  comment = `timestamp:1700000000\tfile:${file}\tversion:1.4.2`,
  key = 'OurKey-1',
) =>
  base64(
    `untrusted comment: signature from tauri secret key\n${base64(`ED${key}signed`)}\ntrusted comment: ${comment}\nBBBB\n`,
  );
const PUBLIC_KEY = base64(
  `untrusted comment: minisign public key: 1\n${base64('EdOurKey-1public')}\n`,
);

const names = [
  'StoryStage-2_1.4.2_x64-setup.exe',
  'StoryStage-2_1.4.2_x64-setup.exe.sig',
  'StoryStage-2_1.4.2_x64_en-US.msi',
  'StoryStage-2_1.4.2_x64_en-US.msi.sig',
  'StoryStage-2.app.tar.gz',
  'StoryStage-2.app.tar.gz.sig',
];
const signatures = {
  'StoryStage-2_1.4.2_x64-setup.exe': sign('setup.exe'),
  'StoryStage-2_1.4.2_x64_en-US.msi': sign('msi'),
  'StoryStage-2.app.tar.gz': sign('app.tar.gz'),
};
const sizes = {
  'StoryStage-2_1.4.2_x64-setup.exe': 645_000_000,
  'StoryStage-2_1.4.2_x64_en-US.msi': 700_000_000,
  'StoryStage-2.app.tar.gz': 610_000_000,
};
const NOTES = 'Longer films in 4K. You can drag things while a film plays.';
const build = (
  version,
  n = names,
  s = signatures,
  notes = NOTES,
  z = sizes,
  key = PUBLIC_KEY,
  mac = true,
) => buildManifest(version, n, s, z, notes, '2026-11-01T00:00:00.000Z', key, mac);
const manifest = build('1.4.2');
const REASON = 'Some films lost their music when they were exported.';

test('a manifest covers each platform, and the universal Mac build serves both', () => {
  assert.equal(manifest.version, '1.4.2');
  assert.deepEqual(Object.keys(manifest.platforms).sort(), [
    'darwin-aarch64',
    'darwin-x86_64',
    'windows-x86_64',
    'windows-x86_64-msi',
    'windows-x86_64-nsis',
  ]);
  assert.equal(manifest.platforms['windows-x86_64'].signature, sign('setup.exe'));
  assert.deepEqual(manifest.platforms['windows-x86_64-nsis'], manifest.platforms['windows-x86_64']);
  assert.deepEqual(manifest.platforms['darwin-x86_64'], manifest.platforms['darwin-aarch64']);
});

test('a bundle URL points at that version', () => {
  assert.equal(
    manifest.platforms['windows-x86_64'].url,
    'https://github.com/storystage/storystage2/releases/download/v1.4.2/StoryStage-2_1.4.2_x64-setup.exe',
  );
});

test('an MSI install is updated with the MSI, never the per-user setup .exe (0085)', () => {
  assert.equal(manifest.platforms['windows-x86_64-msi'].signature, sign('msi'));
  assert.equal(
    manifest.platforms['windows-x86_64-msi'].url,
    'https://github.com/storystage/storystage2/releases/download/v1.4.2/StoryStage-2_1.4.2_x64_en-US.msi',
  );
});

test('a release for Windows alone has nothing for a Mac, and stops if it finds something', () => {
  const windows = names.filter((name) => !name.includes('.app.tar.gz'));
  const alone = (n) => build('1.4.2', n, signatures, NOTES, sizes, PUBLIC_KEY, false);
  assert.deepEqual(Object.keys(alone(windows).platforms).sort(), [
    'windows-x86_64',
    'windows-x86_64-msi',
    'windows-x86_64-nsis',
  ]);
  assert.throws(() => alone(names), /isn't part of this release/);
  // And a Mac release without its Mac app stops too.
  assert.throws(() => build('1.4.2', windows), /No bundle ending .app.tar.gz/);
});

test('a missing bundle or signature stops the release', () => {
  assert.throws(() => build('1.4.2', names.slice(2), signatures), /setup\.exe/);
  const noMsi = names.filter((name) => !name.includes('.msi'));
  assert.throws(() => build('1.4.2', noMsi, signatures), /\.msi/);
  assert.throws(() => build('1.4.2', names, {}), /No signature/);
});

test('an update signed for another version, or for none, stops the release', () => {
  assert.equal(signedVersion(sign('msi')), '1.4.2');
  assert.throws(() => build('1.4.3', names, signatures), /signed for 1\.4\.2/);
  const old = { ...signatures, 'StoryStage-2.app.tar.gz': sign('mac', 'timestamp:1\tfile:mac') };
  assert.throws(() => build('1.4.2', names, old), /app\.tar\.gz is signed for undefined/);
});

test('an update signed with another key than the app’s stops the release', () => {
  const name = 'StoryStage-2_1.4.2_x64-setup.exe';
  const other = sign('setup.exe', 'version:1.4.2', 'Another1');
  assert.throws(() => build('1.4.2', names, { ...signatures, [name]: other }), /another key/);
  for (const key of ['', base64('not a key')])
    assert.throws(() => build('1.4.2', names, signatures, NOTES, sizes, key), /public key/);
});

test('a name with a space stops the release, because GitHub would change it', () => {
  const spaced = [
    'StoryStage 2_x64-setup.exe',
    'StoryStage-2_x64_en-US.msi',
    'StoryStage-2.app.tar.gz',
  ];
  assert.throws(() => build('1.4.2', spaced, signatures), /no spaces/);
});

test('a rollout is a whole percentage', () => {
  assert.equal(withRollout(manifest, 25).rollout, 25);
  assert.equal(withRollout(manifest, 25).version, '1.4.2');
  for (const bad of [-1, 101, 2.5, NaN]) assert.throws(() => withRollout(manifest, bad));
});

test('a rollback restores the good build, withdraws the bad one and clears the rollout', () => {
  const restored = withRollback(withRollout(manifest, 10), ['1.4.3'], REASON);
  assert.equal(restored.version, '1.4.2');
  assert.deepEqual(restored.withdrawn, ['1.4.3']);
  assert.equal('rollout' in restored, false);
  assert.deepEqual(restored.platforms, manifest.platforms);
});

test('a second rollback keeps the first', () => {
  const restored = withRollback(
    withRollback(manifest, ['1.4.3'], 'An older fault.'),
    ['1.4.4'],
    REASON,
  );
  assert.deepEqual(restored.withdrawn, ['1.4.3', '1.4.4']);
  assert.deepEqual(restored.withdrawnReasons, { '1.4.3': 'An older fault.', '1.4.4': REASON });
});

test('a new build in a channel still withdraws what the channel did', () => {
  const now = withRollback(manifest, ['1.4.3'], REASON);
  const next = withWithdrawn({ ...manifest, version: '1.4.4' }, now);
  assert.equal(next.version, '1.4.4');
  assert.deepEqual(next.withdrawn, ['1.4.3']);
  assert.deepEqual(next.withdrawnReasons, { '1.4.3': REASON });
  assert.equal('withdrawn' in withWithdrawn(manifest, manifest), false);
  // The bad version again, by mistake.
  assert.throws(() => withWithdrawn({ ...manifest, version: '1.4.3' }, now), /was withdrawn/);
});

test('a rollback must name something, and not the build it restores', () => {
  assert.throws(() => withRollback(manifest, [], REASON));
  assert.throws(() => withRollback(manifest, ['1.4.2'], REASON));
  for (const wrong of ['v1.4.3', '1.4', '1.4.3,', '1.4.3-beta']) {
    assert.throws(() => withRollback(manifest, [wrong], REASON), /numbers only/);
  }
});

test('a manifest says what is new, and how big each download is', () => {
  assert.equal(manifest.notes, NOTES);
  assert.equal(manifest.platforms['windows-x86_64'].bytes, 645_000_000);
  assert.equal(manifest.platforms['windows-x86_64-msi'].bytes, 700_000_000);
  assert.throws(() => build('1.4.2', names, signatures, NOTES, {}), /No size/);
});

test('words for people must be there, short and plain', () => {
  assert.throws(() => build('1.4.2', names, signatures, ' '), /what's new/);
  assert.throws(() => build('1.4.2', names, signatures, 'a'.repeat(601)), /600/);
  assert.equal([...build('1.4.2', names, signatures, '🦉'.repeat(600)).notes].length, 600);
  assert.throws(() => build('1.4.2', names, signatures, 'See https://example.org'), /links/);
  assert.throws(() => withRollback(manifest, ['1.4.3']), /the reason/);
});
