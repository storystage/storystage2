import { exampleProduction, type LeftAsItWas, type Production } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { updatedMessage } from './updatedFilm.ts';

const UPDATED = 'This film was updated to work in this version. The original is kept.';
const base = exampleProduction();
/** The example's running order, made of these scenes: only their ids and order matter here. */
const film = (...ids: string[]): Production => ({
  ...base,
  manifest: {
    ...base.manifest,
    runningOrder: ids.map((scene) => ({
      ...base.manifest.runningOrder[0]!,
      scene: scene as never,
    })),
  },
});
const may = (scene: string, object: string, why: LeftAsItWas['why'] = 'aimedAtJoint') => ({
  scene,
  object,
  why,
});

describe('the note as an older film opens', () => {
  it('says only that it was updated, when nothing may look different', () => {
    expect(updatedMessage(film('a', 'b'))).toBe(UPDATED);
    expect(updatedMessage(film('a', 'b'), [])).toBe(UPDATED);
  });

  it('names the scene by its number in the film, and who to look at, once each', () => {
    const left = [may('b', 'agnes'), may('b', 'agnes', 'jointPoints'), may('b', 'bench')];
    expect(updatedMessage(film('a', 'b'), left)).toBe(
      `${UPDATED} Watch scene 2, as agnes and bench may look different.`,
    );
  });

  it('is one message for the whole film, in the order it plays', () => {
    const left = [may('a', 'pat'), may('c', 'agnes'), may('c', 'bench')];
    expect(updatedMessage(film('c', 'b', 'a'), left)).toBe(
      `${UPDATED} Watch these scenes, as something may look different: scene 1 (agnes and bench), scene 3 (pat).`,
    );
  });

  it('names three at most in a scene', () => {
    const left = ['ada', 'ben', 'cat', 'dev', 'eve'].map((name) => may('a', name));
    expect(updatedMessage(film('a'), left.slice(0, 3))).toContain('ada, ben and cat may');
    expect(updatedMessage(film('a'), left)).toContain('ada, ben, cat and others may');
  });

  it('leaves out a scene that isn’t in the running order, as nobody would find its number', () => {
    expect(updatedMessage(film('a'), [may('gone', 'pat')])).toBe(UPDATED);
  });
});
