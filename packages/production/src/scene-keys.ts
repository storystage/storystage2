/**
 * The keys a scene's events name, so that a viewer without a keyboard can have them as buttons
 * (spec 22, section 5.1). Read from the program as it is: no block says which buttons there are.
 */
import { childrenOf, type AstNode, type Expression, type ListenerDecl } from '@storystage/ast';
import { eventDefault, findEvent, wordsOnButtons } from '@storystage/story-api';
import { isInteractive } from './film-kind.ts';
import type { Production, SceneId } from './types.ts';

/** The most buttons a scene has besides its arrows: two rows of five. */
export const MOST_KEY_BUTTONS = 10;

export interface SceneKeys {
  /** The arrows with a button, in the order up, left, down, right. */
  readonly arrows: readonly string[];
  /** The other keys with a button, as its events name them, with the numbers last: 1 to 9, then 0. */
  readonly others: readonly string[];
  /** How many keys its events name, with and without a button. */
  readonly named: number;
  /** Every one of those, in the order its events name them. */
  readonly all: readonly string[];
  /** An event for any key, whose code asks about none: it gives no button. */
  readonly anyKey: boolean;
  /** Those that go on doing something for as long as they're held. */
  readonly repeats: ReadonlySet<string>;
}

const ARROWS = ['up', 'left', 'down', 'right'];
const NONE: SceneKeys = {
  arrows: [],
  others: [],
  named: 0,
  all: [],
  anyKey: false,
  repeats: new Set(),
};

/** Where a number goes in its rows: 1 to 9, then 0. Anything else stays before them all. */
const place = (key: string) => {
  const digit = /^digit([0-9])$/.exec(key);
  return digit ? Number(digit[1]) || 10 : 0;
};

const enumOf = (e: Expression | undefined, type: string): string | null =>
  e?.kind === 'enum' && e.type === type ? e.value : null;

/**
 * The keys an event for any key asks about in its own code: "if key = W". It's how nearly every
 * Alice world says which keys it's for, so those get buttons too.
 */
function askedAbout(listener: ListenerDecl): readonly string[] {
  const given = listener.params.find((p) => p.type.kind === 'story' && p.type.name === 'Key')?.id;
  const asked = new Set<string>();
  const isGiven = (e: Expression) => e.kind === 'variableRef' && e.variable === given;
  const look = (n: AstNode) => {
    if (n.kind === 'compare' && n.op === 'equal') {
      const key = isGiven(n.left) ? n.right : isGiven(n.right) ? n.left : undefined;
      const name = enumOf(key, 'Key');
      if (name !== null) asked.add(name);
    }
    // As the code reads: an "if" asks before what's in it.
    if (n.kind === 'if') look(n.condition);
    for (const { node } of childrenOf(n)) if (n.kind !== 'if' || node !== n.condition) look(node);
  };
  if (given !== undefined) look(listener);
  return [...asked];
}

/** The keys one event names; `null` for any key at all. */
function keysOf(listener: ListenerDecl): readonly string[] | null {
  // "Move … with the arrow keys" has no list of its own.
  if (listener.event === 'moveWithArrowKeys') return ARROWS;
  const every = findEvent(listener.event)?.keys;
  const all = every ? [...every].sort((a, b) => place(a) - place(b)) : null;
  const { keys } = listener.details;
  if (keys?.kind !== 'arrayOf') {
    if (all) return all;
    const asked = askedAbout(listener);
    return asked.length > 0 ? asked : null;
  }
  return keys.items.flatMap((item) => enumOf(item, 'Key') ?? []);
}

/**
 * Whether an event for a key or a button goes on for as long as it's held, so that its button can be
 * pressed once to start and again to stop. A number is nearly always an answer: its event has to say
 * so itself, or one tap would give the same answer over and over (spec 22, section 5.1).
 */
function goesOn(listener: ListenerDecl): boolean {
  const held = listener.details.heldKeyPolicy;
  if (!held && listener.event === 'numberKeyPress') return false;
  const policy = held
    ? enumOf(held, 'HeldKeyPolicy')
    : eventDefault(listener.event, 'heldKeyPolicy');
  return (policy ?? 'fireMultiple') === 'fireMultiple';
}

function listenersOf(p: Production, scene: SceneId): readonly ListenerDecl[] {
  const method = p.scenes.find((s) => s.id === scene)?.method;
  return p.program.types.find((t) => t.methods.some((m) => m.id === method))?.listeners ?? [];
}

