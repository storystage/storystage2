/**
 * Tweedle, the language Alice writes a world's code in for the Alice Player (`src/*.twe` in an
 * `.a3w`; spec 19, section 10), read into a tree.
 *
 * Written here by hand from what Alice 3.9 writes, not from Alice's own grammar, whose licence
 * isn't ours to pass on. It reads what Alice's exporter writes and refuses anything else as
 * damaged, without quoting it. The file is untrusted: tokens are read once, left to right, and
 * nesting stops at `TWEEDLE_MAX_DEPTH`, long chains (`a.b.c`, `1 + 2 + 3`) included, since they
 * nest too. What the names mean is `tweedle-decode.ts`'s business.
 */

/** The same bound as Alice's XML and a production's JSON (spec 15, section 1). */
export const TWEEDLE_MAX_DEPTH = 256;

/** Why a `.twe` file was refused. `detail` is for logs and tests only. */
export class TweedleRefused extends Error {
  readonly code: 'tooDeep' | 'badCode';
  readonly detail: string;
  constructor(code: 'tooDeep' | 'badCode', detail: string) {
    super(detail);
    this.name = 'TweedleRefused';
    this.code = code;
    this.detail = detail;
  }
}

/** A type as it's written: `SThing[]` is `{ name: 'SThing', arrays: 1 }`. */
export interface TweedleType {
  readonly name: string;
  readonly arrays: number;
}

export interface TweedleParameter {
  readonly type: TweedleType;
  readonly name: string;
}

/** A value in a call. Alice labels each: `move(direction: …, amount: …)`. */
export interface TweedleArgument {
  readonly label: string | null;
  readonly value: TweedleExpression;
}

export type TweedleExpression =
  | { readonly kind: 'number'; readonly value: number; readonly whole: boolean }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'null' | 'this' | 'super' }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'member'; readonly target: TweedleExpression; readonly name: string }
  | {
      readonly kind: 'call';
      readonly target: TweedleExpression;
      readonly name: string;
      readonly args: readonly TweedleArgument[];
    }
  | { readonly kind: 'new'; readonly type: string; readonly args: readonly TweedleArgument[] }
  | {
      readonly kind: 'list';
      /** The type of each item. */
      readonly of: TweedleType;
      readonly items: readonly TweedleExpression[];
    }
  | {
      readonly kind: 'item';
      readonly list: TweedleExpression;
      readonly index: TweedleExpression;
    }
  | { readonly kind: 'not'; readonly value: TweedleExpression }
  | { readonly kind: 'negative'; readonly value: TweedleExpression }
  | {
      readonly kind: 'infix';
      readonly op: string;
      readonly left: TweedleExpression;
      readonly right: TweedleExpression;
    }
  | {
      readonly kind: 'lambda';
      readonly params: readonly TweedleParameter[];
      readonly body: readonly TweedleStatement[];
    };

type StatementShape =
  | { readonly kind: 'expression'; readonly value: TweedleExpression }
  | {
      readonly kind: 'local';
      readonly type: TweedleType;
      readonly name: string;
      readonly value: TweedleExpression;
    }
  | {
      readonly kind: 'assign';
      readonly target: TweedleExpression;
      readonly value: TweedleExpression;
    }
  | {
      readonly kind: 'if';
      readonly branches: readonly {
        readonly test: TweedleExpression;
        readonly body: readonly TweedleStatement[];
      }[];
      readonly otherwise: readonly TweedleStatement[];
    }
  | {
      readonly kind: 'count';
      readonly name: string;
      readonly times: TweedleExpression;
      readonly body: readonly TweedleStatement[];
    }
  | {
      readonly kind: 'while';
      readonly test: TweedleExpression;
      readonly body: readonly TweedleStatement[];
    }
  | {
      readonly kind: 'forEach' | 'eachTogether';
      readonly type: TweedleType;
      readonly name: string;
      readonly items: TweedleExpression;
      readonly body: readonly TweedleStatement[];
    }
  | {
      readonly kind: 'doInOrder' | 'doTogether';
      readonly body: readonly TweedleStatement[];
    }
  | { readonly kind: 'return'; readonly value: TweedleExpression | null }
  | { readonly kind: 'comment'; readonly text: string }
  /** `super(resource: …)` or `this(…)`: a constructor's first line. */
  | {
      readonly kind: 'construct';
      readonly of: 'super' | 'this';
      readonly args: readonly TweedleArgument[];
    };

