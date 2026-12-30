import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

// JSON keeps the last of two lines with one key and says nothing: "Back picture" once took the
// place of "The picture is back.".
it('gives each of the studio’s lines a key of its own', () => {
  const file = readFileSync(resolve(import.meta.dirname, 'strings/en-GB.json'), 'utf8');
  const keys = [...file.matchAll(/^ {2}"([^"]+)":/gm)].map((m) => m[1]!);
  expect(keys.length).toBe(Object.keys(JSON.parse(file) as object).length);
  expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
});
