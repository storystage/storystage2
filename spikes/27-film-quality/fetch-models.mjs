// Puts the study's models beside the built page, from the Backstage commit that backstage.lock.json
// pins, so the page loads nothing from elsewhere: node fetch-models.mjs <folder>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder to put the models in.');
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { repository, commit } = read('../../backstage.lock.json');
const todo = Object.values(read('src/models.json')).map((m) => m.path);
let bytes = 0;
async function fetchAll() {
  for (let path; (path = todo.pop());)
    for (let tried = 1; ; tried++) {
      try {
        const res = await fetch(
          `https://raw.githubusercontent.com/${repository}/${commit}/models/${path}`,
        );
        if (!res.ok) throw new Error(`${res.status}`);
        const file = Buffer.from(await res.arrayBuffer());
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), file);
        bytes += file.length;
        break;
      } catch (e) {
        if (tried === 3) throw new Error(`${path}, tried 3 times`, { cause: e });
        await setTimeout(2000 * tried);
      }
    }
}
await Promise.all([1, 2, 3, 4].map(fetchAll));
console.log(`${(bytes / 1e6).toFixed(1)} MB of models`);
