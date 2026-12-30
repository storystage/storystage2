import { FileError, type PupilFolder } from '@storystage/host';
import { memoryClassFolders } from '@storystage/host/testing';
import { exampleProduction, ProductionSaver } from '@storystage/production';
import { expect, it } from 'vitest';
import { words } from '../strings.ts';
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
