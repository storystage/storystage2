import type { Expression, NodeId, Statement } from '@storystage/ast';
import { basisFor } from '@storystage/check';
import {
  STARTING_STORY,
  exampleProduction,
  sketchesInRows,
  withFilmKind,
  type CheckItem,
  type Production,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { addMarker, groundedPlace, renameMarker } from '../production/markers.ts';
import { newProduction } from '../storyboard/edits.ts';
import { CHECKS, passes, type LearnView } from './checks.ts';
import { FILMS, filmNamed } from './films.ts';
import { NO_SCREEN, type Screen } from './signals.ts';

// Learn's guided films (decision 0077; D's words in docs/learn): each step's check, read from the
// film and the screen, as its `check` says in plain words.

const view = (production: Production, more: Partial<LearnView> = {}): LearnView => ({
  production,
  mode: 'storyboard',
  scene: null,
  screen: NO_SCREEN,
  exportOpen: false,
  exported: 'idle',
  ...more,
});

/** The example, with scene 1's card, first frame and storyboard changed by `change`. */
function example(change: (p: Production) => Production = (p) => p): Production {
  return change(exampleProduction());
}

const scene1 = (p: Production) => p.manifest.runningOrder[0]!.scene;
const withCard = (p: Production, card: Partial<Production['storyboard']['cards'][number]>) => ({
  ...p,
  storyboard: {
    ...p.storyboard,
    cards: p.storyboard.cards.map((c) => (c.id === scene1(p) ? { ...c, ...card } : c)),
  },
});
const firstFrameOf = (p: Production) =>
  p.frames.filter((f) => f.scene === scene1(p)).sort((a, b) => a.order - b.order)[0]!;
const withFirstFrame = (p: Production, frame: Partial<Production['frames'][number]>) => {
  const first = firstFrameOf(p);
  return { ...p, frames: p.frames.map((f) => (f.id === first.id ? { ...f, ...frame } : f)) };
};

describe('the guided films', () => {
  it('are D’s six, in order, each with its steps', () => {
    expect(FILMS.map((f) => f.film.id)).toEqual([
      'first-frame',
      'make-them-speak',
      'same-code-tiles',
      'check-and-export',
      'make-it-interactive',
      'mark-the-spot',
    ]);
    for (const { film } of FILMS) expect(film.steps.length).toBeGreaterThan(0);
  });

  it('give every step of a film that’s offered a check', () => {
    for (const { film, offered } of FILMS)
      if (offered) for (const s of film.steps) expect(CHECKS[film.id]?.[s.id], s.id).toBeDefined();
  });
});

describe('film 1, Plan your first frame', () => {
  const check = (step: string, v: LearnView, start?: LearnView) =>
    passes(CHECKS['first-frame']![step]!, v, start ?? v);

  it('checks the Storyboard is open', () => {
    expect(check('open-storyboard', view(newProduction(), { mode: 'production' }))).toBe(false);
    expect(check('open-storyboard', view(newProduction()))).toBe(true);
  });

  it('checks the title, logline and synopsis have words, not just spaces', () => {
    const empty = newProduction();
    for (const step of ['title', 'logline', 'synopsis'])
      expect(check(step, view(empty)), step).toBe(false);
    const spaces = {
      ...empty,
      manifest: { ...empty.manifest, title: '  ' },
      storyboard: { ...empty.storyboard, logline: ' ', synopsis: ' ' },
    };
    for (const step of ['title', 'logline', 'synopsis'])
      expect(check(step, view(spaces)), step).toBe(false);
    for (const step of ['title', 'logline', 'synopsis'])
      expect(check(step, view(example())), step).toBe(true);
  });

  it('checks scene 1 is there, with a heading and a cast', () => {
    expect(check('add-scene', view(newProduction()))).toBe(false);
    expect(check('add-scene', view(example()))).toBe(true);
    expect(check('heading', view(example((p) => withCard(p, { heading: '' }))))).toBe(false);
    expect(check('heading', view(example()))).toBe(true);
    expect(check('cast', view(example((p) => withCard(p, { cast: [] }))))).toBe(false);
    expect(check('cast', view(example()))).toBe(true);
  });

  it('checks scene 1 has a frame, with one of its cast sketched on it and a caption', () => {
    const noFrames = example((p) => ({
      ...p,
      frames: p.frames.filter((f) => f.scene !== scene1(p)),
    }));
    expect(check('add-frame', view(noFrames))).toBe(false);
    expect(check('add-frame', view(example()))).toBe(true);
    const p = example();
    const cast = p.storyboard.cards.find((c) => c.id === scene1(p))!.cast;
    const sketch = { ...firstFrameOf(p).sketches[0]!, item: cast[0]! };
    expect(check('sketch', view(withFirstFrame(p, { sketches: [] })))).toBe(false);
    expect(check('sketch', view(withFirstFrame(p, { sketches: [sketch] })))).toBe(true);
    const notCast = { ...sketch, item: 'example/Prop/nobody' as never };
    expect(check('sketch', view(withFirstFrame(p, { sketches: [notCast] })))).toBe(false);
    // A stand-in in the cast is the same stand-in sketched, though read from the file apart.
    const owl = withCard(p, { cast: [{ standIn: 'owl', size: { x: 1, y: 1, z: 1 } }] });
    const owlSketch = { ...sketch, item: { standIn: 'owl', size: { x: 1, y: 1, z: 1 } } };
    expect(check('sketch', view(withFirstFrame(owl, { sketches: [owlSketch] })))).toBe(true);
    expect(check('caption', view(withFirstFrame(p, { caption: ' ' })))).toBe(false);
    expect(check('caption', view(withFirstFrame(p, { caption: 'The penguin looks up.' })))).toBe(
      true,
    );
  });

  it('doesn’t count what an imported Alice world starts with as the learner’s (spec 19, 8)', () => {
    const p = example();
    const cast = p.storyboard.cards.find((c) => c.id === scene1(p))!.cast;
    const rows = sketchesInRows(
      cast.flatMap((id) => (typeof id === 'string' ? [{ id, aspect: 1 }] : [])),
    );
    expect(rows.length).toBeGreaterThan(0);
    const imported = (storyboard: Partial<Production['storyboard']>, sketches = rows) => {
      const with1 = withFirstFrame(p, { sketches });
      return view({
        ...with1,
        manifest: { ...with1.manifest, origin: 'alice' },
        storyboard: { ...with1.storyboard, ...storyboard },
      });
    };
    const asImported = imported(STARTING_STORY);
    for (const step of ['logline', 'synopsis', 'sketch'])
      expect(check(step, asImported), step).toBe(false);
    // Their own words, and a sketch they've moved.
    const own = imported({ logline: 'A fox wants the moon.', synopsis: 'It climbs a hill.' }, [
      { ...rows[0]!, x: 0.31 },
      ...rows.slice(1),
    ]);
    for (const step of ['logline', 'synopsis', 'sketch']) expect(check(step, own), step).toBe(true);
  });

  it('checks the shot changed since the step began', () => {
    const p = withFirstFrame(example(), { shot: 'medium' });
    expect(check('shot', view(p), view(p))).toBe(false);
    expect(check('shot', view(withFirstFrame(p, { shot: 'closeUp' })), view(p))).toBe(true);
  });
});

// Scene 1's code: the example's, where the penguin (field scene1p) says "Oh no, the ice is moving!"
const PENGUIN = 'scene1p' as NodeId;
const FOX = 'scene1f' as NodeId;
let n = 0;
const id = () => `t${n++}` as NodeId;
const on = (field: NodeId): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: { id: id(), kind: 'this' },
  field,
});
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const call = (
  field: NodeId,
  name: string,
  args: Record<string, Expression> = {},
  details: Record<string, Expression> = {},
): Statement => ({
  id: id(),
  kind: 'call',
  target: on(field),
  callee: { kind: 'story', name },
  args,
  details,
});
const say = (field: NodeId, words = 'Hello') => call(field, 'say', { text: text(words) });
const speak = (field: NodeId, words = 'Hello', details: Record<string, Expression> = {}) =>
  call(field, 'speakLine', { text: text(words) }, details);