/** A statement. Alice writes one that's turned off between `*<` and `>*`. */
export type TweedleStatement = StatementShape & { readonly enabled: boolean };

export interface TweedleField {
  readonly type: TweedleType;
  readonly name: string;
  readonly value: TweedleExpression | null;
}

export interface TweedleMethod {
  readonly name: string;
  readonly isStatic: boolean;
  /** Null for `void`. */
  readonly returns: TweedleType | null;
  readonly params: readonly TweedleParameter[];
  readonly body: readonly TweedleStatement[];
}

export interface TweedleConstructor {
  readonly params: readonly TweedleParameter[];
  readonly body: readonly TweedleStatement[];
}

export interface TweedleClass {
  readonly name: string;
  readonly superName: string;
  readonly fields: readonly TweedleField[];
  readonly methods: readonly TweedleMethod[];
  readonly constructors: readonly TweedleConstructor[];
}

// ---- Tokens ----

type Token =
  | { readonly kind: 'word' | 'sign' | 'text' | 'comment'; readonly text: string }
  | { readonly kind: 'number'; readonly text: string; readonly value: number }
  | { readonly kind: 'end'; readonly text: '' };

const END: Token = { kind: 'end', text: '' };

const damaged = (detail: string): never => {
  throw new TweedleRefused('badCode', detail);
};

const WORD = /[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{Nd}\p{Mn}\p{Mc}\p{Pc}$]*/uy;
const NUMBER = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?f?/y;
const SPACE = /\s+/y;

/** Two-character signs, longest first. `<-` is only one with a space after it: see `sign`. */
const PAIRS = new Set(['->', '..', '<=', '>=', '==', '!=', '&&', '||', '*<', '>*']);

class Tokens {
  private at = 0;
  private readonly ahead: Token[] = [];
  private readonly source: string;

  constructor(source: string) {
    this.source = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  }

  /** The token `n` on from the next one, without taking it. */
  peek(n = 0): Token {
    while (this.ahead.length <= n) this.ahead.push(this.read());
    return this.ahead[n]!;
  }

  next(): Token {
    const token = this.peek();
    this.ahead.shift();
    return token;
  }

  private match(pattern: RegExp): string | null {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.source)?.[0] ?? null;
    if (found !== null) this.at += found.length;
    return found;
  }

  private read(): Token {
    const { source } = this;
    this.match(SPACE);
    if (this.at >= source.length) return END;
    const c = source[this.at]!;
    if (c === '"') return this.text();
    if (c === '/' && source[this.at + 1] === '/') {
      const end = source.indexOf('\n', this.at);
      const stop = end < 0 ? source.length : end;
      const line = source.slice(this.at + 2, stop);
      this.at = stop;
      // Alice writes `// ` and then the line.
      return { kind: 'comment', text: line.replace(/^ /, '').replace(/\r$/, '') };
    }
    if (c >= '0' && c <= '9') {
      const text = this.match(NUMBER)!;
      const value = Number(text.replace(/f$/, ''));
      return Number.isFinite(value)
        ? { kind: 'number', text, value }
        : damaged('a number too big to hold');
    }
    const word = this.match(WORD);
    if (word !== null) return { kind: 'word', text: word };
    return this.sign();
  }

  private sign(): Token {
    const { source } = this;
    const pair = source.slice(this.at, this.at + 2);
    // Alice writes "set to" as ` <- `, and `x < -1` with no spaces, as `x<-1.0`.
    if (PAIRS.has(pair) || (pair === '<-' && /\s/.test(source[this.at + 2] ?? ''))) {
      this.at += 2;
      return { kind: 'sign', text: pair };
    }
    this.at += 1;
    return { kind: 'sign', text: pair[0]! };
  }

  /** Text in quotes, with Java's escapes. */
  private text(): Token {
    const { source } = this;
    const parts: string[] = [];
    let from = this.at + 1;
    let i = from;
    for (;;) {
      const c = source[i];
      if (c === undefined || c === '\n') return damaged('text that never ends');
      if (c === '"') break;
      if (c !== '\\') {
        i++;
        continue;
      }
      parts.push(source.slice(from, i));
      const escaped = source[i + 1] ?? damaged('text that never ends');
      i += 2;
      if (escaped === 'u') {
        const hex = source.slice(i, i + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return damaged('a bad escape');
        parts.push(String.fromCharCode(parseInt(hex, 16)));
        i += 4;
      } else {
        parts.push(ESCAPES[escaped] ?? escaped);
      }
      from = i;
    }
    parts.push(source.slice(from, i));
    this.at = i + 1;
    return { kind: 'text', text: parts.join('') };
  }
}

