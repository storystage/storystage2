import {
  nodeId,
  type Expression,
  type FieldDecl,
  type Program,
  type Statement,
  type TypeRef,
} from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { ENTRIES, entriesOf, isBuilt } from '../catalog/index.ts';
import { clashOf, DETAILS } from '../catalog/details.ts';
import { checkProgram } from '../catalog/program-check.ts';
import { answer, cascadeFor, detailsToAdd, rangeAt, type Choice } from './cascade.ts';
import { palette } from './palette.ts';
import { call, choice, field, ID, mint, none, num, scene } from './testing.ts';

// Spec 24, section 5: a track is a class of its own, and `goAlong` is all that takes one.

const TRACK = nodeId('trackf');
const TYPE: TypeRef = { kind: 'story', name: 'Track' };
const track1: FieldDecl = { id: TRACK, kind: 'field', name: 'track1', type: TYPE, initial: null };

function withTrack(...body: Statement[]): Program {
  const made = scene(body);
  return {
    ...made,
    types: made.types.map((t) => (t.id === ID.scene ? { ...t, fields: [...t.fields, track1] } : t)),
  };
}
const along = (on: Expression, details: Record<string, Expression> = {}): Statement => ({
  ...call(on, 'goAlong', { track: field(TRACK) }),
  details,
});
const names = (choices: readonly Choice[]): string[] =>
  choices.flatMap((c) => [c.words, ...names(c.choices ?? [])]);
const keys = (program: Program) => checkProgram(program).map((p) => p.key);

describe('a track', () => {
  it('is gone along by anything that moves, the camera too', () => {
    expect(keys(withTrack(along(field(ID.cat)), along(field(ID.camera))))).toEqual([]);
  });

  it('does nothing itself, and nobody can ask about it', () => {
    expect(entriesOf('Track')).toEqual([]);
    expect(keys(withTrack(call(field(TRACK), 'move', {})))).toEqual(['unknownBlock']);
    const groups = palette(withTrack(), field(TRACK), ID.scene, 'actions');
    expect(groups.flatMap((g) => g.items.filter((i) => i.kind === 'call'))).toEqual([]);
  });

  it('is the only thing `goAlong` takes, and is offered nowhere else', () => {
    const block = call(field(ID.cat), 'goAlong', { track: none() });
    const program = withTrack(block);
    const at = { kind: 'value', node: block.id, slot: 'args', param: 'track' } as const;
    // Chance goes wherever a value can (spec 22, section 7.3).
    expect(names(cascadeFor(program, at, mint))).toEqual(['track1', 'random item from ???']);
    expect(keys(withTrack(call(field(ID.cat), 'goAlong', { track: field(ID.camera) })))).toEqual([
      'wrongType',
    ]);

    // Every block the cat or the camera has that takes a thing, or a list of them.
    const things = [...entriesOf('Biped'), ...entriesOf('Camera')].flatMap((e) =>
      e.params.filter((p) => /^(Thing|Model)/.test(p.type)).map((p) => ({ e, param: p.name })),
    );
    expect(things.length).toBeGreaterThan(20);
    for (const { e, param } of things) {
      const target = field(e.on === 'Camera' ? ID.camera : ID.cat);
      const empty = Object.fromEntries(e.params.map((p) => [p.name, none()]));
      if (e.kind === 'function') continue;
      const other = call(target, e.name, empty);
      const place = { kind: 'value', node: other.id, slot: 'args', param } as const;
      expect(names(cascadeFor(withTrack(other), place, mint)), e.name).not.toContain('track1');
      const given = call(target, e.name, { ...empty, [param]: field(TRACK) });
      expect(keys(withTrack(given)), e.name).toEqual(['wrongType']);
    }
  });
});

describe('how fast, or how long', () => {
  const offered = (details: Record<string, Expression>) => {
    const block = along(field(ID.cat), details);
    return detailsToAdd(withTrack(block), block.id).map((d) => d.name);
  };

  it('is one or the other', () => {
    const all = ENTRIES.find((e) => e.name === 'goAlong')!.details;
    expect(offered({})).toEqual(all);
    expect(offered({ speed: num(3) })).toEqual(all.filter((d) => !/^(speed|duration)$/.test(d)));
    expect(offered({ duration: num(3) })).toEqual(all.filter((d) => !/^(speed|duration)$/.test(d)));
    // A film's file may still have both.
    const both = withTrack(along(field(ID.cat), { speed: num(3), duration: num(3) }));
    expect(checkProgram(both).map((p) => p.reason)).toEqual([
      'Choose how fast or how long, not both. Take one of them out first.',
    ]);
  });

  it('clashes with nothing else, and on no other block', () => {
    const clashing = Object.keys(DETAILS).filter((d) => clashOf(d, Object.keys(DETAILS)));
    expect(clashing).toEqual(['duration', 'speed']);
    for (const e of ENTRIES)
      if (e.name !== 'goAlong')
        expect(
          e.details.filter((d) => clashOf(d, e.details)),
          e.name,
        ).toEqual([]);
  });

  it('is above zero, and so are the laps, which can be a part', () => {
    const block = along(field(ID.cat), { speed: num(1), laps: num(1) });
    for (const param of ['speed', 'laps']) {
      const place = { kind: 'value', node: block.id, slot: 'details', param } as const;
      const range = rangeAt(withTrack(block), place);
      expect(answer('number', '0', mint, range).ok, param).toBe(false);
      expect(answer('number', '0.5', mint, range).ok, param).toBe(true);
    }
  });

  it('goes either way', () => {
    const back = { trackDirection: choice('TrackDirection', 'backwards') };
    expect(keys(withTrack(along(field(ID.cat), back)))).toEqual([]);
    const block = along(field(ID.cat), back);
    const at = { kind: 'value', node: block.id, slot: 'details' } as const;
    const place = { ...at, param: 'trackDirection' };
    expect(names(cascadeFor(withTrack(block), place, mint)).slice(0, 2)).toEqual([
      'forwards',
      'backwards',
    ]);
  });
});

it('is offered with the other moves, now the stage has it', () => {
  const entry = ENTRIES.find((e) => e.name === 'goAlong')!;
  expect(isBuilt(entry)).toBe(true);
  expect(JSON.stringify(palette(withTrack(), field(ID.cat), ID.scene, 'actions'))).toMatch(
    /goAlong/,
  );
});
