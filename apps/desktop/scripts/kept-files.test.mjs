import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { keptFiles, listed } from './kept-files.mjs';

let base;
const put = (name, text) => {
  mkdirSync(join(base, name, '..'), { recursive: true });
  writeFileSync(join(base, name), text);
};
const RESOURCES = {
  'one/model.bin': 'speech/model.bin',
  'models/': 'backstage/',
  'notes.txt': 'notes.txt',
};
const list = () => listed(keptFiles(RESOURCES, base));

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'kept-files-'));
  put('one/model.bin', 'abc');
  put('models/owl/model.glb', 'owl');
  put('models/a list.json', '{}');
  put('notes.txt', 'not kept');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

test('it lists each kept file by its place in the app, and nothing else', async () => {
  const { number, list: text } = await list();
  expect(number).toMatch(/^[0-9a-f]{64}$/);
  expect(text.split('\n')).toEqual([
    number,
    '2 backstage/a list.json',
    '3 backstage/owl/model.glb',
    '3 speech/model.bin',
    '',
  ]);
});

test('the number changes with a name, or with what a file holds, and with nothing else', async () => {
  const { number } = await list();
  put('notes.txt', 'changed');
  expect((await list()).number).toBe(number);
  put('models/owl/model.glb', 'fox');
  const changed = (await list()).number;
  expect(changed).not.toBe(number);
  put('models/owl/model.glb', 'owl');
  expect((await list()).number).toBe(number);
  rmSync(join(base, 'models/a list.json'));
  put('models/another.json', '{}');
  expect([number, changed]).not.toContain((await list()).number);
});

test('a folder that was never fetched stops it', () => {
  rmSync(join(base, 'models'), { recursive: true });
  mkdirSync(join(base, 'models'));
  expect(() => keptFiles(RESOURCES, base)).toThrow('No files in backstage/');
});