const ESCAPES: Readonly<Record<string, string>> = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
};

// ---- The reader ----

/** How tightly each sign between two values binds, as Alice brackets them. */
const LEVELS: ReadonlyMap<string, number> = new Map([
  ['||', 1],
  ['&&', 2],
  ['==', 3],
  ['!=', 3],
  ['<', 4],
  ['<=', 4],
  ['>', 4],
  ['>=', 4],
  ['..', 5],
  ['+', 5],
  ['-', 5],
  ['*', 6],
  ['/', 6],
  ['%', 6],
]);

class Reader {
  private readonly tokens: Tokens;
  private readonly maxDepth: number;
  /** How far in the reader is. */
  private depth = 0;
  /** How far in the value being read goes, its own links and brackets included. */
  private deepest = 0;

  constructor(source: string, maxDepth: number) {
    this.tokens = new Tokens(source);
    this.maxDepth = maxDepth;
  }

  // ---- Small steps ----

  private is(text: string, n = 0): boolean {
    const token = this.tokens.peek(n);
    return token.text === text && (token.kind === 'sign' || token.kind === 'word');
  }

  private take(text: string): boolean {
    if (!this.is(text)) return false;
    this.tokens.next();
    return true;
  }

  private need(text: string): void {
    if (!this.take(text)) damaged(`expected ${text}`);
  }

  private word(): string {
    const token = this.tokens.next();
    return token.kind === 'word' ? token.text : damaged('expected a name');
  }

  /** `[]` after a type's name, from `n` tokens on: how many, or null if it isn't a type. */
  private arraysAt(n: number): number {
    let arrays = 0;
    while (this.is('[', n + arrays * 2) && this.is(']', n + arrays * 2 + 1)) {
      arrays++;
      if (arrays > 8) damaged('a list of lists of lists');
    }
    return arrays;
  }

  private type(): TweedleType {
    const name = this.word();
    const arrays = this.arraysAt(0);
    for (let i = 0; i < arrays * 2; i++) this.tokens.next();
    return { name, arrays };
  }

  /** Whether a type and then a name come next: `SThing[] u_things`. */
  private isDeclaration(n = 0): boolean {
    if (this.tokens.peek(n).kind !== 'word' || this.is('new', n)) return false;
    return this.tokens.peek(n + 1 + this.arraysAt(n + 1) * 2).kind === 'word';
  }

  /** One level further in, or refused. */
  private inside<T>(read: () => T): T {
    this.depth++;
    this.reach(this.depth);
    const value = read();
    this.depth--;
    return value;
  }

  private reach(depth: number): void {
    this.deepest = Math.max(this.deepest, depth);
    if (this.deepest > this.maxDepth)
      throw new TweedleRefused('tooDeep', 'nested too deeply to read');
  }

  /** A link in a chain (`.b`, `+ 2`) wraps the whole value before it, so that's a level more. */
  private link(): void {
    this.reach(this.deepest + 1);
  }

  // ---- Classes ----

  /** Notes and `@PrimeTime`, which say nothing about what the class does. */
  private skipNotes(): void {
    for (;;) {
      if (this.tokens.peek().kind === 'comment') this.tokens.next();
      else if (this.take('@')) this.word();
      else return;
    }
  }

  header(): { name: string; superName: string } {
    this.skipNotes();
    this.need('class');
    const name = this.word();
    this.need('extends');
    const superName = this.word();
    if (this.take('models')) this.word();
    return { name, superName };
  }

