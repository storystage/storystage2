import { validateProgram, type Statement } from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import {
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  method,
  n,
  on,
  resource,
  self,
  statement,
  text,
  userType,
  world,
} from './alice-testing.ts';
import { buildProgram } from './code.ts';
import type { AliceNode } from './decode.ts';
import { importSetUp } from './world.ts';

// Spec 19, 3.2: the script is what Alice does when the scene starts, whatever its methods are called.

const camera = field('camera', javaType('SCamera'));
const catType = userType('Cat', javaType('SBiped'));
const cat = field('cat', catType, create(resource('biped', 'Alice')));
const say = (words: string, on_ = true) =>
  statement(invoke(on(cat), javaMethod('SModel', 'say'), [text(words)]), on_);
const run = (m: AliceNode) => statement(invoke(self(), m));
const note = (words: string) => n('Comment', { text: words });
const listen = (name: string, blocks: AliceNode[]) =>
  statement(
    invoke(self(), javaMethod('SScene', name), [
      n('LambdaExpression', {
        value: n('UserLambda', {
          requiredParameters: [],
          body: n('BlockStatement', { statements: blocks }),
        }),
      }),
    ]),
  );
const starts = (...blocks: AliceNode[]) => listen('addSceneActivationListener', blocks);
const clicks = (...blocks: AliceNode[]) => listen('addMouseClickOnScreenListener', blocks);
const events = (...adds: AliceNode[]) => method('initializeEventListeners', adds);

function build(...methods: AliceNode[]) {
  const alice = world([camera, cat], [], methods);
  const built = buildProgram(alice, importSetUp(alice));
  expect(validateProgram(built.program, { check: (p) => checkProgram(p) })).toEqual([]);
  const scene = built.program.types[0]!;
  const names = new Map(scene.methods.map((m) => [m.id, m.name]));
  /** `say Hello` for the cat's words, `// note`, or `run hop` for one of the scene's methods. */
  const reads = (body: readonly Statement[]) =>
    body.map((s) => {
      if (s.kind === 'comment') return `// ${s.text}`;
      if (s.kind !== 'call') return s.kind;
      if (s.callee.kind === 'user') return `run ${names.get(s.callee.method)}`;
      const words = s.args['text'];
      return `say ${words?.kind === 'text' ? words.value : '?'}`;
    });
  const script = scene.methods.find((m) => m.id === built.sceneMethod)!;
  return {
    script: [script.name, ...reads(script.body)],
    others: scene.methods.filter((m) => m !== script).map((m) => [m.name, ...reads(m.body)]),
    events: scene.listeners.map((l) => [l.event, ...reads(l.body)]),
    gaps: built.gaps.filter((g) => g.kind !== 'model').map((g) => g.why),
  };
}

describe('the script is what the scene does when it starts', () => {
  it('is the one method the event runs, by any name, with the event’s notes', () => {
    for (const name of ['myFirstMethod', 'MyFirstMethod', 'final']) {
      const story = method(name, [say('Hello')]);
      expect(build(story, events(starts(note('Go'), run(story))))).toEqual({
        script: [name, '// Go', 'say Hello'],
        others: [],
        events: [],
        gaps: [],
      });
    }
  });

  it('is the event’s own blocks, in order, when it does more than that', () => {
    const story = method('myFirstMethod', [say('Hello')]);
    expect(build(story, events(starts(run(story), say('The end'))))).toEqual({
      script: ['whenTheSceneStarts', 'run myFirstMethod', 'say The end'],
      others: [['myFirstMethod', 'say Hello']],
      events: [],
      gaps: [],
    });
  });

  it('leaves out Alice’s empty first method, but for its note, when nothing runs it', () => {
    const empty = method('myFirstMethod', [note('Alice’s own')]);
    expect(build(empty, events(starts(say('Hello'))))).toEqual({
      script: ['myFirstMethod', '// Alice’s own', 'say Hello'],
      others: [],
      events: [],
      gaps: [],
    });
  });

  it('is empty in a game that waits for a click, so it doesn’t play twice', () => {
    const game = method('myFirstMethod', [say('Hello')]);
    for (const start of [[starts()], []])
      expect(build(game, events(...start, clicks(run(game))))).toEqual({
        script: ['whenTheSceneStarts'],
        others: [['myFirstMethod', 'say Hello']],
        events: [['clickOnScreen', 'run myFirstMethod']],
        gaps: [],
      });
    // A call that's switched off starts nothing.
    const off = statement(invoke(self(), game), false);
    expect(build(game, events(starts(off), clicks(run(game)))).script[0]).toBe(
      'whenTheSceneStarts',
    );
  });

  it('is still the first method where nothing in the world runs it', () => {
    const story = method('myFirstMethod', [say('Hello')]);
    expect(build(story).script).toEqual(['myFirstMethod', 'say Hello']);
    expect(build(story, events(starts())).script).toEqual(['myFirstMethod', 'say Hello']);
    expect(build(story, events(clicks(say('Ouch')))).script).toEqual([
      'myFirstMethod',
      'say Hello',
    ]);
  });

  it('runs the set-up’s code once, though a game can start again', () => {
    const game = method('myFirstMethod', [say('Hello')]);
    const custom = method('performCustomSetup', [say('Ready')]);
    expect(build(custom, game, events(starts(run(game)), clicks(run(game))))).toMatchObject({
      script: ['whenTheSceneStarts', 'say Ready', 'run myFirstMethod'],
      others: [['myFirstMethod', 'say Hello']],
    });
    expect(build(custom, game, events(starts(run(game)))).script).toEqual([
      'myFirstMethod',
      'say Ready',
      'say Hello',
    ]);
  });

  it('keeps a second start event alongside the script', () => {
    const story = method('myFirstMethod', [say('Hello')]);
    const made = build(
      story,
      events(starts(say('Aside')), starts(run(story)), clicks(say('Ouch'))),
    );
    expect(made).toMatchObject({
      script: ['myFirstMethod', 'say Hello'],
      events: [
        ['sceneStart', 'say Aside'],
        ['clickOnScreen', 'say Ouch'],
      ],
      gaps: [],
    });
    // A film to watch ends with its script, so the report says so.
    const film = build(story, events(starts(say('Aside')), starts(run(story))));
    expect(film.gaps).toEqual([expect.stringContaining('may be cut short')]);
  });
});

it('finds the scene’s events and set-up when their methods were renamed', () => {
  const story = method('main', [say('Hello')]);
  const custom = method('gettingReady', [say('Ready')]);
  const adds = method('initializeEventListener', [starts(run(story)), clicks(say('Ouch'))]);
  const generated = method('performGeneratedSetUp', [], { level: 'MANAGED' });
  const active = method(
    'handleActiveChanged',
    [
      n('ConditionalStatement', {
        booleanExpressionBodyPairs: [
          n('BooleanExpressionBodyPair', {
            expression: n('BooleanLiteral', { value: true }),
            body: n('BlockStatement', { statements: [run(generated), run(custom), run(adds)] }),
          }),
        ],
        elseBody: n('BlockStatement', { statements: [] }),
      }),
    ],
    { level: 'GENERATED' },
  );
  expect(build(story, custom, adds, active)).toEqual({
    script: ['main', 'say Ready', 'say Hello'],
    others: [],
    events: [['clickOnScreen', 'say Ouch']],
    gaps: [],
  });
});
