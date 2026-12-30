// Lists the kept files, for small Windows updates (spec 05, section 4.10): everything in the app's
// `backstage\` and `speech\` folders, which a small update leaves alone. Run it just before the
// build, once those files have been fetched.
//
//   node kept-files.mjs
//
// It writes to src-tauri/resources/kept/, which Git ignores:
//   list.txt         The kept number, then each file's size and path. build.rs puts it in the app.
//   kept-files.txt   The kept number alone, which the full installer leaves beside the app.
//   tauri.json       For `tauri build --config`: it adds kept-files.txt to the installer.
//
// A build without this has no kept number, so it only ever takes full updates.

import { createHash } from 'node:crypto';
import {
  createReadStream,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const KEPT = ['backstage/', 'speech/'];
const TAURI = fileURLToPath(new URL('../src-tauri/', import.meta.url));

/** The files `resources` (tauri.conf.json) puts in the kept folders: `path` in the app, and `from`. */
export function keptFiles(resources, base) {
  const files = [];
  for (const [source, to] of Object.entries(resources)) {
    if (!KEPT.some((folder) => to.startsWith(folder))) continue;
    const from = join(base, source);
    if (!statSync(from).isDirectory()) {
      files.push({ path: to, from });
      continue;
    }
    for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = join(entry.parentPath, entry.name);
      files.push({ path: to + relative(from, file).replaceAll('\\', '/'), from: file });
    }
  }
  for (const folder of KEPT)
    if (!files.some(({ path }) => path.startsWith(folder)))
      throw new Error(`No files in ${folder}`);
  return files;
}

async function sha256(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** The kept number, and the list the app is built with. */
export async function listed(files) {
  const all = [];
  for (const { path, from } of files)
    all.push({ path, bytes: statSync(from).size, sha: await sha256(from) });
  all.sort((a, b) => (a.path < b.path ? -1 : 1));
  const each = all.map(({ path, bytes, sha }) => `${path}\0${bytes}\0${sha}\n`).join('');
  const number = createHash('sha256').update(each).digest('hex');
  const list = `${number}\n${all.map(({ path, bytes }) => `${bytes} ${path}\n`).join('')}`;
  return { number, list };
}

async function main() {
  const { bundle } = JSON.parse(readFileSync(join(TAURI, 'tauri.conf.json'), 'utf8'));
  const files = keptFiles(bundle.resources, TAURI);
  const { number, list } = await listed(files);
  const into = join(TAURI, 'resources/kept');
  mkdirSync(into, { recursive: true });
  writeFileSync(join(into, 'list.txt'), list);
  writeFileSync(join(into, 'kept-files.txt'), number);
  const resources = { 'resources/kept/kept-files.txt': 'kept-files.txt' };
  writeFileSync(join(into, 'tauri.json'), JSON.stringify({ bundle: { resources } }));
  console.log(`${files.length} kept files, number ${number}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