const turn = (field: NodeId) =>
  call(field, 'turn', {
    direction: { id: id(), kind: 'enum', type: 'TurnDirection', value: 'left' },
    amount: { id: id(), kind: 'number', value: 0.25 },
  });

/** The example, with scene 1's "When the scene starts" holding `body`. */
function coded(...body: Statement[]): Production {
  const p = example();
  const method = p.scenes.find((s) => s.id === scene1(p))!.method;
  return {
    ...p,
    program: {
      ...p.program,
      types: p.program.types.map((t) => ({
        ...t,
        methods: t.methods.map((m) => (m.id === method ? { ...m, body } : m)),
      })),
    },
  };
}

const screen = (more: Partial<Screen>): Screen => ({ ...NO_SCREEN, ...more });
const rehearsedOnce = (p: Production) => screen({ rehearsed: { [scene1(p)]: 1 } });

describe('film 2, Make your character speak', () => {
  const check = (step: string, v: LearnView, start?: LearnView) =>
    passes(CHECKS['make-them-speak']![step]!, v, start ?? v);
  const p = example();
  const at = (more: Partial<LearnView>) => view(p, { mode: 'production', ...more });

  it('checks the Production stage is open on scene 1', () => {
    expect(check('open-production', at({ scene: scene1(p) }))).toBe(true);
    expect(check('open-production', at({ scene: scene1(p), mode: 'storyboard' }))).toBe(false);
    expect(check('open-production', at({ scene: p.manifest.runningOrder[1]!.scene }))).toBe(false);
  });

  it('checks one of scene 1’s cast is on the stage', () => {
    expect(check('place', at({}))).toBe(true);
    const empty = {
      ...p,
      scenes: p.scenes.map((s) =>
        s.id === scene1(p) ? { ...s, setup: { ...s.setup, objects: [] } } : s,
      ),
    };
    expect(check('place', view(empty))).toBe(false);
    // The fox is on the stage, but not in scene 1's cast.
    const foxOnly = withCard(p, { cast: [] });
    expect(check('place', view(foxOnly))).toBe(false);
  });

  it('checks Blocks for shows one of scene 1’s cast', () => {
    const blocksFor = (field: NodeId | null, scene = scene1(p)) =>
      at({ screen: screen({ blocksFor: { scene, field } }) });
    expect(check('blocks-for', blocksFor(PENGUIN))).toBe(true);
    expect(check('blocks-for', blocksFor(FOX))).toBe(false);
    expect(check('blocks-for', blocksFor(null))).toBe(false);
    expect(check('blocks-for', at({}))).toBe(false);
    expect(check('blocks-for', blocksFor(PENGUIN, p.manifest.runningOrder[1]!.scene))).toBe(false);
  });

  it('checks scene 1’s code has a say for its cast, with words in it', () => {
    expect(check('say-block', view(coded()))).toBe(false);
    expect(check('say-block', view(coded(say(FOX))))).toBe(false);
    expect(check('say-block', view(coded(say(PENGUIN, ''))))).toBe(false);
    expect(check('say-block', view(coded(say(PENGUIN, ' '))))).toBe(false);
    expect(check('say-block', view(coded(say(PENGUIN, 'Oh no!'))))).toBe(true);
  });

  it('checks scene 1 was rehearsed since the step began', () => {
    expect(check('rehearse', at({}), at({}))).toBe(false);
    expect(check('rehearse', at({ screen: rehearsedOnce(p) }), at({}))).toBe(true);
    const other = screen({ rehearsed: { [p.manifest.runningOrder[1]!.scene]: 1 } });
    expect(check('listen', at({ screen: other }), at({}))).toBe(false);
    expect(check('listen', at({ screen: rehearsedOnce(p) }), at({}))).toBe(true);
  });

  it('checks a speak line comes after the say, with words or a line from the script', () => {
    expect(check('speak-line', view(coded(say(PENGUIN), speak(PENGUIN))))).toBe(true);
    expect(check('speak-line', view(coded(speak(PENGUIN), say(PENGUIN))))).toBe(false);
    expect(check('speak-line', view(coded(say(PENGUIN), speak(FOX))))).toBe(false);
    expect(check('speak-line', view(coded(say(PENGUIN), speak(PENGUIN, ''))))).toBe(false);
    expect(check('speak-line', view(coded(say(PENGUIN), speak(PENGUIN, 'Hi'))))).toBe(true);
    const line = { line: { id: id(), kind: 'text', value: 'line-1' } as Expression };
    expect(check('speak-line', view(coded(say(PENGUIN), speak(PENGUIN, '', line))))).toBe(true);
  });
});

