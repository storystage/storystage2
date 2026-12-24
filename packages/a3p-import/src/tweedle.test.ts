import { describe, expect, it } from 'vitest';
import {
  parseTweedle,
  TWEEDLE_MAX_DEPTH,
  tweedleHeader,
  TweedleRefused,
  type TweedleStatement,
} from './tweedle.ts';

/** The statements of one method, as they parse. */
const body = (code: string): readonly TweedleStatement[] =>
  parseTweedle(`class A extends B models A {
  void go() {
${code}
  }
}`).methods[0]!.body;
const value = (code: string) => {
  const s = body(`    this.f(a: ${code});`)[0]!;
  if (s.kind !== 'expression' || s.value.kind !== 'call') throw new Error('not a call');
  return s.value.args[0]!.value;
};
const codeOf = (source: string): string => {
  try {
    parseTweedle(source);
    return 'read';
  } catch (e) {
    if (e instanceof TweedleRefused) return e.code;
    throw e;
  }
};

describe('parseTweedle', () => {
  it('reads a class, what it extends, its fields and its methods', () => {
    const cls = parseTweedle(`class Alice extends Biped models Alice {
  Alice(AliceResource resource) {
    super(resource: resource);
  }
  WholeNumber u_score <- 0;

  Boolean isNear(SThing u_other, SThing[] u_all) {
    return true;
  }
}`);
    expect(cls).toMatchObject({ name: 'Alice', superName: 'Biped' });
    expect(cls.fields).toMatchObject([
      { name: 'u_score', type: { name: 'WholeNumber', arrays: 0 } },
    ]);
    expect(cls.methods).toMatchObject([
      {
        name: 'isNear',
        returns: { name: 'Boolean' },
        params: [
          { name: 'u_other', type: { name: 'SThing', arrays: 0 } },
          { name: 'u_all', type: { name: 'SThing', arrays: 1 } },
        ],
        body: [{ kind: 'return', value: { kind: 'boolean', value: true } }],
      },
    ]);
  });

  it('gives a class’s name from its first line, for a model’s class it doesn’t read', () => {
    expect(
      tweedleHeader('class BoulderResource extends PropResource {\n @Hidden anything at all'),
    ).toMatchObject({ name: 'BoulderResource', superName: 'PropResource' });
  });

  it('tells "gets" from "is less than minus", by Alice’s own spaces', () => {
    expect(body('    u_x <- 1.0;')[0]).toMatchObject({ kind: 'assign', value: { value: 1 } });
    expect(value('u_x<-1.0')).toMatchObject({
      kind: 'infix',
      op: '<',
      right: { kind: 'number', value: -1 },
    });
  });

  it('reads a minus before a negative number', () => {
    expect(value('u_x--1')).toMatchObject({ op: '-', right: { value: -1 } });
  });

  it('keeps the usual order of sums, comparisons and "and" before "or"', () => {
    expect(value('1+2*3')).toMatchObject({ op: '+', right: { op: '*' } });
    expect(value('(1+2)*3')).toMatchObject({ op: '*', left: { op: '+' } });
    expect(value('u_a||u_b&&!u_c')).toMatchObject({
      op: '||',
      right: { op: '&&', right: { kind: 'not' } },
    });
    expect(value('5-2-1')).toMatchObject({ op: '-', left: { op: '-' }, right: { value: 1 } });
  });

  it('reads text with Alice’s escapes, and joins', () => {
    expect(value(String.raw`"a \"b\" \\ \u2014 caf\u00E9\n"`)).toEqual({
      kind: 'text',
      value: 'a "b" \\ — café\n',
    });
    expect(value('"a" .. u_b')).toMatchObject({ kind: 'infix', op: '..' });
  });

  it('reads the turned-off statements between *< and >*', () => {
    expect(
      body(`*<    this.a(); >*
*<    doInOrder {
        this.b();
      } >*
    this.c();`).map((s) => [s.kind, s.enabled]),
    ).toEqual([
      ['expression', false],
      ['doInOrder', false],
      ['expression', true],
    ]);
  });

  it('reads every kind of loop, condition and block', () => {
    const kinds = body(`    // A note
    TextString u_a <- "x";
    countUpTo( indexA < 3 ) {
    }
    while (true) {
    }
    forEach(SThing u_i in new SThing[]{this.u_a, this.u_b}) {
    }
    eachTogether(SThing u_i in new SThing[]{}) {
    }
    doTogether {
    }
    if(true) {
    } else if(false) {
    } else {
    }`);
    expect(kinds.map((s) => s.kind)).toEqual([
      'comment',
      'local',
      'count',
      'while',
      'forEach',
      'eachTogether',
      'doTogether',
      'if',
    ]);
    expect(kinds[7]).toMatchObject({ branches: [{}, {}], otherwise: [] });
  });

  it('reads an event’s own block', () => {
    expect(
      value(`(KeyEvent event) -> {
      this.go();
    }`),
    ).toMatchObject({ kind: 'lambda', params: [{ name: 'event' }], body: [{ enabled: true }] });
  });

  it.each([
    ['nothing', ''],
    ['a cut-off class', 'class A extends B models A { void go() {'],
    ['text with no end', 'class A extends B models A { void go() { this.f(a: "x); } }'],
    ['something after the class', 'class A extends B models A { } more'],
    ['a stray symbol', 'class A extends B models A { void go() { # } }'],
    ['a bad escape', 'class A extends B models A { void go() { this.f(a: "\\uZZZZ"); } }'],
  ])('refuses %s as damaged', (_what, source) => {
    expect(codeOf(source)).toBe('badCode');
  });

  // What nests in the tree is counted, however it's written: chains and else-ifs have no brackets.
  const deep = 100_000;
  it.each([
    ['blocks', '    ' + 'doTogether {'.repeat(deep)],
    ['brackets', `    this.f(a: ${'('.repeat(deep)}`],
    ['nots', `    this.f(a: ${'!'.repeat(deep)}true);`],
    ['a chain of calls', `    this${'.f()'.repeat(deep)};`],
    ['a chain of sums', `    this.f(a: 1${'+1'.repeat(deep)});`],
    ['a chain of joins', `    this.f(a: "a"${' .. "a"'.repeat(deep)});`],
    ['else-ifs', `    if(true) { }${' else if(true) { }'.repeat(deep)}`],
    ['turned-off blocks', '*< doInOrder {'.repeat(deep)],
  ])('refuses %s nested too deep, without running out of room', (_what, code) => {
    expect(codeOf(`class A extends B models A { void go() {\n${code}\n} }`)).toBe('tooDeep');
  });

  it('reads code nested as deep as any world’s', () => {
    const depth = Math.floor(TWEEDLE_MAX_DEPTH / 4);
    const code = `${'doInOrder {'.repeat(depth)}${'}'.repeat(depth)}`;
    expect(codeOf(`class A extends B models A { void go() {\n${code}\n} }`)).toBe('read');
  });

  it('takes twice as long for a file twice as long, not four times', () => {
    const file = (n: number) =>
      `class A extends B models A { void go() {\n${'    this.u_a.move(direction: UP, amount: 1.0);\n'.repeat(n)}} }`;
    const time = (n: number) => {
      const source = file(n);
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        parseTweedle(source);
        best = Math.min(best, performance.now() - t);
      }
      return best;
    };
    time(2000);
    // Eight times the code. A quadratic reader would take 64 times as long.
    expect(time(40_000) / time(5_000)).toBeLessThan(30);
  });
});