  class(): TweedleClass {
    const { name, superName } = this.header();
    const fields: TweedleField[] = [];
    const methods: TweedleMethod[] = [];
    const constructors: TweedleConstructor[] = [];
    this.need('{');
    for (;;) {
      this.skipNotes();
      if (this.take('}')) break;
      const isStatic = this.take('static');
      if (this.is(name) && this.is('(', 1)) {
        this.tokens.next();
        constructors.push({ params: this.parameters(), body: this.block() });
        continue;
      }
      const type = this.type();
      const member = this.word();
      if (this.is('(')) {
        const returns = type.name === 'void' && type.arrays === 0 ? null : type;
        methods.push({
          name: member,
          isStatic,
          returns,
          params: this.parameters(),
          body: this.block(),
        });
        continue;
      }
      const value = this.take('<-') ? this.expression() : null;
      this.need(';');
      fields.push({ type, name: member, value });
    }
    this.skipNotes();
    if (this.tokens.peek().kind !== 'end') damaged('something after the class');
    return { name, superName, fields, methods, constructors };
  }

  private parameters(): TweedleParameter[] {
    const params: TweedleParameter[] = [];
    this.need('(');
    if (this.take(')')) return params;
    do {
      const type = this.type();
      params.push({ type, name: this.word() });
    } while (this.take(','));
    this.need(')');
    return params;
  }

  // ---- Statements ----

  private block(): TweedleStatement[] {
    return this.inside(() => {
      const statements: TweedleStatement[] = [];
      this.need('{');
      while (!this.take('}')) statements.push(this.statement());
      return statements;
    });
  }

  private statement(): TweedleStatement {
    if (this.take('*<')) {
      const statement = this.inside(() => this.statement());
      // A note runs to the end of its line, so Alice's `>*` may not be there.
      if (!this.take('>*') && statement.kind !== 'comment') damaged('a block never turned back on');
      return { ...statement, enabled: false };
    }
    return { ...this.enabledStatement(), enabled: true };
  }

  private enabledStatement(): StatementShape {
    const first = this.tokens.peek();
    if (first.kind === 'comment') {
      this.tokens.next();
      return { kind: 'comment', text: first.text };
    }
    if (first.kind === 'word')
      switch (first.text) {
        case 'if':
          return this.if();
        case 'doInOrder':
        case 'doTogether':
          if (!this.is('{', 1)) break;
          this.tokens.next();
          return { kind: first.text, body: this.block() };
        case 'countUpTo': {
          this.tokens.next();
          this.need('(');
          const name = this.word();
          this.need('<');
          const times = this.expression();
          this.need(')');
          return { kind: 'count', name, times, body: this.block() };
        }
        case 'while': {
          this.tokens.next();
          this.need('(');
          const test = this.expression();
          this.need(')');
          return { kind: 'while', test, body: this.block() };
        }
        case 'forEach':
        case 'eachTogether': {
          this.tokens.next();
          this.need('(');
          const type = this.type();
          const name = this.word();
          this.need('in');
          const items = this.expression();
          this.need(')');
          return { kind: first.text, type, name, items, body: this.block() };
        }
        case 'return': {
          this.tokens.next();
          const value = this.is(';') ? null : this.expression();
          this.need(';');
          return { kind: 'return', value };
        }
        case 'super':
        case 'this':
          if (!this.is('(', 1)) break;
          return this.construct(first.text);
      }
    if (this.isDeclaration()) {
      const type = this.type();
      const name = this.word();
      this.need('<-');
      const value = this.expression();
      this.need(';');
      return { kind: 'local', type, name, value };
    }
    const value = this.expression();
    if (this.take('<-')) {
      const to = this.expression();
      this.need(';');
      return { kind: 'assign', target: value, value: to };
    }
    this.need(';');
    return { kind: 'expression', value };
  }

  private construct(of: 'super' | 'this'): StatementShape {
    this.tokens.next();
    const args = this.args();
    this.need(';');
    return { kind: 'construct', of, args };
  }

