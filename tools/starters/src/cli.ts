/**
 * `pnpm starters:build`: writes each story starter where New film finds it (0081, WP16e):
 * `apps/studio/public/starters/<id>.storystage`, and `starters.json`, the list New film shows.
 * A starter's picture, `<id>.webp`, is one of its storyboard frames, taken by the films' run.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveProduction } from '@storystage/production';
import { buildStarter, typeset } from './build.ts';
import { STARTERS } from './starters.ts';

const out = fileURLToPath(new URL('../../../apps/studio/public/starters', import.meta.url));
mkdirSync(out, { recursive: true });
const list = STARTERS.map((spec) => {
  const bytes = saveProduction(buildStarter(spec));
  writeFileSync(join(out, `${spec.id}.storystage`), bytes);
  console.log(`${spec.id}.storystage: ${(bytes.length / 1024).toFixed(1)} KB`);
  return {
    id: spec.id,
    title: typeset(spec.title),
    ages: spec.ages,
    logline: typeset(spec.logline),
    picture: `${spec.id}.webp`,
  };
});
// In Prettier's shape, as the repository's format check wants: each pair of ages on one line.
const json = JSON.stringify(list, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]');
writeFileSync(join(out, 'starters.json'), `${json}\n`);
console.log(`starters.json: ${list.length} starters.`);