describe('film 3, Same code, new look: Tiles', () => {
  const check = (step: string, v: LearnView, start?: LearnView) =>
    passes(CHECKS['same-code-tiles']![step]!, v, start ?? v);
  const tiles = screen({ editor: 'tiles' });
  const blocks = screen({ editor: 'blocks' });

  it('checks the Production stage is open, and scene 1 has code', () => {
    expect(check('open-production', view(coded(say(PENGUIN)), { mode: 'production' }))).toBe(true);
    expect(check('open-production', view(coded(), { mode: 'production' }))).toBe(false);
    expect(check('open-production', view(coded(say(PENGUIN))))).toBe(false);
  });

  it('checks Tiles is showing, with the say', () => {
    expect(check('switch', view(example(), { screen: tiles }))).toBe(true);
    expect(check('switch', view(example(), { screen: blocks }))).toBe(false);
    expect(check('find', view(coded(say(PENGUIN)), { screen: tiles }))).toBe(true);
    expect(check('find', view(coded(say(PENGUIN)), { screen: blocks }))).toBe(false);
    expect(check('find', view(coded(), { screen: tiles }))).toBe(false);
  });

  it('checks Blocks for shows the character who has the say', () => {
    const p = coded(say(PENGUIN));
    const blocksFor = (field: NodeId | null) =>
      view(p, { screen: screen({ editor: 'tiles', blocksFor: { scene: scene1(p), field } }) });
    expect(check('blocks-for', blocksFor(PENGUIN))).toBe(true);
    expect(check('blocks-for', blocksFor(FOX))).toBe(false);
    expect(check('blocks-for', blocksFor(null))).toBe(false);
    expect(check('blocks-for', view(p))).toBe(false);
  });

  it('checks a turn comes before the say, and is still there in Blocks', () => {
    expect(check('turn-tile', view(coded(turn(PENGUIN), say(PENGUIN))))).toBe(true);
    expect(check('turn-tile', view(coded(say(PENGUIN), turn(PENGUIN))))).toBe(false);
    expect(check('turn-tile', view(coded(turn(FOX), say(PENGUIN))))).toBe(false);
    const turned = coded(turn(PENGUIN), say(PENGUIN));
    expect(check('back-to-blocks', view(turned, { screen: blocks }))).toBe(true);
    expect(check('back-to-blocks', view(turned, { screen: tiles }))).toBe(false);
    expect(check('back-to-blocks', view(coded(say(PENGUIN)), { screen: blocks }))).toBe(false);
  });

  it('checks scene 1 was rehearsed since the step began', () => {
    const p = example();
    expect(check('rehearse', view(p, { screen: rehearsedOnce(p) }), view(p))).toBe(true);
    expect(check('rehearse', view(p), view(p))).toBe(false);
  });
});

