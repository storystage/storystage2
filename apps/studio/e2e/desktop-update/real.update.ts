import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { FORMAT_VERSION, readArchive } from '@storystage/production';
// @ts-expect-error a plain script, with no types
import { keyNumber, signedVersion } from '../../../desktop/scripts/update-manifest.mjs';
import { asLeft, OLDER_FILMS, readFiles, type Files } from '../olderFilm.ts';
import * as app from './theApp.ts';

// A trial only: the public app, as people have it, takes what the pilot channel really offers. No
// debugging port: screen.ps1 uses the window as a person does.

const { SETUP, FROM, WANT, UNPACKED } = process.env as Record<string, string>;
const OUR_KEY = '51487f5c7be0f3d2';
const LINE = 'Changed after the update.';

const json = (bytes: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(bytes));
const entries = (files: Files): Files => {
  const read = readArchive(files.get(json(files.get('meta.json')).current.file)!, {
    wanted: () => true,
  });
  if (!read.ok) throw new Error(read.problem.code);
  return read.entries;
};
const logline = (files: Files) => json(entries(files).get('storyboard.json')).logline as string;
const folder = (key: string) => join(app.DEVICE, key);

function hashes(dir: string) {
  const all = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  return new Map(
    all.map((f) => {
      const path = join(f.parentPath, f.name);
      const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
      return [path.slice(dir.length + 1).replaceAll('\\', '/'), hash] as const;
    }),
  );
}

let pid = 0;
let shots = 0;
function screen(name: string, act = 'find', more: string[] = [], needed = true): string | null {
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    join(import.meta.dirname, 'screen.ps1'),
  ];
  const picture = join(process.cwd(), 'real', `${String(++shots).padStart(2, '0')}.png`);
  args.push('-App', String(pid), '-Name', name, '-Do', act, '-Picture', picture, ...more);
  const ran = spawnSync('powershell', args, { encoding: 'utf8' });
  if (ran.status === 0) return ran.stdout.trim();
  if (!needed && ran.status === 3) return null;
  throw new Error(`${act} ${name}: ${ran.stdout}${ran.stderr}`);
}
const open = () => (pid = app.launch().pid!);
async function shut() {
  await app.close({ pid } as app.Copy);
  await expect.poll(app.openCopies, { timeout: 60_000 }).toEqual([]);
}

test(`the public ${FROM} takes the real ${WANT}, with its films`, async () => {
  test.setTimeout(50 * 60_000);
  const offered = JSON.parse(readFileSync('real/latest.json', 'utf8'));
  const { signature } = offered.platforms['windows-x86_64'];
  expect([signedVersion(signature), keyNumber(signature)]).toEqual([WANT, OUR_KEY]);

  app.run(SETUP!, ['/S']);
  expect(app.installed()?.version).toBe(FROM);
  const inside = readFileSync(app.installed()!.program, 'latin1');
  const keys = [...inside.matchAll(/dW50cnVzdGVkIGNvbW1lbnQ6[A-Za-z0-9+/]+/g)].map(([k]) =>
    keyNumber(k),
  );
  expect(keys).toEqual([OUR_KEY]);

  const school = 'C:\\ProgramData\\StoryStage';
  mkdirSync(school, { recursive: true });
  writeFileSync(join(school, 'policy.properties'), 'update.channel=pilot\n');
  for (const path of [school, join(school, 'policy.properties')])
    app.run('icacls', [path, '/setowner', '*S-1-5-32-544']);
  for (const film of OLDER_FILMS) {
    mkdirSync(folder(film.key), { recursive: true });
    for (const [name, bytes] of asLeft(film)) writeFileSync(join(folder(film.key), name), bytes);
  }
  const before = hashes(app.DEVICE);

  open();
  for (const { title } of OLDER_FILMS) screen(title, 'find', ['-Within', '120']);
  writeFileSync('real/names.txt', screen('', 'all') ?? '');
  await expect.poll(() => app.kept()?.checked_from ?? '', { timeout: 120_000 }).not.toBe('');
  if (WANT !== FROM)
    await expect.poll(() => app.kept()?.finished?.version, { timeout: 20 * 60_000 }).toBe(WANT);
  await shut();
  await expect.poll(() => app.installed()?.version, { timeout: 10 * 60_000 }).toBe(WANT);
  await expect.poll(app.openCopies, { timeout: 60_000 }).toEqual([]);
  expect(hashes(app.DEVICE), 'the films, before the new version opens').toEqual(before);
  console.log(`Installed ${WANT}; ${before.size} files in the films' folders are as they were.`);

  const here = dirname(app.installed()!.program);
  const [is, should] = [hashes(here), hashes(UNPACKED!)];
  const wrong = [...should].filter(([name, hash]) => is.get(name) !== hash).map(([name]) => name);
  const extra = [...is.keys()].filter((name) => !should.has(name));
  expect([wrong, extra]).toEqual([['storystage-desktop.exe'], ['uninstall.exe']]);
  const [a, b] = [here, UNPACKED!].map((d) => readFileSync(join(d, 'storystage-desktop.exe')));
  expect(a!.length).toBe(b!.length);
  const bytes = a!.reduce((n, x, i) => n + (x === b![i] ? 0 : 1), 0);
  expect(bytes).toBeLessThan(9);
  console.log(`${is.size} installed files: as the .msi's, but for the remover and ${bytes} bytes.`);

  for (const film of OLDER_FILMS) {
    const line = logline(asLeft(film));
    const read = () => readFiles(folder(film.key));
    const look = (words: string) => {
      open();
      screen(film.title, 'click', ['-Within', '120']);
      screen(`^Film: ${film.title}`);
      expect(screen('made with a newer StoryStage', 'find', ['-Within', '3'], false)).toBeNull();
      screen('Storyboard', 'click', ['-Kind', 'TabItem']);
      expect(screen('^Logline', 'value', ['-Kind', 'Edit'])).toBe(words);
    };
    look(line);
    screen('^Logline', 'type', ['-Kind', 'Edit', '-Text', LINE]);
    await expect.poll(() => logline(read()), { timeout: 30_000 }).toBe(LINE);
    await shut();
    look(LINE);
    screen('Production stage', 'click', ['-Kind', 'TabItem']);
    screen('StoryStage|objects in this scene', 'find', ['-Within', '20']);
    await new Promise((r) => setTimeout(r, 5000));
    screen('Production stage', 'find');
    await shut();
    film.keeps(entries(read()), entries(asLeft(film)));
    const format = json(entries(read()).get('manifest.json')).formatVersion;
    if (WANT !== FROM) expect(format).toBe(FORMAT_VERSION);
    console.log(`${film.title}: opened, changed, opened again; now format ${format}.`);
  }
  open();
  screen('Splashdown', 'click', ['-Within', '120']);
  screen('^Settings$', 'click');
  console.log(`Settings says: ${screen(`Version ${WANT!.replaceAll('.', '\\.')}`)}`);
  await shut();
  await expect.poll(app.installerCopies, { timeout: 60_000 }).toEqual([]);
  expect(app.downloads()).toEqual([]);
});
