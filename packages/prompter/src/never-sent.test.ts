/**
 * Where somebody had got to in a film, and what they typed or scored in it, are never sent to
 * Claude (decision 0099; spec 22, section 3; spec 04, section 2.6). The Prompter is given the open
 * production, which holds neither, so these tests hold it to that: it can't reach the code that
 * keeps a place, and anything new in what it sends has to be added to a list here, on purpose.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { addFilmVariable, showVariable } from '@storystage/story-api/editing';
import { checkProgram } from '@storystage/story-api/program-check';
import { productionData } from './context.ts';

/**
 * The packages that play a film to somebody, or keep their place in one. `runtime` isn't among them,
 * as `@storystage/production` is built with it.
 */
const PLAYS_OR_KEEPS = ['progress', 'host', 'playback', 'screening'];

/** Every package of ours that `name` is built from, however far down. */
function builtFrom(name: string, seen = new Set<string>()): Set<string> {
  const file = new URL(`../../${name}/package.json`, import.meta.url);
  const { dependencies = {} } = JSON.parse(readFileSync(file, 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  for (const [dependency] of Object.entries(dependencies)) {
    const ours = /^@storystage\/(.+)$/.exec(dependency)?.[1];
    if (ours === undefined || seen.has(ours)) continue;
    seen.add(ours);
    builtFrom(ours, seen);
  }
  return seen;
}

/** The example, interactive, with a film variable that starts as 0 and shows as "Eggs found". */
function film() {
  const session = new ProductionSession<string>(withFilmKind(exampleProduction(), 'interactive'), {
    check: (p) => checkProgram(p),
  });
  const made = addFilmVariable(session.program(), 'eggs', { kind: 'story', name: 'WholeNumber' })!;
  expect(session.apply(made.edits, 'Add', 'studio').ok).toBe(true);
  const { id } = session.program().variables!.at(-1)!;
  const shown = showVariable(session.program(), id, 'Eggs found')!;
  expect(session.apply(shown, 'Show', 'studio').ok).toBe(true);
  return session.production();
}

describe("a player's place and answers", () => {
  it('are out of reach: nothing the Prompter is built from plays a film or keeps a place', () => {
    const parts = builtFrom('prompter');
    // The walk works: these are two of the packages it does use.
    expect([...parts]).toEqual(expect.arrayContaining(['production', 'story-api']));
    for (const name of PLAYS_OR_KEEPS) expect([...parts]).not.toContain(name);
  });

  it('are in nothing it says of the film: these parts, and each variable’s first value', () => {
    const data = productionData(film(), { scene: sceneId('s2') });
    // A new part has to be added here. First make sure it holds nothing a play of the film left.
    expect(Object.keys(data).sort()).toEqual([
      'filmKind',
      'imported',
      'program',
      'scene',
      'scenes',
      'setup',
      'shownToViewer',
    ]);
    expect(data.shownToViewer).toEqual({ eggs: 'Eggs found' });
    expect(String(data.program)).toMatch(/eggs: WholeNumber = 0/);
  });

  it('are not in a 3D text either: only the words its set-up keeps are sent', () => {
    const s2 = sceneId('s2');
    const session = new ProductionSession<string>(film(), { check: (p) => checkProgram(p) });
    const { setup } = session.production().scenes.find((s) => s.id === s2)!;
    const sign = { id: 'sign', class: 'Text', model: { standIn: 'Sign' }, text: 'Who goes there?' };
    const { transform } = setup.objects[0]!;
    const objects = [{ ...sign, transform }] as unknown as typeof setup.objects;
    const scenes = session
      .production()
      .scenes.map((s) => (s.id === s2 ? { ...s, setup: { ...setup, objects } } : s));
    const data = productionData({ ...session.production(), scenes }, { scene: s2 });
    // A new part of an object has to be added here too, for the same reason.
    const [sent] = (data.setup as { objects: Record<string, unknown>[] }).objects;
    expect(Object.keys(sent!).sort()).toEqual(['class', 'id', 'model', 'position', 'side', 'text']);
    expect(sent!.text).toBe('Who goes there?');
  });
});
