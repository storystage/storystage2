/**
 * WP4.2: reading the metadata. Lookups for the editors, the type rules for the program check,
 * and the text form the Prompter's system prompt uses (spec 04, section 3).
 */
import { DETAILS } from './details.ts';
import { ENTRIES } from './entries.ts';
import { EVENTS } from './events.ts';
import { BASIC_TYPES, CLASS_PARENTS, ENUMS, REFERENCE_TYPES, TEXT_REFERENCES } from './types.ts';
import type {
  ApiClass,
  ApiEntry,
  ClassType,
  DetailDef,
  EnumName,
  EventDef,
  ParamDef,
  NumberRange,
  TypeName,
} from './types.ts';

export const API_CLASSES = Object.keys(CLASS_PARENTS) as readonly ApiClass[];

/** A class and its parents, the class itself first. */
export function classChain(cls: ApiClass): readonly ApiClass[] {
  const chain: ApiClass[] = [];
  for (let c: ApiClass | null = cls; c; c = CLASS_PARENTS[c]) chain.push(c);
  return chain;
}

export const isKindOf = (cls: ApiClass, ancestor: ApiClass) => classChain(cls).includes(ancestor);

const entriesKept = new Map<ApiClass, readonly ApiEntry[]>();
const entryKept = new Map<ApiClass, ReadonlyMap<string, ApiEntry>>();

/**
 * What a class can do: its own entries, then its parents', nearest first. Worked out once for
 * each class, since the program check asks for every call (spec 14, 3h).
 */
export function entriesOf(cls: ApiClass): readonly ApiEntry[] {
  const kept = entriesKept.get(cls);
  if (kept) return kept;
  const made = listEntries(cls);
  entriesKept.set(cls, made);
  return made;
}

/**
 * Whether anything runs the block. One that waits for something nobody has built (`needs:`) stays
 * in the catalogue, so a film or an Alice world that has it opens, but nothing offers it: it would
 * stop the film (S1, 25 Dec 2026). No block waits today.
 */
export const isBuilt = (entry: ApiEntry): boolean => !entry.runs.startsWith('needs:');

/**
 * Blocks that something better has replaced. Films that have one still play it, but neither the
 * editors nor Claude is offered it: chance is on no object now (spec 22, section 7.3).
 */
const REPLACED: ReadonlySet<string> = new Set(['getRandomWholeNumber']);

/**
 * Whether the editors and the Prompter offer the block. One that only films from Alice have
 * (`importedOnly`) can be changed, moved and copied in such a film, but it's in no palette or menu.
 */
export const isOffered = (entry: ApiEntry): boolean =>
  isBuilt(entry) && !REPLACED.has(entry.name) && entry.importedOnly !== true;

/**
 * The events the editors and the Prompter offer, by the same rule. Every scene's own script already
 * runs when the scene starts, so that one isn't offered either. No event waits today.
 */
export const OFFERED_EVENTS: readonly EventDef[] = EVENTS.filter(
  (e) => e.name !== 'sceneStart' && !e.from.startsWith('needs:'),
);

function listEntries(cls: ApiClass): readonly ApiEntry[] {
  const seen = new Set<string>();
  const entries: ApiEntry[] = [];
  for (const c of classChain(cls)) {
    for (const entry of ENTRIES) {
      if (entry.on === c && !seen.has(entry.name)) {
        seen.add(entry.name);
        entries.push(entry);
      }
    }
  }
  return entries;
}

export function findEntry(cls: ApiClass, name: string): ApiEntry | undefined {
  let byName = entryKept.get(cls);
  if (!byName) {
    byName = new Map(entriesOf(cls).map((e) => [e.name, e]));
    entryKept.set(cls, byName);
  }
  return byName.get(name);
}

export const findEvent = (name: string): EventDef | undefined =>
  EVENTS.find((e) => e.name === name);

/** What `detail`, left out of the event `name`, means: the event's own default, or the detail's. */
export const eventDefault = (name: string, detail: string): DetailDef['default'] =>
  findEvent(name)?.defaults?.[detail] ?? DETAILS[detail]?.default ?? null;

export const isEnumName = (name: string): name is EnumName => name in ENUMS;

export function enumValues(name: EnumName): readonly string[] {
  return ENUMS[name];
}

/**
 * A class as a type, for a field, an input or an `extends`: the `Text` class is `TextModel`,
 * as `Text` is words (spec 02, section 1, rule 3). `classOfType` turns it back.
 */
export const typeOfClass = (cls: ApiClass): ClassType => (cls === 'Text' ? 'TextModel' : cls);

/** The class a type names, or `null`: `TextModel` is the `Text` class, and `Text` is words. */
export const classOfType = (type: string): ApiClass | null => {
  if (type === 'TextModel') return 'Text';
  if (type === 'Text') return null;
  return type in CLASS_PARENTS ? (type as ApiClass) : null;
};

/** Whether a name is a type at all, as the AST's `{kind: 'story', name}` holds it. */
export function isStoryType(name: string): boolean {
  const one = name.endsWith('[]') ? name.slice(0, -2) : name;
  return (
    (BASIC_TYPES as readonly string[]).includes(one) ||
    (REFERENCE_TYPES as readonly string[]).includes(one) ||
    isEnumName(one) ||
    classOfType(one) !== null
  );
}

const isList = (type: TypeName) => type.endsWith('[]');
const itemOf = (type: TypeName) => type.slice(0, -2) as TypeName;

