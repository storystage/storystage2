// A trial only: the kept number over the real files.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const all = [];
for (const folder of ['.backstage', '.speech'])
  for (const e of readdirSync(folder, { recursive: true, withFileTypes: true }))
    if (e.isFile()) { const p = join(e.parentPath, e.name), b = readFileSync(p); all.push(`${p.replaceAll('\\', '/')}\0${b.length}\0${createHash('sha256').update(b).digest('hex')}`); }
writeFileSync('apps/desktop/small-trial/kept-files.txt', createHash('sha256').update(all.sort().join('\n')).digest('hex'));
console.log(`RESULT ${all.length} kept files`);
