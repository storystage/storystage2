/**
 * What each block looks like, as plain data (`14-editors.md` section 3i.1): its words, its slots
 * and its fields, in order. `definitions.ts` builds Blockly blocks from these, and `mapping.ts`
 * fills their slots, so the two can't disagree about a slot's name.
 *
 * There is one block type for each Story API entry name (an entry with the same name on two
 * classes has the same parameters on both) and one for each node kind of spec 01 section 1.
 * Words come from the Story API's strings and this package's own, never from code.
 */
import {
  ARITHMETIC_OPS,
  COMPARE_OPS,
  LOGIC_OPS,
  RANDOM_NUMBERS,
  type Statement,
} from '@storystage/ast';
import {
  DETAILS,
  ENTRIES,
  ENUMS,
  STORY_WORDS,
  findEvent,
  type ApiEntry,
  type EnumName,
  type TypeName,
} from '@storystage/story-api';
import { arrowOf, listJoin } from '@storystage/story-api/editing';
import { inputCheck, outputCheck, targetCheck } from './checks.ts';
import blockWords from './strings/en-GB.json' with { type: 'json' };

/** One part of a block's row, left to right. */
export type Part =
  | { readonly kind: 'words'; readonly text: string }
  /** A name the program gives (a variable's, a method's), shown as words. */
  | { readonly kind: 'label'; readonly name: string }
  | { readonly kind: 'value'; readonly input: string; readonly check: string[] | null }
  | { readonly kind: 'statements'; readonly input: string }
  | { readonly kind: 'number'; readonly field: string; readonly whole: boolean }
  | { readonly kind: 'text'; readonly field: string }
  /** A block's sound, chosen from the film's sounds by label (`sounds.ts`). */
  | { readonly kind: 'sound'; readonly field: string }
  /** A joint, chosen from the joints of the object the block is on (`sounds.ts`). */
  | { readonly kind: 'joint'; readonly field: string }
  /**
   * A choice: each option's words, its value, and, where the words carry a drawn arrow
   * ("left ↺"), the plain words a screen reader says ("left").
   */
  | {
      readonly kind: 'choice';
      readonly field: string;
      readonly options: [string, string, string?][];
    };

export interface Shape {
  readonly type: string;
  /** A statement joins a list; a value plugs into a slot; a header holds a method's body. */
  readonly role: 'statement' | 'value' | 'header';
  /** For a value: what it fits (`checks.ts`). */
  readonly output?: string[] | null;
  readonly parts: readonly Part[];
}

const WORDS = blockWords as Readonly<Record<string, string>>;
const STORY = STORY_WORDS as Readonly<Record<string, string>>;

// ---- Block type names ------------------------------------------------------------------------

/** Blockly type names: letters, digits and `_`. */
export const storyStatementType = (name: string) => `ss_story_${name}`;
export const storyValueType = (name: string) => `ss_storyfn_${name}`;
export const enumType = (name: string) => `ss_enum_${name}`;
export const nodeType = (kind: string) => `ss_${kind}`;
export const USER_CALL = 'ss_usercall';
export const USER_FUNCTION = 'ss_userfn';
/** A detail only the script sets (a speak line's `line`): fixed words, carrying the line's id. */
export const FROM_SCRIPT = 'ss_fromscript';
/** A sound written as text (Story API section 8), shown by its label (7.17). */
export const SOUND = 'ss_sound';
/** A joint of the object a block is on (`JointId`): chosen from that object's own joints. */
export const JOINT = enumType('JointId');
export const METHOD = 'ss_method';
export const LISTENER = 'ss_listener';

/** Slot names on blocks: a call's target, a parameter, a detail. */
export const TARGET = 'TARGET';
export const argInput = (param: string) => `ARG_${param}`;
export const detailInput = (detail: string) => `DETAIL_${detail}`;
export const itemInput = (index: number) => `ITEM_${index}`;

// ---- Words to parts --------------------------------------------------------------------------

