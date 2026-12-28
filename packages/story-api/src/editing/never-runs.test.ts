import { nodeId } from '@storystage/ast';
import type { Expression, ListenerDecl, NodeId, Program, Statement } from '@storystage/ast';
import { applyAll } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { checkProgram } from '../catalog/program-check.ts';
import { cascadeFor } from './cascade.ts';
import { canDrop } from './drop.ts';
import { addItemPlace, itemChange, listenerListOf } from './lists.ts';
import { neverRuns } from './never-runs.ts';
import { call, field, ID, mint, scene, text } from './testing.ts';
import { describer } from './words.ts';

// The two events for moving things (spec 23): choosing their objects one at a time, and what can
// never run in them.

const none = (): Expression => ({ id: mint(), kind: 'none' });
const things = (...ids: NodeId[]): Expression => ({
  id: mint(),
  kind: 'arrayOf',
  of: { kind: 'story', name: 'Model' },
  items: ids.map((x) => field(x)),
});
const event = (
  name: string,
  args: Record<string, Expression>,
  body: Statement[] = [],
): ListenerDecl => ({
  id: mint(),
  kind: 'listener',
  event: name,
  args,
  details: {},
  params: [],
  body,
});
const hello = () => call(field(ID.cat), 'say', { text: text('Hello') }) as Statement;
function having(...listeners: ListenerDecl[]): Program {
  const p = scene();
  const [own, ...rest] = p.types;
  return { ...p, types: [{ ...own!, listeners }, ...rest] };
}
const wordsOf = (p: Program, l: ListenerDecl) => describer(p).inside(l, ID.scene);

describe('what the viewer moves, one at a time', () => {
  it('offers what’s drawn, as a list of one: not the camera, a number or a joint', () => {
    const l = event('letViewerMove', { objects: none() });
    const p = having(l);
    const menu = cascadeFor(
      p,
      { kind: 'value', node: l.id, slot: 'args', param: 'objects' },
      mint,
      { jointsOf: () => ['head'] } as never,
    );
    expect(menu.map((c) => c.words)).toEqual(['cat', 'chair', 'rex']);
    expect(menu.every((c) => !c.choices)).toBe(true);
    expect(menu[0]!.value).toMatchObject({
      kind: 'arrayOf',
      items: [{ kind: 'fieldRef', field: ID.cat }],
    });
  });

  it('adds another, and offers only those not chosen yet', () => {
    const objects = things(ID.cat);
    const l = event('letViewerMove', { objects });
    const p = having(l);
    expect(listenerListOf(p, objects.id)).toMatchObject({
      slot: 'args',
      name: 'objects',
      words: 'what the viewer moves',
    });
    const place = addItemPlace(p, objects.id)!;
    expect(cascadeFor(p, place, mint).map((c) => c.words)).toEqual(['chair', 'rex']);
    const change = itemChange(p, objects.id, 1, field(ID.chair));
    if (!change.ok) throw new Error(change.reason);
    const made = applyAll(p, change.edits).program;
    // All of them, so "and"; a click takes any of them, so "or".
    expect(wordsOf(made, made.types[0]!.listeners[0]!)).toBe('let the viewer move cat and chair');
    expect(checkProgram(made)).toEqual([]);
  });

  it('leaves the last one’s place to be chosen again, as the event needs one', () => {
    const onto = things(ID.chair);
    const l = event('droppedOn', { objects: things(ID.cat, ID.rex), onto });
    const p = having(l);
    expect(wordsOf(p, l)).toBe('when cat or rex is dropped on chair');
    const change = itemChange(p, onto.id, 0, null);
    if (!change.ok) throw new Error(change.reason);
    expect(change.label).toBe('Take chair out of when cat or rex is dropped on chair');
    const made = applyAll(p, change.edits).program;
    expect(made.types[0]!.listeners[0]!.args['onto']!.kind).toBe('none');
  });

  it('refuses the camera', () => {
    const objects = things(ID.cat);
    const p = having(event('letViewerMove', { objects }));
    expect(itemChange(p, objects.id, 1, field(ID.camera)).ok).toBe(false);
  });
});

describe('an event that holds no blocks', () => {
  const move = (body: Statement[] = []) =>
    event('moveWithArrowKeys', { object: field(ID.cat) }, body);

  it('takes none, new or moved, at any depth, and says why', () => {
    const inside = { id: mint(), kind: 'doTogether', body: [] } as unknown as Statement;
    const l = move([inside]);
    const p = having(l);
    const why = { ok: false, reason: 'This event works by itself, so no blocks go inside it.' };
    for (const parent of [l.id, inside.id]) {
      const place = { kind: 'statement', parent, slot: 'body', index: 0 } as const;
      expect(canDrop(p, place, hello())).toEqual(why);
      expect(canDrop(p, place, { existing: ID.say })).toEqual(why);
    }
  });

  it('lets one an older film has there be moved out', () => {
    const old = hello();
    const p = having(move([old]));
    const place = { kind: 'statement', parent: ID.main, slot: 'body', index: 0 } as const;
    expect(canDrop(p, place, { existing: old.id }).ok).toBe(true);
  });

  it('says that what’s in it never runs, and nothing when it’s empty', () => {
    const l = move([hello()]);
    expect(neverRuns(having(l), l)).toBe(
      'What’s in here never runs. Move it to “when an arrow key is pressed”, or take it out.',
    );
    const drag = event('letViewerMove', { objects: things(ID.cat) }, [hello()]);
    expect(neverRuns(having(drag), drag)).toBe('What’s in here never runs. Take it out.');
    const empty = move();
    expect(neverRuns(having(empty), empty)).toBeNull();
  });
});

describe('a drop that can never happen', () => {
  const drop = (...ids: NodeId[]) =>
    event('droppedOn', { objects: things(...ids), onto: things(ID.chair) }, [hello()]);
  const move = (...ids: NodeId[]) => event('letViewerMove', { objects: things(...ids) });

  it('is said when the viewer can move none of them', () => {
    const l = drop(ID.cat);
    const why = 'The viewer can’t move cat, so this never runs. Add it to “let the viewer move”.';
    expect(neverRuns(having(l), l)).toBe(why);
    expect(neverRuns(having(l, move(ID.chair)), l)).toBe(why);
    // One still to be filled in lets nothing move yet.
    expect(neverRuns(having(l, event('letViewerMove', { objects: none() })), l)).toBe(why);
    const two = drop(ID.cat, ID.rex);
    expect(neverRuns(having(two), two)).toContain('can’t move cat or rex,');
  });

  it('isn’t when one can be moved, in any of the scene’s events', () => {
    const l = drop(ID.cat, ID.rex);
    expect(neverRuns(having(move(ID.chair), l, move(ID.rex)), l)).toBeNull();
  });

  it('isn’t when it can’t be told, or nothing is chosen yet', () => {
    const inVariable = {
      id: mint(),
      kind: 'variableRef',
      variable: nodeId('listvr'),
    } as Expression;
    const l = drop(ID.cat);
    expect(neverRuns(having(l, event('letViewerMove', { objects: inVariable })), l)).toBeNull();
    const unsure = event('droppedOn', { objects: inVariable, onto: things(ID.chair) });
    expect(neverRuns(having(unsure), unsure)).toBeNull();
    const fresh = event('droppedOn', { objects: none(), onto: none() });
    expect(neverRuns(having(fresh), fresh)).toBeNull();
  });

  it('is never said of any other event', () => {
    const l = event('clickOnObject', {}, [hello()]);
    expect(neverRuns(having(l), l)).toBeNull();
  });
});
