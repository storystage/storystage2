/**
 * Builds a Backstage folder from its source lists (WP3.7): fetches each item, pinned, writes
 * the models, `backstage.json`, `provenance.json`, the sketches and `sources-report.md`.
 *
 *   node tools/backstage-sources/src/cli.ts <backstage folder> [--only <source or ids>] [--all]
 *
 * `--only` builds one source list (`--only kaykit`), or only the items named, from any lists
 * (`--only kaykit/Prop/mug,osa/Biped/mr`), leaving every other item as it is. Sketches are drawn
 * only for what changed since the last build on this computer; `--all` draws every one.
 */
import { availableParallelism } from 'node:os';
import { MEMORY_FILE } from '@storystage/make-sketches';
import { buildSources } from './build.ts';

const args = process.argv.slice(2);
const dir = args[0];
const i = args.indexOf('--only');
const only = i > 0 ? args[i + 1] : undefined;
if (!dir || dir.startsWith('--') || (i > 0 && !only)) {
  console.error('Usage: cli.ts <backstage folder> [--only <source or ids>] [--all]');
  process.exit(2);
}
const report = await buildSources(dir, {
  ...(only ? { only } : {}),
  drawing: {
    ...(args.includes('--all') ? {} : { memory: MEMORY_FILE }),
    // Half the computer, so it can be used for something else.
    threads: Math.max(1, availableParallelism() >> 1),
  },
});
console.log(
  `${report.items} items built; ${report.takenOut.length} taken out; ${report.sketches.written} sketches (${report.sketches.drawn} items drawn, the rest unchanged), ${report.sketches.flagged.length} to touch up. ` +
    'See sources-report.md and sketches/touch-up.md.',
);
