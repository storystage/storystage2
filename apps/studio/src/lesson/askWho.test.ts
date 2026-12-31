import { FileError, type PupilFolder } from '@storystage/host';
import { memoryClassFolders } from '@storystage/host/testing';
import { exampleProduction, ProductionSaver } from '@storystage/production';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { words } from '../strings.ts';
import strings from '../strings/en-GB.json';
import { askWho } from './askWho.ts';

it('asks an adult, not a teacher, in every message about saving when there’s no class list', async () => {
  const device = await memoryClassFolders().openDevice();
  const said: string[] = [words.t('lesson.folderFull'), words.t('lesson.unopened.full')];
  for (const code of ['full', 'unreadable', 'not_found', 'internal'] as const) {
    const failing: PupilFolder = {
      ...device,
      write: () => Promise.reject(new FileError(code)),
    };
    const saved = await new ProductionSaver(failing, { key: null }).save(
      exampleProduction(),
      { audio: new Map(), models: new Map() },
      'asked',
    );
    if (!saved.ok) said.push(saved.problem.message);
  }
  expect(said).toHaveLength(6);
  for (const message of said) {
    expect(message).toMatch(/ask your teacher\.$/i);
    expect(askWho(message, false)).toBe(message);
    expect(askWho(message, true)).toMatch(/ask an adult for help\.$/i);
    expect(askWho(message, true)).not.toContain('teacher');
  }
});

it('only says to update, with no class list, for a film from a newer StoryStage', () => {
  const said = 'This one can’t open it. Update StoryStage, or ask your teacher to.';
  expect(askWho(said, false)).toBe(said);
  expect(askWho(said, true)).toBe('This one can’t open it. Update StoryStage.');
});

/** Every line of the packages, as written, that tells somebody to update StoryStage. */
function updateLines(): string[] {
  const packages = resolve(import.meta.dirname, '../../../../packages');
  const files = readdirSync(packages).flatMap((name) => {
    try {
      return readdirSync(join(packages, name, 'src'), { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.(tsx?|json)$/.test(file) && !/\.test\.tsx?$/.test(file))
        .map((file) => join(packages, name, 'src', file));
    } catch {
      return [];
    }
  });
  return files.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/(['"`])((?:(?!\1).)*update StoryStage.*?)\1/gi)].map(
      (found) => found[2]!,
    ),
  );
}

// There's nothing to press to update in the browser version (S5, 30 Dec 2026).
it('says to reload the page in the browser, in every line of the packages that says to update', () => {
  const lines = updateLines();
  // The film to watch (twice), to open, to save and to play, and the model pack.
  expect(lines.length).toBeGreaterThanOrEqual(6);
  for (const line of lines) {
    for (const atHome of [true, false]) {
      const said = askWho(line, atHome, true);
      expect(said).toMatch(/ Reload this page to get the newest one, then try again\.$/);
      expect(said).not.toMatch(/update|teacher/i);
    }
    expect(askWho(line, false)).toBe(line);
  }
});

it('has words for the browser beside every one of the studio’s own that says to update', () => {
  const keys = Object.entries(strings)
    .filter(([, text]) => /update StoryStage/i.test(text))
    .map(([key]) => key);
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    const twin = key.replace(/(InClass)?(\.one|\.other)?$/, 'InBrowser$2') as keyof typeof strings;
    expect(strings[twin], twin).toMatch(/reload this page/i);
    expect(strings[twin], twin).not.toMatch(/update/i);
  }
});