/**
 * A row from words with `{placeholders}`: each placeholder becomes the part `slot` gives for it,
 * and the words between stay words.
 */
export function partsFrom(template: string, slot: (name: string) => Part): Part[] {
  const parts: Part[] = [];
  for (const piece of template.split(/(\{[a-zA-Z]+\})/)) {
    if (piece === '') continue;
    const placeholder = /^\{([a-zA-Z]+)\}$/.exec(piece);
    if (placeholder) parts.push(slot(placeholder[1]!));
    else if (piece.trim() !== '') parts.push({ kind: 'words', text: piece.trim() });
  }
  return parts;
}

/** A control statement's words: the shared model's (`control.*`), or this package's. */
const controlWord = (key: string): string =>
  STORY[`control.${key.slice('block.'.length)}`] ?? word(key);

/** What goes between a listener's keys or objects, on its own: "or", from "{left} or {right}". */
export const joinWord = (event: string): string =>
  listJoin(event)
    .replace(/\{\w+\}/g, '')
    .trim();

const word = (key: string): string => {
  const text = WORDS[key];
  if (text === undefined) throw new Error(`No block words for "${key}"`);
  return text;
};

// ---- Story API blocks ------------------------------------------------------------------------

/** The first entry of each name: same-named entries share their parameters (see above). */
const BY_NAME = new Map<string, ApiEntry>();
for (const e of ENTRIES) if (!BY_NAME.has(e.name)) BY_NAME.set(e.name, e);

/** Every Story API entry name, in the metadata's order. */
export const ENTRY_NAMES: readonly string[] = [...BY_NAME.keys()];

export const entryNamed = (name: string): ApiEntry | undefined => BY_NAME.get(name);

/** The words for a detail and its slot: "how long {value}". */
function detailCheck(detail: string): string[] | null {
  const def = DETAILS[detail as keyof typeof DETAILS];
  return def ? inputCheck(def.type) : null;
}

function detailParts(detail: string): Part[] {
  return partsFrom(word('block.detail'), (name) =>
    name === 'detail'
      ? { kind: 'words', text: STORY[`detail.${detail}`] ?? detail }
      : { kind: 'value', input: detailInput(detail), check: detailCheck(detail) },
  );
}

/**
 * A Story API call: its target, its words with a slot for each parameter, then its details.
 * `imported`: it's on something only a film from Alice has it on, a joint that moves.
 */
export function storyShape(name: string, details: readonly string[] = [], imported = false): Shape {
  const entry = BY_NAME.get(name);
  if (!entry) throw new Error(`No Story API entry called ${name}`);
  const template = STORY[`entry.${entry.on}.${entry.name}`] ?? entry.name;
  const params = new Map(entry.params.map((p) => [p.name, p]));
  const parts: Part[] = [
    { kind: 'value', input: TARGET, check: targetCheck(name, imported) },
    ...partsFrom(template, (param) => {
      const def = params.get(param);
      return { kind: 'value', input: argInput(param), check: def ? inputCheck(def.type) : null };
    }),
    // A parameter the words don't mention still gets its slot, at the end.
    ...entry.params
      .filter((p) => !template.includes(`{${p.name}}`))
      .map((p): Part => ({ kind: 'value', input: argInput(p.name), check: inputCheck(p.type) })),
    ...details.flatMap(detailParts),
  ];
  return entry.kind === 'procedure'
    ? { type: storyStatementType(name), role: 'statement', parts }
    : { type: storyValueType(name), role: 'value', output: outputCheck(entry.returns), parts };
}

/** A call to the learner's own procedure or function: its name, then a slot per parameter. */
export function userCallShape(
  role: 'statement' | 'value',
  params: readonly { id: string; name: string }[],
  details: readonly string[] = [],
): Shape {
  return {
    type: role === 'statement' ? USER_CALL : USER_FUNCTION,
    role,
    output: role === 'value' ? null : undefined,
    parts: [
      { kind: 'value', input: TARGET, check: null },
      { kind: 'label', name: 'method' },
      ...params.flatMap((p): Part[] => [
        { kind: 'words', text: p.name },
        { kind: 'value', input: argInput(p.id), check: null },
      ]),
      ...details.flatMap(detailParts),
    ],
  };
}

