import {
  EditSession,
  validateProgram,
  type ListenerDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { demoProduction } from '@storystage/production';
import { DETAILS, EVENTS } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { fitProgram } from './fit.ts';
import type { ImportGap } from './gaps.ts';

// Spec 19, 5.4: what the import's own rules miss still never loses the world, or stops Blocks.

const id = (name: string) => name as NodeId;
const type = demoProduction().program.types.find((t) => t.name === 'Scene1')!;
const penguin = () => ({
  id: id('target01'),
  kind: 'fieldRef' as const,
  target: { id: id('self0001'), kind: 'this' as const },
  field: type.fields.find((f) => f.name === 'penguin')!.id,
});
const say = (name: string, words?: string): Statement => ({
  id: id(name),
  kind: 'call',
  target: { ...penguin(), id: id(`${name}t`), target: { id: id(`${name}s`), kind: 'this' } },
  callee: { kind: 'story', name: 'say' },
  args: words ? { text: { id: id(`${name}w`), kind: 'text', value: words } } : {},
  details: {},
});
const whole = (name: string, value: number) =>
  ({ id: id(name), kind: 'wholeNumber', value }) as const;
const use = (name: string, variable: string) =>
  ({ id: id(name), kind: 'variableRef', variable: id(variable) }) as const;

/** A program that `fitProgram` has put right, and whether a note can be added to it. */
function fitted(program: Program) {
  const gaps: ImportGap[] = [];
  let n = 0;
  const made = fitProgram(
    program,
    () => id(`made${(n += 1)}xyz`),
    (g) => gaps.push(g),
  );
  const session = new EditSession(made, { check: (p) => checkProgram(p) });
  const place = { parent: type.methods[0]!.id, slot: 'body', index: 0 } as const;
  const node = { id: id('newnote1'), kind: 'comment', text: 'Hello' } as const;
  const edit = session.apply([{ kind: 'insert', label: 'note', node, ...place }], 'note', 'x');
  return { made, gaps, edit };
}

function fit(body: Statement[]) {
  const [first, ...others] = type.methods;
  const program: Program = {
    ...demoProduction().program,
    types: demoProduction().program.types.map((t) =>
      t.id === type.id ? { ...type, methods: [{ ...first!, body }, ...others] } : t,
    ),
  };
  const gaps: ImportGap[] = [];
  let n = 0;
  const fitted = fitProgram(
    program,
    () => id(`note${(n += 1)}xyz`),
    (g) => gaps.push(g),
  );
  const made = fitted.types.find((t) => t.id === type.id)!.methods[0]!.body;
  return { program, fitted, body: made, gaps };
}

describe('the last check on an imported program', () => {
  it('leaves a program that fits as it was', () => {
    const { program, fitted, gaps } = fit([say('sayhello', 'Hello')]);
    expect(fitted).toBe(program);
    expect(gaps).toEqual([]);
  });

  it('puts a note where a block can’t hold what’s in it, and keeps what’s round it', () => {
    const { body, gaps, fitted } = fit([
      {
        id: id('together'),
        kind: 'doTogether',
        body: [
          {
            id: id('count001'),
            kind: 'count',
            times: { id: id('three001'), kind: 'number', value: 3 },
            body: [say('sayhop01', 'Hop')],
            enabled: false,
          },
          say('sayhello', 'Hello'),
        ],
      },
    ]);
    expect(body).toMatchObject([
      {
        kind: 'doTogether',
        body: [
          {
            kind: 'comment',
            text: 'In Alice: a count loop. StoryStage’s block can’t hold what’s in it. The block inside it comes next, switched off.',
            enabled: false,
          },
          { kind: 'doInOrder', enabled: false, body: [{ kind: 'call', id: 'sayhop01' }] },
          { kind: 'call' },
        ],
      },
    ]);
    expect(gaps).toEqual([
      {
        kind: 'block',
        what: 'a count loop',
        where: 'Scene1.myFirstMethod',
        why: 'StoryStage’s block can’t hold what’s in it, so a note takes its place. The block inside it comes after the note, switched off.',
      },
    ]);
    expect(checkProgram(fitted)).toEqual([]);
  });

  it('follows a variable that goes to everything that used it', () => {
    const { body, gaps, fitted } = fit([
      {
        id: id('score001'),
        kind: 'local',
        name: 'bestScore',
        type: { kind: 'story', name: 'WholeNumber' },
        value: { id: id('words001'), kind: 'text', value: 'ten' },
      },
      {
        id: id('assign01'),
        kind: 'assign',
        target: use('use00001', 'score001'),
        value: whole('two00001', 2),
      },
      { ...say('sayscore'), args: { text: use('use00002', 'score001') } } as Statement,
      say('sayhello', 'Hello'),
    ]);
    expect(body.map((s) => s.kind)).toEqual(['comment', 'comment', 'comment', 'call']);
    expect(gaps.map((g) => g.what).sort()).toEqual([
      'giving a variable a value',
      'penguin say',
      'the variable best score',
    ]);
    expect(validateProgram(fitted)).toEqual([]);
  });

  // One value left out had every edit refused: "This block needs text. Fill that in."
  it('gives a block an empty value where one was left out, so the film can be edited', () => {
    const inner = say('sayinner');
    const { program, fitted, body, gaps } = fit([
      say('sayhello'),
      { id: id('together'), kind: 'doTogether', body: [inner] },
    ]);
    expect(checkProgram(program)).toHaveLength(2);
    expect(checkProgram(fitted)).toEqual([]);
    expect(body).toMatchObject([
      { kind: 'call', args: { text: { kind: 'none' } } },
      { kind: 'doTogether', body: [{ kind: 'call', args: { text: { kind: 'none' } } }] },
    ]);
    expect(gaps).toEqual([]);
    const session = new EditSession(fitted, { check: (p) => checkProgram(p) });
    const note = { id: id('newnote1'), kind: 'comment', text: 'Hello' } as const;
    const place = { parent: type.methods[0]!.id, slot: 'body', index: 0 } as const;
    expect(
      session.apply([{ kind: 'insert', label: 'note', node: note, ...place }], 'note', 'x'),
    ).toEqual({ ok: true });
  });
});

// S1's test on #1387: a value of the wrong type in an event locked the whole film.
describe('values that aren’t in a statement', () => {
  const words = (name: string) => ({ id: id(name), kind: 'text', value: 'no' }) as const;
  const number = (name: string) => ({ id: id(name), kind: 'number', value: 3 }) as const;
  /** A value that no event takes there: words, or a number where it takes words. */
  const misfit = (name: string, wanted: string) => (wanted === 'Text' ? number(name) : words(name));
  const withListener = (listener: Partial<ListenerDecl> & { event: string }): Program => ({
    ...demoProduction().program,
    types: demoProduction().program.types.map((t) =>
      t.id === type.id
        ? {
            ...type,
            listeners: [
              {
                id: id('listen01'),
                kind: 'listener',
                args: {},
                details: {},
                params: [],
                body: [],
                ...listener,
              },
            ],
          }
        : t,
    ),
  });

  it.each(EVENTS.map((e) => [e.name, e] as const))(
    'are emptied in %s, or left out, and the film can be edited',
    (name, event) => {
      const args = Object.fromEntries(
        event.args.map((a, i) => [a.name, misfit(`arg${i}xxxx`, a.type)]),
      );
      const details = Object.fromEntries(
        event.details.map((d, i) => [d, misfit(`det${i}xxxx`, DETAILS[d]!.type)]),
      );
      const program = withListener({ event: name, args, details });
      const wrong = event.args.length + event.details.length;
      expect(checkProgram(program)).toHaveLength(wrong);
      const { made, gaps, edit } = fitted(program);
      expect(checkProgram(made)).toEqual([]);
      expect(validateProgram(made)).toEqual([]);
      expect(edit).toEqual({ ok: true });
      expect(gaps).toHaveLength(wrong);
      const [listener] = made.types.find((t) => t.id === type.id)!.listeners;
      expect(Object.values(listener!.args).map((a) => a.kind)).toEqual(
        event.args.map(() => 'none'),
      );
      expect(listener!.details).toEqual({});
    },
  );

  it('say which event it was, and leave out a list of keys with none or the wrong ones in it', () => {
    const key = (value: string) =>
      ({ id: id(`key${value}xxx`), kind: 'enum', type: 'Key', value }) as const;
    for (const items of [[], [key('a')]]) {
      const keys = {
        id: id('keys0001'),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Key' },
        items,
      } as const;
      const program = withListener({ event: 'arrowKeyPress', details: { keys } });
      expect(checkProgram(program)).toHaveLength(1);
      const { made, gaps, edit } = fitted(program);
      expect(checkProgram(made)).toEqual([]);
      expect(edit).toEqual({ ok: true });
      expect(gaps).toEqual([
        {
          kind: 'value',
          what: 'arrow key press, keys',
          where: 'Scene1.initializeEventListeners',
          why: 'StoryStage’s event can’t hold what was here, so it’s left out.',
        },
      ]);
    }
  });

  it('are emptied in a class’s variable, and left out as an input’s default', () => {
    const base = demoProduction().program;
    const NUMBER = { kind: 'story', name: 'Number' } as const;
    const program: Program = {
      ...base,
      types: base.types.map((t) =>
        t.id === type.id
          ? {
              ...type,
              fields: [
                ...type.fields,
                {
                  id: id('score001'),
                  kind: 'field',
                  name: 'score',
                  type: NUMBER,
                  initial: words('start001'),
                },
              ],
              methods: [
                ...type.methods,
                {
                  ...type.methods[0]!,
                  id: id('extra001'),
                  name: 'extra',
                  params: [
                    {
                      id: id('param001'),
                      kind: 'parameter',
                      name: 'far',
                      type: NUMBER,
                      default: words('start002'),
                    },
                  ],
                  body: [],
                },
              ],
            }
          : t,
      ),
    };
    expect(checkProgram(program)).toHaveLength(2);
    const { made, gaps, edit } = fitted(program);
    expect(checkProgram(made)).toEqual([]);
    expect(edit).toEqual({ ok: true });
    const now = made.types.find((t) => t.id === type.id)!;
    expect(now.fields.at(-1)!.initial).toMatchObject({ kind: 'none' });
    expect(now.methods.at(-1)!.params[0]!.default).toBeNull();
    expect(gaps).toMatchObject([{ kind: 'value', what: 'the variable score', where: 'Scene1' }]);
  });

  it('renames a procedure that has an object’s name, which Alice allows, and says so', () => {
    const theEnd = { ...type.methods[0]!, id: id('theend01'), name: 'penguin', body: [] };
    const returns = { kind: 'story', name: 'Number' } as const;
    const answer = { ...theEnd, id: id('answer01'), returns };
    const call: Statement = {
      id: id('callend1'),
      kind: 'call',
      target: { id: id('callself'), kind: 'this' },
      callee: { kind: 'user', method: theEnd.id },
      args: {},
      details: {},
    };
    const { program } = demoProduction();
    const [first, ...others] = type.methods;
    const methods = [{ ...first!, body: [call] }, ...others, theEnd, answer];
    const { made, gaps, edit } = fitted({
      ...program,
      types: program.types.map((t) => (t.id === type.id ? { ...t, methods } : t)),
    });
    expect(validateProgram(made)).toEqual([]);
    expect(edit).toEqual({ ok: true });
    const now = made.types.find((t) => t.id === type.id)!;
    expect(now.fields).toEqual(type.fields);
    expect(now.methods.slice(-2).map((m) => [m.id, m.name])).toEqual([
      ['theend01', 'penguin2'],
      ['answer01', 'penguin3'],
    ]);
    // What calls it goes by its id, so it still does.
    expect(now.methods[0]!.body).toEqual([call]);
    expect(gaps).toEqual([
      {
        kind: 'block',
        what: 'the procedure penguin',
        where: 'Scene1',
        why: 'Something else here has the same name, so this one is called penguin2.',
      },
      {
        kind: 'block',
        what: 'the function penguin',
        where: 'Scene1',
        why: 'Something else here has the same name, so this one is called penguin3.',
      },
    ]);
  });
});