/** Whether a value of type `value` can go where `wanted` is asked for. */
export function fits(value: TypeName, wanted: TypeName): boolean {
  if (value === wanted) return true;
  if (isList(value) || isList(wanted)) {
    return isList(value) && isList(wanted) && fits(itemOf(value), itemOf(wanted));
  }
  if (value === 'WholeNumber' && wanted === 'Number') return true;
  if ((value === 'Color' || value === 'ModelPaint') && wanted === 'Paint') return true;
  if (value === 'Text' && TEXT_REFERENCES.includes(wanted)) return true;
  const valueClass = classOfType(value);
  const wantedClass = classOfType(wanted);
  return valueClass !== null && wantedClass !== null && isKindOf(valueClass, wantedClass);
}

/** Whether a number is within a parameter's limits. The runtime checks this when a block runs. */
export function inRange(value: number, range: NumberRange): boolean {
  if (range === 'portion') return value >= 0 && value <= 1;
  return range === 'positive' ? value > 0 : value >= 0;
}

export const CALL_PROBLEM_CODES = [
  'unknown_block',
  'missing_value',
  'unknown_value',
  'wrong_type',
] as const;
export type CallProblemCode = (typeof CALL_PROBLEM_CODES)[number];

/** A call that doesn't fit. As with `StageError`, the words are chosen from the code elsewhere. */
export interface CallProblem {
  readonly code: CallProblemCode;
  /** The parameter or detail it's about. */
  readonly name?: string;
}

export interface CallToCheck {
  readonly on: ApiClass;
  readonly name: string;
  /** Parameter name to the value's type, or `null` where the type can't be known yet. */
  readonly args: Readonly<Record<string, TypeName | null>>;
  readonly details?: Readonly<Record<string, TypeName | null>>;
}

/** Every detail a block can have: those on offer, and those only films from Alice have. */
export const detailsTaken = (entry: ApiEntry): readonly string[] => [
  ...entry.details,
  ...(entry.importedDetails ?? []),
];

/**
 * Checks one call against the metadata. `checkProgram` does this for a whole program.
 */
export function checkCall(call: CallToCheck): readonly CallProblem[] {
  const entry = findEntry(call.on, call.name);
  if (!entry) return [{ code: 'unknown_block' }];
  return checkValues(entry.params, detailsTaken(entry), call.args, call.details ?? {});
}

/** What's given against what's wanted, for a block or for what an event needs. */
export function checkValues(
  params: readonly ParamDef[],
  details: readonly string[],
  args: Readonly<Record<string, TypeName | null>>,
  givenDetails: Readonly<Record<string, TypeName | null>>,
): readonly CallProblem[] {
  const problems: CallProblem[] = [];

  const fit = (name: string, given: TypeName | null, wanted: TypeName) => {
    if (given !== null && !fits(given, wanted)) problems.push({ code: 'wrong_type', name });
  };
  for (const { name, type } of params) {
    const given = args[name];
    if (given === undefined) problems.push({ code: 'missing_value', name });
    else fit(name, given, type);
  }
  const names = new Set(params.map((p) => p.name));
  for (const name of Object.keys(args)) {
    if (!names.has(name)) problems.push({ code: 'unknown_value', name });
  }
  for (const [name, given] of Object.entries(givenDetails)) {
    const detail = DETAILS[name];
    if (!detail || !details.includes(name)) problems.push({ code: 'unknown_value', name });
    else fit(name, given, detail.type);
  }
  return problems;
}

const signature = (params: readonly ParamDef[]) =>
  params.map((p) => `${p.name}: ${p.type}`).join(', ');

function entryLine(entry: ApiEntry): string {
  const details = entry.details.map((d) => `${d}?`).join(', ');
  const inside = [signature(entry.params), details].filter(Boolean).join('; ');
  const returns = entry.kind === 'function' ? ` -> ${entry.returns}` : '';
  return `  ${entry.kind === 'function' ? 'func' : 'proc'} ${entry.name}(${inside})${returns}`;
}

/**
 * An event's settings, typed, as they come after its semicolon: "keys?: Key[] (up, down, left,
 * right only)". Its objects (`setOfVisuals`) aren't a setting the Prompter takes (spec 04,
 * section 6.10), so they're left out (27 Nov 2026).
 */
function eventSettings(event: EventDef): string {
  return event.details
    .filter((d) => d !== 'setOfVisuals')
    .map((d) => {
      const own = d === 'keys' && event.keys ? ` (${event.keys.join(', ')} only)` : '';
      return `${d}?: ${DETAILS[d]?.type ?? 'unknown'}${own}`;
    })
    .join(', ');
}

/**
 * Every block on offer (`isOffered`), as compact text for the system prompt. It must stay under
 * 40,000 tokens. The questions to the viewer are in, whatever the film's kind, as this text is the
 * same for every film: the Prompter's `notOffered` refuses them in a linear one (spec 04, section
 * 6.13).
 */
export function catalogText(): string {
  const lines: string[] = [
    'Each line is a block: its parameters, then its optional details, each marked ?.',
    'A class has its own blocks and those of the classes it extends.',
  ];
  for (const cls of API_CLASSES) {
    const own = ENTRIES.filter((e) => e.on === cls && isOffered(e));
    const parent = CLASS_PARENTS[cls];
    lines.push('', parent ? `class ${cls} extends ${parent}` : `class ${cls}`);
    lines.push(...own.map(entryLine));
  }
  lines.push(
    '',
    'Events',
    'Each line is an event: what it needs, then its optional settings, each marked ?, then what it gives.',
  );
  for (const event of EVENTS) {
    if (event.from.startsWith('needs:')) continue;
    const gives = event.gives.length > 0 ? ` gives ${signature(event.gives)}` : '';
    const inside = [signature(event.args), eventSettings(event)].filter(Boolean).join('; ');
    lines.push(`  ${event.name}(${inside})${gives}`);
  }
  lines.push('', 'Values');
  for (const [name, values] of Object.entries(ENUMS)) {
    lines.push(`  ${name}: ${values.join(', ')}`);
  }
  return `${lines.join('\n')}\n`;
}