// ---- Headers ---------------------------------------------------------------------------------

export const methodShape = (): Shape => ({
  type: METHOD,
  role: 'header',
  parts: [
    { kind: 'label', name: 'name' },
    { kind: 'statements', input: 'BODY' },
  ],
});

/**
 * A listener: the event's words, with a slot for each argument and detail, then its body, unless
 * the event holds no blocks (`alone`: spec 23, section 3).
 */
export function listenerShape(
  event: string,
  details: readonly string[] = [],
  phrase?: string,
  alone = false,
): Shape {
  // A scene's own `sceneStart` listener reads "also when the scene starts" (spec 14, 2).
  const template = STORY[`listener.${event}`] ?? STORY[`event.${event}`] ?? event;
  // A detail with a phrase of its own goes in it: "when {keys} is pressed" (24 Nov 2026).
  const named = details.filter((d) => phrase?.includes(`{${d}}`));
  // So does what the event needs: "every {seconds} seconds".
  const args = new Map(
    (findEvent(event)?.args ?? []).map((a): [string, Part] => [
      a.name,
      { kind: 'value', input: argInput(a.name), check: inputCheck(a.type) },
    ]),
  );
  const opening = partsFrom(phrase && named.length > 0 ? phrase : template, (name) => {
    const arg = args.get(name);
    if (!arg) return { kind: 'value', input: detailInput(name), check: detailCheck(name) };
    args.delete(name);
    return arg;
  });
  return {
    type: LISTENER,
    role: 'header',
    parts: [
      ...opening,
      // Any its words leave out.
      ...args.values(),
      ...details.filter((d) => !named.includes(d)).flatMap(detailParts),
      ...(alone ? [] : [{ kind: 'statements', input: 'BODY' } as const]),
    ],
  };
}

// ---- Statements ------------------------------------------------------------------------------

const BOOLEAN = inputCheck('Boolean');
const WHOLE = inputCheck('WholeNumber');

/** The block for a statement kind other than a call (calls take `storyShape` or `userCallShape`). */
export function statementShape(
  kind: Exclude<Statement['kind'], 'call'>,
  extra: { hasValue?: boolean; constant?: boolean } = {},
): Shape {
  const type = nodeType(kind);
  // The control statements read as Tiles' do: the shared model's words (spec 14, section 2.5).
  const row = (key: string, slots: Record<string, Part>): Part[] =>
    partsFrom(controlWord(key), (name) => slots[name] ?? { kind: 'label', name });
  const value = (input: string, check: string[] | null = null): Part => ({
    kind: 'value',
    input,
    check,
  });
  const body: Part = { kind: 'statements', input: 'BODY' };
  switch (kind) {
    case 'doInOrder':
    case 'doTogether':
      return { type, role: 'statement', parts: [...row(`block.${kind}`, {}), body] };
    case 'count':
      return {
        type,
        role: 'statement',
        parts: [...row('block.count', { times: value('TIMES', WHOLE) }), body],
      };
    case 'while':
      return {
        type,
        role: 'statement',
        parts: [...row('block.while', { condition: value('CONDITION', BOOLEAN) }), body],
      };
    case 'forEach':
    case 'eachTogether':
      return {
        type,
        role: 'statement',
        parts: [...row(`block.${kind}`, { items: value('ITEMS') }), body],
      };
    case 'if':
      return {
        type,
        role: 'statement',
        parts: [
          ...row('block.if', { condition: value('CONDITION', BOOLEAN) }),
          { kind: 'statements', input: 'THEN' },
          { kind: 'words', text: controlWord('block.else') },
          { kind: 'statements', input: 'ELSE' },
        ],
      };
    case 'local':
      return {
        type,
        role: 'statement',
        parts: row(extra.constant ? 'block.constant' : 'block.local', { value: value('VALUE') }),
      };
    case 'assign':
      return {
        type,
        role: 'statement',
        parts: row('block.assign', { target: value('TARGET'), value: value('VALUE') }),
      };
    case 'comment':
      return {
        type,
        role: 'statement',
        parts: row('block.comment', { text: { kind: 'text', field: 'TEXT' } }),
      };
    case 'return':
      return {
        type,
        role: 'statement',
        parts:
          extra.hasValue === false
            ? row('block.returnNothing', {})
            : row('block.return', { value: value('VALUE') }),
      };
  }
}

