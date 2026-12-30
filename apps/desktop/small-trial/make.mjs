// A trial only: two stand-in Backstages. B has lost one model's folder and one file, and has a new one.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
for (const set of ['a', 'b']) {
  const files = new Map();
  for (let i = 0; i < 300; i++) {
    if (set === 'b' && (i === 7 || i === 150)) continue;
    files.set(`backstage/models/pack-${i % 6}/thing ${i}/model.glb`, `model ${i} `.repeat(400));
    files.set(`backstage/models/pack-${i % 6}/thing ${i}/thumb.png`, `thumb ${i} `.repeat(50));
  }
  if (set === 'a') files.set('backstage/sounds/gone.mp3', 'gone');
  else files.set('backstage/sounds/new.mp3', 'new');
  files.set('backstage/manifest.json', `{"set":"${set}"}`);
  files.set('speech/kokoro/voice.bin', 'voice '.repeat(9000));
  const all = [...files].sort(([x], [y]) => (x < y ? -1 : 1)).map(([p, t]) => `${p}\0${t}`).join('\0');
  files.set('kept-files.txt', createHash('sha256').update(all).digest('hex'));
  for (const [path, text] of files) {
    const to = join(import.meta.dirname, 'sets', set, path);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, text);
  }
}