describe('film 4, Check and export your film', () => {
  const check = (step: string, v: LearnView, start?: LearnView) =>
    passes(CHECKS['check-and-export']![step]!, v, start ?? v);
  const p = example();
  const room = (more: Partial<LearnView> = {}) => view(p, { mode: 'screening', ...more });

  it('checks the Screening room is open, and the film played since the step began', () => {
    expect(check('open-screening', room())).toBe(true);
    expect(check('open-screening', view(p))).toBe(false);
    expect(check('compare', room())).toBe(true);
    expect(check('play', room(), room())).toBe(false);
    expect(check('play', room({ screen: screen({ played: 1 }) }), room())).toBe(true);
  });

  it('checks every frame of scene 1 has a current result, each flag on it kept', () => {
    // The example's frames haven't been checked.
    expect(check('look', room())).toBe(false);
    /** Scene 1's frames, each checked now with `flag` flagged, and `kept` kept. */
    const checked = (flag: boolean, kept: boolean): Production => {
      const items: CheckItem[] = flag
        ? [{ id: 'shot', kind: 'shot', outcome: 'flag', words: 'The shot is wider.' }]
        : [{ id: 'shot', kind: 'shot', outcome: 'passed', words: 'The shot matches.' }];
      return {
        ...p,
        frames: p.frames.map((f) =>
          f.scene === scene1(p)
            ? { ...f, check: { basis: basisFor(p, f, items), items, kept: kept ? ['shot'] : [] } }
            : f,
        ),
      };
    };
    expect(check('look', view(checked(false, false), { mode: 'screening' }))).toBe(true);
    expect(check('look', view(checked(true, false), { mode: 'screening' }))).toBe(false);
    expect(check('look', view(checked(true, true), { mode: 'screening' }))).toBe(true);
    // Changed since it was checked: its result is stale.
    const changed = withFirstFrame(checked(false, false), { caption: 'Something new.' });
    expect(check('look', view(changed, { mode: 'screening' }))).toBe(false);
  });

  it('checks the film was saved', () => {
    expect(check('save', room())).toBe(false);
    expect(check('save', room({ exported: 'done' }))).toBe(true);
    expect(check('save', room({ exported: 'running' }))).toBe(false);
    expect(check('save', room({ exported: 'unsaved' }))).toBe(false);
  });
});