// ---- Expressions -----------------------------------------------------------------------------

const options = (ops: readonly string[]): [string, string][] =>
  ops.map((op) => [word(`block.op.${op}`), op]);

/** The block for an expression kind other than a function call or an enum value. */
export function expressionShape(
  kind: string,
  extra: { count?: number; of?: TypeName | null; join?: string; needed?: true } = {},
): Shape {
  const type = nodeType(kind);
  const value = (input: string, check: string[] | null = null): Part => ({
    kind: 'value',
    input,
    check,
  });
  const v = (output: TypeName | null, parts: Part[]): Shape => ({
    type,
    role: 'value',
    output: outputCheck(output),
    parts,
  });
  const row = (key: string, slots: Record<string, Part>) =>
    partsFrom(word(key), (name) => slots[name] ?? { kind: 'label', name });
  switch (kind) {
    case 'number':
      return v('Number', [{ kind: 'number', field: 'NUM', whole: false }]);
    case 'wholeNumber':
      return v('WholeNumber', [{ kind: 'number', field: 'NUM', whole: true }]);
    case 'boolean':
      return v('Boolean', [
        {
          kind: 'choice',
          field: 'BOOL',
          options: [
            [word('block.true'), 'true'],
            [word('block.false'), 'false'],
          ],
        },
      ]);
    case 'text':
      return v('Text', [{ kind: 'text', field: 'TEXT' }]);
    case 'none':
      // What an event needs, not chosen yet, reads as its tab does: "let the viewer move ???".
      return v(null, [
        { kind: 'words', text: extra.needed ? STORY['words.empty']! : word('block.none') },
      ]);
    case 'this':
      return v(null, [{ kind: 'words', text: word('block.this') }]);
    case 'fieldRef':
      return v(null, row('block.fieldRef', { target: value('TARGET') }));
    case 'filmRef':
      return v(null, [{ kind: 'label', name: 'variable' }]);
    case 'variableRef':
      return v(null, [{ kind: 'label', name: 'variable' }]);
    case 'arithmetic':
      return v(null, [
        value('LEFT'),
        { kind: 'choice', field: 'OP', options: options(ARITHMETIC_OPS) },
        value('RIGHT'),
      ]);
    case 'compare':
      return v('Boolean', [
        value('LEFT'),
        { kind: 'choice', field: 'OP', options: options(COMPARE_OPS) },
        value('RIGHT'),
      ]);
    case 'logic':
      return v('Boolean', [
        value('LEFT', BOOLEAN),
        { kind: 'choice', field: 'OP', options: options(LOGIC_OPS) },
        value('RIGHT', BOOLEAN),
      ]);
    case 'not':
      return v('Boolean', row('block.not', { value: value('VALUE', BOOLEAN) }));
    case 'join':
      return v('Text', row('block.join', { left: value('LEFT'), right: value('RIGHT') }));
    case 'arrayOf': {
      const of = extra.of ?? null;
      const items = Array.from({ length: extra.count ?? 0 }, (_, i) =>
        value(itemInput(i), of ? inputCheck(of) : null),
      );
      // A listener's keys or objects read "W or up arrow" (24 Nov 2026).
      const { join } = extra;
      if (join !== undefined)
        return v(
          of ? (`${of}[]` as TypeName) : null,
          items.flatMap((item, i) => (i === 0 ? [item] : [{ kind: 'words', text: join }, item])),
        );
      return v(of ? (`${of}[]` as TypeName) : null, [
        { kind: 'words', text: word('block.arrayOf') },
        ...items,
      ]);
    }
    case 'arrayItem':
      return v(
        null,
        row('block.arrayItem', { index: value('INDEX', WHOLE), array: value('ARRAY') }),
      );
    case 'arrayLength':
      return v('WholeNumber', row('block.arrayLength', { array: value('ARRAY') }));
    case 'randomNumber':
      return v(null, [
        { kind: 'choice', field: 'OP', options: options(RANDOM_NUMBERS) },
        ...row('block.randomNumber', { from: value('FROM'), to: value('TO') }),
      ]);
    case 'randomItem':
      return v(null, row('block.randomItem', { list: value('LIST') }));
    default:
      throw new Error(`No block for an expression of kind ${kind}`);
  }
}

