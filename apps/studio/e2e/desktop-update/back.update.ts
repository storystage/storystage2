import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { FORMAT_VERSION, readArchive } from '@storystage/production';
// @ts-expect-error a plain script, with no types
import { keyNumber } from '../../../desktop/scripts/update-manifest.mjs';
import { asLeft, OLDER_FILMS, readFiles, type Files } from '../olderFilm.ts';
import * as app from './theApp.ts';

// A trial only: the public app, as people have it, takes what the pilot channel really offers. No
// debugging port: screen.ps1 uses the window as a person does.

const { SETUP, NEW_SETUP, OVER, FROM, WANT, UNPACKED } = process.env as Record<string, string>;
const OUR_KEY = '51487f5c7be0f3d2';
const FRESH = OVER === 'fresh';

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

const looks = (title: string, words: string) => {
  open();
  screen(title, 'click', ['-Within', '120']);
  screen(`^Film: ${title}`);
  expect(screen('made with a newer StoryStage', 'find', ['-Within', '3'], false)).toBeNull();
  screen('Storyboard', 'click', ['-Kind', 'TabItem']);
  expect(screen('^Logline', 'value', ['-Kind', 'Edit'])).toBe(words);
};

test('films saved in 0.1.4 open and change in the public 0.1.2', async () => {
  test.setTimeout(30 * 60_000);
  void [FRESH, WANT, FROM, UNPACKED, OUR_KEY, keyNumber, FORMAT_VERSION, hashes, dirname];
  app.run(NEW_SETUP!, ['/S']);
  expect(app.installed()?.version).toBe('0.1.4');
  for (const film of OLDER_FILMS) {
    mkdirSync(folder(film.key), { recursive: true });
    for (const [name, bytes] of asLeft(film)) writeFileSync(join(folder(film.key), name), bytes);
  }
  const change = async (from: string | null, to: string) => {
    for (const film of OLDER_FILMS) {
      const read = () => logline(readFiles(folder(film.key)));
      looks(film.title, from ?? logline(asLeft(film)));
      screen('^Logline', 'type', ['-Kind', 'Edit', '-Text', to]);
      await expect.poll(read, { timeout: 30_000 }).toBe(to);
      await shut();
      looks(film.title, to);
      screen('Production stage', 'click', ['-Kind', 'TabItem']);
      screen('StoryStage|objects in this scene', 'find', ['-Within', '20']);
      await new Promise((r) => setTimeout(r, 5000));
      screen('Production stage', 'find');
      await shut();
      const now = json(entries(readFiles(folder(film.key))).get('manifest.json'));
      console.log(`RESULT ${film.title} in ${app.installed()!.version}: opened, changed to "${to}", opened again; format ${now.formatVersion}, last saved by ${now.createdWith.version}`);
    }
  };
  await change(null, 'Changed in 014.');
  await app.removeSilently();
  app.run(SETUP!, ['/S']);
  expect(app.installed()?.version).toBe('0.1.2');
  await change('Changed in 014.', 'Changed in 012.');
});
