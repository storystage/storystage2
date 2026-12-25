/**
 * Draws the storyboard sketches for a Backstage folder (WP10.5).
 *
 *   node tools/make-sketches/src/cli.ts <backstage folder> [--dry-run] [--all]
 *
 * Writes `sketches/…/*.svg`, each item's `sketches` in `backstage.json`, and the touch-up list
 * `sketches/touch-up.md`. With `--dry-run` it reports, but writes nothing.
 * It draws only what changed since the last run on this computer; `--all` draws everything.
 */
import { availableParallelism } from 'node:os';
import { MEMORY_FILE, makeSketches } from './make-sketches.ts';

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--'));
if (!dir || args.some((a) => a.startsWith('--') && !['--dry-run', '--all'].includes(a))) {
  console.error('Usage: cli.ts <backstage folder> [--dry-run] [--all]');
  process.exit(2);
}
const report = await makeSketches(dir, {
  write: !args.includes('--dry-run'),
  ...(args.includes('--all') ? {} : { memory: MEMORY_FILE }),
  // Half the computer, so it can be used for something else.
  threads: Math.max(1, availableParallelism() >> 1),
});
console.log(
  `${report.manifest.items.length} items, ${report.written} sketches (${report.drawn} items drawn, the rest unchanged); ` +
    `${report.overridden.length} replaced by hand; ${report.flagged.length} to touch up` +
    (report.unposed.length ? `; ${report.unposed.length} cast without poses` : '') +
    '. See sketches/touch-up.md.',
);
