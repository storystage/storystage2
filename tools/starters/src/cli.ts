/**
 * `pnpm starters:build`: writes every film the builder has, each list to its own folder
 * (`lists.ts`). The story starters go where New film finds them (0081, WP16e),
 * `apps/studio/public/starters/<id>.storystage`, with `starters.json`, the list New film shows;
 * a starter's picture, `<id>.webp`, is one of its storyboard frames, taken by the films' run. The
 * teacher pack's class films (16.9) go to `docs/curriculum/teacher-pack/class-films/`, with no list
 * and no picture: New film doesn't offer them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveProduction } from '@storystage/production';
import { buildStarter, typeset } from './build.ts';
import { LISTS } from './lists.ts';

for (const { name, specs, out, offered } of LISTS) {
  mkdirSync(out, { recursive: true });
  const list = specs.map((spec) => {
    const film = buildStarter(spec);
    const bytes = saveProduction(film);
    writeFileSync(join(out, `${spec.id}.storystage`), bytes);
    console.log(`${spec.id}.storystage: ${(bytes.length / 1024).toFixed(1)} KB`);
    return {
      id: spec.id,
      title: typeset(spec.title),
      ages: spec.ages,
      logline: typeset(spec.logline),
      picture: `${spec.id}.webp`,
      // Linear or interactive (0097), as the film itself says.
      filmKind: film.manifest.filmKind,
    };
  });
  if (!offered) {
    console.log(`${name}: ${list.length}.`);
    continue;
  }
  // In Prettier's shape, as the repository's format check wants: each pair of ages on one line.
  const json = JSON.stringify(list, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]');
  writeFileSync(join(out, 'starters.json'), `${json}\n`);
  console.log(`starters.json: ${list.length} ${name}.`);
}
