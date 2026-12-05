/**
 * `pnpm starters:pack <folder> [id…]`: the website's pack of the story starters (16.10), from what
 * `pnpm starters:films` left in `tools/starters/out/<id>/`, laid out as D asked (4 Dec): a folder
 * per starter, named by its id, with
 *
 * - the film (`<id>.mp4`, 720p) with its captions on the picture, as a learner's film has them
 *   (D, 4 Dec: the films are silent), and the same captions as text (`<id>.vtt`);
 * - each storyboard frame's sketch, `frames/frame-<n>.webp` at 1280×720, and `frames.txt`, each
 *   frame's shot, length, caption and pinned lines, for alt text;
 * - the first scene's code in Blocks, `blocks.webp`, and the same code as text, `blocks.txt`;
 * - the poster, `poster.webp` at 1280×720, from the moment New film's picture comes from;
 * - the starter file, `<id>.storystage`, for the download.
 *
 * And `README.md` at the top, with each film's length and size. The folder isn't in the
 * repository: the owner passes it to the website.
 */
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { typeset } from './build.ts';
import { STARTER_LIST } from './lists.ts';

const OUT = fileURLToPath(new URL('../out', import.meta.url));
// The website's pack is the story starters' (16.10); the class films go to the teacher pack.
const { specs: STARTERS, out: PUBLIC } = STARTER_LIST;

const [to, ...ids] = process.argv.slice(2);
if (!to) throw new Error('Say where the pack goes: pnpm starters:pack <folder> [id…]');

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const seconds = (file: string) =>
  Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      file,
    ]).toString(),
  );
const megabytes = (file: string) => (statSync(file).size / 1_000_000).toFixed(1);

const rows: string[] = [];
for (const spec of STARTERS.filter((s) => ids.length === 0 || ids.includes(s.id))) {
  const from = join(OUT, spec.id);
  const pictures = join(from, 'pictures');
  const into = join(to, spec.id);
  mkdirSync(join(into, 'frames'), { recursive: true });

  const mp4 = join(into, `${spec.id}.mp4`);
  copyFileSync(join(from, `${spec.id}.mp4`), mp4);
  copyFileSync(join(from, `${spec.id}.vtt`), join(into, `${spec.id}.vtt`));
  copyFileSync(join(PUBLIC, `${spec.id}.storystage`), join(into, `${spec.id}.storystage`));

  for (const file of readdirSync(pictures).filter((f) => /^frame-[\d.]+\.png$/.test(f)))
    ffmpeg(
      '-i',
      join(pictures, file),
      '-vf',
      'scale=1280:720',
      '-quality',
      '90',
      join(into, 'frames', file.replace(/\.png$/, '.webp')),
    );
  copyFileSync(join(pictures, 'frames.txt'), join(into, 'frames.txt'));
  ffmpeg('-i', join(pictures, 'blocks.png'), '-quality', '90', join(into, 'blocks.webp'));
  copyFileSync(join(pictures, 'blocks.txt'), join(into, 'blocks.txt'));
  ffmpeg(
    '-ss',
    String(spec.pictureAt),
    '-i',
    mp4,
    '-vf',
    'scale=1280:720',
    '-frames:v',
    '1',
    '-quality',
    '90',
    join(into, 'poster.webp'),
  );

  const length = Math.round(seconds(mp4));
  rows.push(
    `| ${typeset(spec.title)} | \`${spec.id}/\` | ${spec.ages[0]} to ${spec.ages[1]} | ` +
      `${length} s | ${megabytes(mp4)} MB |`,
  );
  console.log(`${spec.id}: packed`);
}

// The README lists every starter in the pack, so a run for some keeps the others' rows.
const readme = join(to, 'README.md');
const kept = (() => {
  try {
    return readFileSync(readme, 'utf8')
      .split('\n')
      .filter(
        (l) =>
          l.startsWith('| ') &&
          !l.startsWith('| Starter') &&
          !rows.some((r) => r.split(' | ')[1] === l.split(' | ')[1]),
      );
  } catch {
    return [];
  }
})();
const order = (row: string) => STARTERS.findIndex((s) => row.includes(`\`${s.id}/\``));
const table = [...kept, ...rows].sort((a, b) => order(a) - order(b));
writeFileSync(
  readme,
  [
    '# StoryStage story starters: the website pack',
    '',
    'Made by `pnpm starters:pack` (S1, 16.10) from each starter as exported through the studio, for the Resources page. Each folder holds:',
    '',
    '- `<id>.mp4`: the film, 720p at 30 fps, silent, with its captions on the picture, as a learner’s film has them;',
    '- `<id>.vtt`: the same captions as text (not for a captions track: they’re on the picture already);',
    '- `poster.webp`: the poster, 1280×720, also the starter’s picture on the Resources page;',
    '- `frames/frame-<n>.webp`: each storyboard frame’s sketch, 1280×720, and `frames.txt`, each frame’s shot, length, caption and lines, for alt text;',
    '- `blocks.webp`: the first scene’s code in Blocks, whole, and `blocks.txt`, the same code as text, for its text alternative;',
    '- `<id>.storystage`: the starter file, for the download.',
    '',
    '| Starter | Folder | Ages | Film length | Film size |',
    '|---|---|---|---|---|',
    ...table,
    '',
  ].join('\n'),
);
console.log(`README.md: ${table.length} starters.`);
