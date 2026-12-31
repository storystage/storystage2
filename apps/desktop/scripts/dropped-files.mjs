// Stops a build that has lost a file a public Windows version put on people's computers (spec 05,
// section 4.9). The setup .exe writes over files and never removes one, so a file that's dropped,
// or renamed, would stay on every computer that has it, even once StoryStage is removed.
//
//   node dropped-files.mjs [--backstage <folder>] [--speech <folder> ...] [--release]
//
// The Backstage is compared with those of the public versions, which are this repository's `v…`
// tags. The speech files are compared with the list in ../public-files.json, whose `dropped` has
// what was dropped on purpose, as `backstage/…` or `speech/…`. Nothing removes those yet, so with
// --release a name there stops the build too.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fetchedFor } from '../../../tools/backstage-sources/src/bundle.ts';

const REPOSITORY = 'storystage/storystage2';
const LIST = 'apps/desktop/public-files.json';

/** The public versions, from what `git ls-remote --tags` says. */
export const publicVersions = (tags) => [
  ...new Set([...tags.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)(?:\^\{\})?$/gm)].map((m) => m[1])),
];

/** The files a lock's Backstage puts in the app, of all those in its repository. */
export const shipped = (paths, lock) =>
  paths.filter((path) =>
    fetchedFor(lock).some((top) => path === top || path.startsWith(`${top}/`)),
  );

// Windows takes two names that differ only in capitals as one file.
const set = (paths) => new Set(paths.map((path) => path.toLowerCase()));

/** What `before` had that `now` hasn't, less what was `dropped` on purpose. */
export function missing(before, now, dropped = []) {
  const here = set(now);
  const known = set(dropped);
  return [...new Set(before)].filter(
    (path) => !here.has(path.toLowerCase()) && !known.has(path.toLowerCase()),
  );
}

/** What to say, one line for each fault. None means that all is well. */
export function faults({ gone, unlisted, dropped, release }) {
  const said = [];
  if (gone.length > 0)
    said.push(
      `${gone.length} files that a public Windows version has aren't in this one. They would stay ` +
        `on people's computers for good. Put them back, or if they have to go, add each name to ` +
        `"dropped" in ${LIST}. The installer must delete them before a release goes out (spec 05, ` +
        `section 4.9):\n${gone.slice(0, 40).join('\n')}${gone.length > 40 ? '\n…' : ''}`,
    );
  if (unlisted.length > 0)
    said.push(`Add these new speech files to "speech" in ${LIST}:\n${unlisted.join('\n')}`);
  if (release && dropped.length > 0)
    said.push(
      `${LIST} has ${dropped.length} dropped files, and the installer can't delete them yet. ` +
        `Build that first (spec 05, section 4.9): until then they'd stay on people's computers.`,
    );
  return said;
}

const files = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

async function lockOf(version) {
  const url = `https://raw.githubusercontent.com/${REPOSITORY}/${version}/backstage.lock.json`;
  const answer = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`${url} gave ${answer.status}`);
  return answer.json();
}

/** Only the names, not the files: a megabyte or so. */
function namesIn({ repository, commit }) {
  const folder = mkdtempSync(join(tmpdir(), 'storystage-names-'));
  try {
    git('init', '--quiet', '--bare', folder);
    const url = `https://github.com/${repository}.git`;
    git('-C', folder, 'fetch', '--quiet', '--depth', '1', '--filter=blob:none', url, commit);
    return git('-C', folder, 'ls-tree', '-r', '-z', '--name-only', commit)
      .split('\0')
      .filter(Boolean);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      backstage: { type: 'string' },
      speech: { type: 'string', multiple: true },
      release: { type: 'boolean', default: false },
    },
  });
  const list = JSON.parse(readFileSync(new URL('../public-files.json', import.meta.url), 'utf8'));
  const under = (top, paths) => paths.map((path) => `${top}/${path}`);
  const gone = [];
  let unlisted = [];
  if (values.backstage) {
    const tags = git('ls-remote', '--tags', `https://github.com/${REPOSITORY}.git`, 'v*');
    const versions = publicVersions(tags);
    if (versions.length === 0) throw new Error('No public versions found, and there are some');
    const locks = await Promise.all(versions.map(lockOf));
    const now = under('backstage', files(values.backstage));
    // Versions often share a Backstage.
    const before = new Map(locks.map((lock) => [lock.commit, lock]));
    for (const lock of before.values())
      gone.push(...missing(under('backstage', shipped(namesIn(lock), lock)), now, list.dropped));
    console.log(`Compared ${now.length} Backstage files with ${versions.join(', ')}.`);
  }
  if (values.speech) {
    const now = values.speech.flatMap(files);
    gone.push(...missing(under('speech', list.speech), under('speech', now), list.dropped));
    unlisted = missing(now, list.speech);
    console.log(`Compared ${now.length} speech files with the public ones.`);
  }
  const said = faults({
    gone: [...new Set(gone)],
    unlisted,
    dropped: list.dropped,
    release: values.release,
  });
  if (said.length > 0) {
    console.error(said.join('\n\n'));
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