describe('film 5, Make your film interactive', () => {
  const check = (step: string, v: LearnView, start?: LearnView) =>
    passes(CHECKS['make-it-interactive']![step]!, v, start ?? v);
  /** The example, with this in scene 1's own code, and an event that waits for `event`. */
  const waiting = (event: string, body: Statement[] = [], own: Statement[] = []) => {
    const p = coded(...own);
    const listener = {
      id: id(),
      kind: 'listener' as const,
      event,
      args: {},
      details: {},
      params: [],
      body,
    };
    const types = p.program.types.map((t, i) => (i === 0 ? { ...t, listeners: [listener] } : t));
    return { ...p, program: { ...p.program, types } };
  };
  const CLICK = 'clickOnScreen';

  it('checks the film is interactive', () => {
    expect(check('interactive', view(withFilmKind(example(), 'linear')))).toBe(false);
    expect(check('interactive', view(withFilmKind(example(), 'interactive')))).toBe(true);
  });

  it('checks the Production stage is on scene 1, with one of its cast there', () => {
    const p = example();
    const at = (more: Partial<LearnView>) => view(p, { mode: 'production', ...more });
    expect(check('open-production', at({ scene: scene1(p) }))).toBe(true);
    expect(check('open-production', at({ scene: p.manifest.runningOrder[1]!.scene }))).toBe(false);
    expect(
      check(
        'open-production',
        view(withCard(p, { cast: [] }), { mode: 'production', scene: scene1(p) }),
      ),
    ).toBe(false);
  });

  it('checks scene 1 has the event, and one of its cast answers in it, not elsewhere', () => {
    expect(check('event', view(coded()))).toBe(false);
    expect(check('event', view(waiting('keyPress')))).toBe(false);
    expect(check('event', view(waiting(CLICK)))).toBe(true);
    expect(check('answer', view(waiting(CLICK)))).toBe(false);
    expect(check('answer', view(waiting(CLICK, [speak(PENGUIN, 'Hi')])))).toBe(true);
    expect(check('answer', view(waiting(CLICK, [say(PENGUIN, 'Hi')])))).toBe(true);
    expect(check('answer', view(waiting(CLICK, [speak(PENGUIN, '')])))).toBe(false);
    expect(check('answer', view(waiting(CLICK, [speak(FOX, 'Hi')])))).toBe(false);
    expect(check('answer', view(waiting('keyPress', [speak(PENGUIN, 'Hi')])))).toBe(false);
    expect(check('answer', view(waiting(CLICK, [], [speak(PENGUIN, 'Hi')])))).toBe(false);
  });

  it('checks scene 1 has waited, and been clicked, since each step began', () => {
    const p = example();
    const other = p.manifest.runningOrder[1]!.scene;
    for (const [step, count] of [
      ['play', 'waited'],
      ['click', 'answered'],
    ] as const) {
      const at = (scene: string) => view(p, { screen: screen({ [count]: { [scene]: 1 } }) });
      expect(check(step, view(p), view(p)), step).toBe(false);
      expect(check(step, at(scene1(p)), view(p)), step).toBe(true);
      expect(check(step, at(scene1(p)), at(scene1(p))), step).toBe(false);
      expect(check(step, at(other), view(p)), step).toBe(false);
    }
  });
});

