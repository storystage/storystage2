import {
  SCHEMA_VERSION,
  nodeId,
  type Expression,
  type FieldDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { askedOfWholes } from './parts.ts';

// Spec 19, section 5.3b: a question the Story API answers only for the whole of a thing.

let counter = 0;
const id = (): NodeId => nodeId(`n${(counter++).toString(36).padStart(5, '0')}`);
const thing = (name: string, cls: string): FieldDecl => ({
  id: id(),
  kind: 'field',
  name,
  type: { kind: 'story', name: cls },
  initial: null,
});
const shark = thing('bigShark', 'Swimmer');
const ball = thing('ball', 'Prop');
const on = (f: FieldDecl): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: { id: id(), kind: 'this' },
  field: f.id,
});
const ask = (
  target: Expression,
  name: string,
  args: Record<string, Expression> = {},
  details: Record<string, Expression> = {},
): Expression => ({
  id: id(),
  kind: 'functionCall',
  target,
  callee: { kind: 'story', name },
  args,
  details,
});
const back = () =>
  ask(on(shark), 'getJoint', {
    joint: { id: id(), kind: 'enum', type: 'JointId', value: 'spineBase' },
  });
const film = (body: Statement[]): Program => ({
  schemaVersion: SCHEMA_VERSION,
  types: [
    {
      id: id(),
      kind: 'type',
      name: 'Scene',
      extends: { kind: 'story', name: 'Scene' },
      fields: [shark, ball],
      methods: [{ id: id(), kind: 'method', name: 'play', returns: null, params: [], body }],
      listeners: [],
    },
  ],
});
const when = (condition: Expression): Statement => ({
  id: id(),
  kind: 'if',
  condition,
  then: [],
  else: [],
});
const only = (s: Statement) => {
  const made = askedOfWholes(film([s]));
  expect(checkProgram(made.program)).toEqual([]);
  return { gaps: made.gaps, statement: made.program.types[0]!.methods[0]!.body[0]! };
};
const WHOLE = { kind: 'fieldRef', field: shark.id };

describe('a question about a part', () => {
  it('is asked of the whole thing where a part would stop the film, and said', () => {
    expect(only(when(ask(on(ball), 'isCollidingWith', { other: back() })))).toMatchObject({
      statement: { condition: { args: { other: WHOLE } } },
      gaps: [
        {
          kind: 'value',
          what: 'is colliding with',
          where: 'Scene.play',
          why: 'It was about big shark’s spine base. StoryStage can’t do this with a part of something, so it’s about the whole of it.',
        },
      ],
    });
  });

  it('counts the part it’s asked of, and the part it’s seen by', () => {
    const above = only(when(ask(back(), 'isAbove', { other: on(ball) }, { asSeenBy: back() })));
    expect(above.statement).toMatchObject({
      condition: { target: WHOLE, details: { asSeenBy: WHOLE } },
    });
    expect(above.gaps).toHaveLength(2);
    const turn = only({
      id: id(),
      kind: 'call',
      target: on(ball),
      callee: { kind: 'story', name: 'turn' },
      args: {
        direction: { id: id(), kind: 'enum', type: 'TurnDirection', value: 'left' },
        amount: { id: id(), kind: 'number', value: 1 },
      },
      details: { asSeenBy: back() },
    });
    expect(turn.statement).toMatchObject({ details: { asSeenBy: WHOLE } });
    expect(turn.gaps).toMatchObject([{ what: 'turn' }]);
  });

  it('stays about the part where the film can answer, and changes nothing else', () => {
    const near: Expression = {
      id: id(),
      kind: 'compare',
      op: 'less',
      left: ask(on(ball), 'getDistanceTo', { other: back() }),
      right: { id: id(), kind: 'number', value: 1 },
    };
    const p = film([when(near), when(ask(back(), 'isFacing', { other: on(ball) }))]);
    const made = askedOfWholes(p);
    expect(made.program).toBe(p);
    expect(made.gaps).toEqual([]);
  });
});