/** The keys that `scene` uses. None in a linear film, which has no viewer to press them. */
export function sceneKeys(p: Production, scene: SceneId): SceneKeys {
  if (!isInteractive(p)) return NONE;
  const named = new Set<string>();
  const repeats = new Set<string>();
  let anyKey = false;
  for (const listener of listenersOf(p, scene)) {
    if (findEvent(listener.event)?.from !== 'key') continue;
    const keys = keysOf(listener);
    if (!keys) {
      anyKey = true;
      continue;
    }
    const again = goesOn(listener);
    for (const key of keys) {
      named.add(key);
      if (again) repeats.add(key);
    }
  }
  const others = [...named].filter((k) => !ARROWS.includes(k));
  // All ten numbers at once go 1 to 9, then 0; so do whichever of them there's room for.
  const shown = others.slice(0, MOST_KEY_BUTTONS).sort((a, b) => place(a) - place(b));
  return {
    arrows: ARROWS.filter((k) => named.has(k)),
    others: shown,
    named: named.size,
    all: [...named],
    anyKey,
    repeats,
  };
}

type Direction = 'up' | 'left' | 'down' | 'right';

/** What a keyboard's keys do for the joystick and its two buttons (spec 22, section 5.2). */
export interface ControlKeys {
  readonly steer: ReadonlyMap<string, Direction>;
  readonly buttons: ReadonlyMap<string, 1 | 2>;
}

const STEER_SETS: readonly (readonly (readonly [string, Direction])[])[] = [
  ARROWS.map((k) => [k, k as Direction]),
  [
    ['w', 'up'],
    ['a', 'left'],
    ['s', 'down'],
    ['d', 'right'],
  ],
];
const BUTTON_KEYS: readonly (readonly [string, 1 | 2])[] = [
  ['space', 1],
  ['digit1', 1],
  ['enter', 2],
  ['digit2', 2],
];

/**
 * The keys that push the scene's joystick and press its buttons. One that an event names is that
 * event's alone, and four directions count only while all four are free.
 */
export function controlKeys(p: Production, scene: SceneId): ControlKeys {
  const taken = new Set(sceneKeys(p, scene).all);
  const free = ([key]: readonly [string, unknown]) => !taken.has(key);
  return {
    steer: new Map(STEER_SETS.filter((set) => set.every(free)).flat()),
    buttons: new Map(BUTTON_KEYS.filter(free)),
  };
}

export interface ControlButton {
  readonly button: 1 | 2;
  /** The maker's words on it, or `null` for its number. */
  readonly words: string | null;
  /** It goes on doing something for as long as it's held. */
  readonly repeats: boolean;
}

/** Whether `scene` has a key that only a keyboard can press, as none of its buttons does. */
export function needsKeyboard(p: Production, scene: SceneId): boolean {
  const { arrows, others, named, anyKey } = sceneKeys(p, scene);
  const shown = arrows.length + others.length;
  return named > shown || (anyKey && shown === 0);
}

/** The joystick and buttons a scene has, because an event in it uses them (spec 22, 5.2). */
export interface SceneControls {
  readonly joystick: boolean;
  /** Button 1 before button 2. */
  readonly buttons: readonly ControlButton[];
}

/** The controls of `scene`. None in a linear film, which has no viewer to work them. */
export function sceneControls(p: Production, scene: SceneId): SceneControls {
  if (!isInteractive(p)) return { joystick: false, buttons: [] };
  const listeners = listenersOf(p, scene);
  const said = wordsOnButtons(listeners);
  const buttons = ([1, 2] as const).flatMap((button) => {
    const name = `button${button}`;
    const its = listeners.filter(
      (l) => l.event === 'buttonPress' && enumOf(l.args.button, 'JoystickButton') === name,
    );
    return its.length === 0
      ? []
      : [{ button, words: said.get(name) ?? null, repeats: its.some(goesOn) }];
  });
  return { joystick: listeners.some((l) => l.event === 'steerWithJoystick'), buttons };
}

export const hasControls = ({ joystick, buttons }: SceneControls): boolean =>
  joystick || buttons.length > 0;

/** Whether any scene the film plays has a joystick, or a button for it or for a key. */
export const filmHasKeys = (p: Production): boolean =>
  p.manifest.runningOrder.some(({ scene }) => {
    const { arrows, others } = sceneKeys(p, scene);
    return arrows.length + others.length > 0 || hasControls(sceneControls(p, scene));
  });