describe('film 6, Mark the spot', () => {
  const check = (step: string, v: LearnView, start?: LearnView, seen = false) =>
    passes(CHECKS['mark-the-spot']![step]!, v, start ?? v, seen);
  const second = (p: Production) => p.manifest.runningOrder[1]!.scene;
  const UP = {
    position: { x: 1, y: 1.6, z: 2 },
    rotation: { x: 0.2, y: 0, z: 0, w: Math.sqrt(1 - 0.04) },
    scale: { x: 1, y: 1, z: 1 },
  };
  const marked = (p: Production, place = UP, scene = scene1(p)) => {
    const added = addMarker(p, scene, place, (name) => name);
    if (!added.ok) throw new Error('not added');
    return added.step.production;
  };
  const markerField = (p: Production) =>
    p.program.types.flatMap((t) => t.fields).find((x) => x.name === 'marker1')!.id;

  it('checks the Production stage is on scene 1, with one of its cast there', () => {
    const p = example();
    const at = (scene: string) => view(p, { mode: 'production', scene: scene as never });
    expect(check('open-production', at(scene1(p)))).toBe(true);
    expect(check('open-production', at(second(p)))).toBe(false);
  });

  it('checks Look around is chosen, and its view has moved since the step began', () => {
    const p = example();
    const at = (looking: boolean, moves: number, scene = scene1(p)) =>
      view(p, { screen: screen({ view: { scene, looking }, lookedAround: { [scene]: moves } }) });
    expect(check('look-around', at(false, 0))).toBe(false);
    expect(check('look-around', at(true, 0), at(false, 0))).toBe(false);
    expect(check('look-around', at(true, 1), at(false, 0))).toBe(true);
    // It had moved before the step began, and not since.
    expect(check('look-around', at(true, 1))).toBe(false);
    // Moved, then back in Camera view: a marker added there would be at the camera.
    expect(check('look-around', at(false, 1), at(false, 0), true)).toBe(false);
    expect(check('look-around', at(true, 1, second(p)), at(false, 0))).toBe(false);
  });

  it('checks the view has gone closer since the step began, in Look around', () => {
    const p = example();
    const at = (looking: boolean, closer: number) =>
      view(p, {
        screen: screen({
          view: { scene: scene1(p), looking },
          lookedAround: { [scene1(p)]: closer + 1 },
          wentCloser: { [scene1(p)]: closer },
        }),
      });
    // Moved, but not closer.
    expect(check('zoom-in', at(true, 0), view(p))).toBe(false);
    expect(check('zoom-in', at(true, 1), at(true, 0))).toBe(true);
    expect(check('zoom-in', at(true, 1))).toBe(false);
    expect(check('zoom-in', at(false, 1), at(true, 0))).toBe(false);
  });

  it('checks Camera view is chosen again', () => {
    const p = example();
    const at = (looking: boolean) =>
      view(p, { screen: screen({ view: { scene: scene1(p), looking } }) });
    expect(check('camera-view', at(true))).toBe(false);
    expect(check('camera-view', at(false))).toBe(true);
    expect(check('camera-view', view(p))).toBe(false);
  });

  it('checks scene 1 has a marker, on the ground, with a name of its own', () => {
    const p = example();
    expect(check('add', view(p))).toBe(false);
    expect(check('add', view(marked(p, UP, second(p))))).toBe(false);
    const up = marked(p);
    expect(check('add', view(up))).toBe(true);
    expect(check('ground', view(up))).toBe(false);
    expect(check('ground', view(marked(p, groundedPlace(UP)!)))).toBe(true);
    expect(check('rename', view(up))).toBe(false);
    const named = renameMarker(up, scene1(p), 'marker1', 'by the tree', 'Rename');
    if (!named.ok) throw new Error('not renamed');
    expect(check('rename', view(named.step.production))).toBe(true);
  });

  it('checks one of the cast goes to a marker, not to somewhere else', () => {
    const going = (name: string, who: NodeId, to?: NodeId) => {
      const p = marked(coded());
      const target = to ?? markerField(p);
      const method = p.scenes.find((x) => x.id === scene1(p))!.method;
      const types = p.program.types.map((t) => ({
        ...t,
        methods: t.methods.map((m) =>
          m.id === method ? { ...m, body: [call(who, name, { target: on(target) })] } : m,
        ),
      }));
      return view({ ...p, program: { ...p.program, types } });
    };
    for (const name of ['walkTo', 'runTo', 'moveTo'])
      expect(check('go', going(name, PENGUIN)), name).toBe(true);
    expect(check('go', going('turnToFace', PENGUIN))).toBe(false);
    expect(check('go', going('walkTo', FOX))).toBe(false);
    expect(check('go', going('walkTo', PENGUIN, FOX))).toBe(false);
    expect(check('go', view(marked(coded())))).toBe(false);
  });

  it('checks scene 1 was rehearsed since the step began', () => {
    const p = example();
    expect(check('rehearse', view(p))).toBe(false);
    expect(check('rehearse', view(p, { screen: rehearsedOnce(p) }), view(p))).toBe(true);
  });
});

describe('filmNamed', () => {
  it('finds a film by its id', () => {
    expect(filmNamed('first-frame')?.film.title).toBe('Plan your first frame');
    expect(filmNamed('nothing')).toBeUndefined();
  });
});