  private if(): StatementShape {
    const branches: { test: TweedleExpression; body: TweedleStatement[] }[] = [];
    let otherwise: TweedleStatement[] = [];
    const { depth } = this;
    do {
      this.need('if');
      this.need('(');
      const test = this.expression();
      this.need(')');
      branches.push({ test, body: this.block() });
      // Each `else if` is an `if` inside the last one's `else`, in the program it becomes.
      this.depth++;
    } while (this.is('else') && this.is('if', 1) && this.take('else'));
    if (this.take('else')) otherwise = this.block();
    this.depth = depth;
    return { kind: 'if', branches, otherwise };
  }

  // ---- Values ----

  private expression(level = 1): TweedleExpression {
    const before = this.deepest;
    this.deepest = this.depth;
    const value = this.inside(() => {
      let left = this.operand();
      for (;;) {
        const token = this.tokens.peek();
        const binds = token.kind === 'sign' ? LEVELS.get(token.text) : undefined;
        if (binds === undefined || binds < level) return left;
        this.link();
        this.tokens.next();
        left = { kind: 'infix', op: token.text, left, right: this.expression(binds + 1) };
      }
    });
    this.deepest = Math.max(before, this.deepest);
    return value;
  }

  private operand(): TweedleExpression {
    if (this.take('!')) return { kind: 'not', value: this.inside(() => this.operand()) };
    if (this.take('-')) {
      const value = this.inside(() => this.operand());
      return value.kind === 'number'
        ? { ...value, value: value.value === 0 ? 0 : -value.value }
        : { kind: 'negative', value };
    }
    let value = this.primary();
    for (;;) {
      if (this.take('.')) {
        this.link();
        const name = this.word();
        value = this.is('(')
          ? { kind: 'call', target: value, name, args: this.args() }
          : { kind: 'member', target: value, name };
      } else if (this.take('[')) {
        this.link();
        const index = this.expression();
        this.need(']');
        value = { kind: 'item', list: value, index };
      } else return value;
    }
  }

  private args(): TweedleArgument[] {
    const args: TweedleArgument[] = [];
    this.need('(');
    if (this.take(')')) return args;
    do {
      let label: string | null = null;
      if (this.tokens.peek().kind === 'word' && this.is(':', 1)) {
        label = this.word();
        this.need(':');
      }
      args.push({ label, value: this.expression() });
    } while (this.take(','));
    this.need(')');
    return args;
  }

  private primary(): TweedleExpression {
    // `(SceneActivationEvent event) -> { … }`, or `() -> { … }`; else brackets round a value.
    if (this.is('(')) {
      if (this.is(')', 1) || this.isDeclaration(1)) {
        const params = this.parameters();
        this.need('->');
        return { kind: 'lambda', params, body: this.block() };
      }
      this.tokens.next();
      const value = this.expression();
      this.need(')');
      return value;
    }
    const token = this.tokens.next();
    switch (token.kind) {
      case 'number':
        return { kind: 'number', value: token.value, whole: /^\d+$/.test(token.text) };
      case 'text':
        return { kind: 'text', value: token.text };
      case 'word':
        switch (token.text) {
          case 'true':
          case 'false':
            return { kind: 'boolean', value: token.text === 'true' };
          case 'null':
          case 'this':
          case 'super':
            return { kind: token.text };
          case 'new':
            return this.creation();
          default:
            return { kind: 'name', name: token.text };
        }
      default:
        return damaged('expected a value');
    }
  }

  private creation(): TweedleExpression {
    const { name, arrays } = this.type();
    if (arrays === 0) return { kind: 'new', type: name, args: this.args() };
    const items: TweedleExpression[] = [];
    this.need('{');
    if (!this.take('}')) {
      do items.push(this.expression());
      while (this.take(','));
      this.need('}');
    }
    return { kind: 'list', of: { name, arrays: arrays - 1 }, items };
  }
}

/** Reads one class, or throws `TweedleRefused`. */
export const parseTweedle = (source: string, maxDepth = TWEEDLE_MAX_DEPTH): TweedleClass =>
  new Reader(source, maxDepth).class();

/** Only a class's name and what it extends: all the import needs of a model's resource class. */
export const tweedleHeader = (source: string): { name: string; superName: string } =>
  new Reader(source, TWEEDLE_MAX_DEPTH).header();
