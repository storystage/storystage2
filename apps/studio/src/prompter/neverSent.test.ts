import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Nobody's place in a film, or what they typed or scored in it, goes to Claude (decision 0099; spec
// 22, section 3). The Prompter's own package can't reach either (its never-sent.test.ts); this is
// the studio's side, which gives the panel all it knows.

const folder = import.meta.dirname;
const files = readdirSync(folder).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));

it('has nothing here that plays a film or reads a saved place', () => {
  expect(files).toContain('usePrompter.ts');
  for (const file of files) {
    const code = readFileSync(join(folder, file), 'utf8');
    expect(code, file).not.toMatch(/@storystage\/(progress|playback|screening|runtime)\b/);
    expect(code, file).not.toMatch(/\b(saveProgress|isProgress|filmPlaces|FilmValues)\b/);
    expect(code, file).not.toMatch(/\.progress\(/);
  }
});