/** A value of an enumeration: a choice of its values, in their words. */
export function enumShape(name: EnumName): Shape {
  return {
    type: enumType(name),
    role: 'value',
    output: outputCheck(name),
    parts: [
      {
        kind: 'choice',
        field: 'VALUE',
        // A turn's or a roll's left and right carry Blockly Games' arrows, drawn only (spec 14,
        // 2.3 item 4): the option's third part is what a screen reader says.
        options: ENUMS[name].map((v): [string, string, string?] => {
          const words = STORY[`value.${name}.${v}`] ?? v;
          const arrow = arrowOf(name, v);
          return arrow ? [`${words} ${arrow}`, v, words] : [words, v];
        }),
      },
    ],
  };
}

/** Every enumeration's name. */
export const ENUM_NAMES = Object.keys(ENUMS) as EnumName[];

/** The statement kinds with a block of their own (calls are Story API or user blocks). */
export const STATEMENT_KINDS = [
  'doInOrder',
  'doTogether',
  'count',
  'while',
  'forEach',
  'eachTogether',
  'if',
  'local',
  'assign',
  'comment',
  'return',
] as const satisfies readonly Exclude<Statement['kind'], 'call'>[];

/** The block in a `fromScript` detail's slot (spec 06, 4.1): "from the script", unchangeable. */
export function fromScriptShape(): Shape {
  return {
    type: FROM_SCRIPT,
    role: 'value',
    output: outputCheck('LineId'),
    parts: [{ kind: 'words', text: STORY['words.fromScript'] ?? 'from the script' }],
  };
}

/**
 * The block for a sound, where a block plays one (`playAudio`, workplan 7.17): its label, with ▾
 * for the film's other sounds. The code holds the sound's id as text.
 */
export function soundShape(): Shape {
  return {
    type: SOUND,
    role: 'value',
    output: outputCheck('Audio'),
    parts: [{ kind: 'sound', field: 'VALUE' }],
  };
}

/**
 * The block for a joint (`getJoint`'s `JointId`; spec 02 section 5): its words ("head"), with ▾
 * for the other joints of the object the block is on. The code holds the joint's id.
 */
export function jointShape(): Shape {
  return {
    type: JOINT,
    role: 'value',
    output: outputCheck('JointId'),
    parts: [{ kind: 'joint', field: 'VALUE' }],
  };
}

/** The expression kinds with a block of their own (enum values and function calls have theirs). */
export const EXPRESSION_KINDS = [
  'number',
  'wholeNumber',
  'boolean',
  'text',
  'none',
  'this',
  'fieldRef',
  'filmRef',
  'variableRef',
  'arithmetic',
  'compare',
  'logic',
  'not',
  'join',
  'arrayOf',
  'arrayItem',
  'arrayLength',
  'randomNumber',
  'randomItem',
] as const;
