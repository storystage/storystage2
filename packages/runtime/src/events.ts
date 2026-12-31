/**
 * Listeners (WP6.2, `docs/spec/02-story-api.md` section 6). The router starts what starts by
 * itself, matches stage events to listeners, and applies `multipleEventPolicy` and
 * `heldKeyPolicy`. It also works out what the stage has to watch for proximity and view events, and
 * what the viewer may move (`Stage.watch`), which `serve` sends the main thread
 * (`docs/spec/18-runtime.md`, section 5).
 */
import type { ListenerDecl, NodeId, TypeDecl } from '@storystage/ast';
import {
  eventDefault,
  findEvent,
  micros,
  objectId,
  type ObjectId,
  type StageEvent,
  type Watch,
} from '@storystage/story-api';
import { strandOf } from './chance.ts';
import type { Interpreter } from './interpreter.ts';
import { RuntimeFault, type Scheduler, type Task } from './scheduler.ts';
import { isEnumValue, isObjectValue, sameValue, type ObjectValue, type Value } from './values.ts';

type Values = Readonly<Record<string, Value>>;

/** Where the joystick is pushed, each from -1 to 1. */
interface Push {
  readonly across: number;
  readonly forwards: number;
}

/** The runs that `multipleEventPolicy` weighs against each other. */
interface Turns {
  running: number;
  readonly queue: Values[];
}

interface Armed {
  readonly listener: ListenerDecl;
  readonly args: Values;
  readonly details: Values;
  readonly policy: string;
  /** For key and button events: `fireMultiple`, `fireOnceOnPress` or `fireOnceOnRelease`. */
  readonly held: string;
  /** One for the whole listener (`''`), or for each object that's clicked, by its name. */
  readonly turns: Map<string, Turns>;
  /** How often it has run for each object, or pair of them. */
  readonly runs: Map<string, number>;
}

const ARROWS: Readonly<Record<string, { move: string; turn: string }>> = {
  up: { move: 'forward', turn: 'forward' },
  down: { move: 'backward', turn: 'backward' },
  left: { move: 'left', turn: 'left' },
  right: { move: 'right', turn: 'right' },
};

/** What an arrow does under `moveWithArrowKeys`, in `seconds`. */
interface ArrowMove {
  readonly amount: number;
  readonly turns: number;
  readonly seconds: number;
  readonly style: string;
}
/** One press, however soon it's let go. */
const ARROW_STEP: ArrowMove = {
  amount: 0.25,
  turns: 0.0625,
  seconds: 0.25,
  style: 'beginAndEndGently',
};
/**
 * And while it's still held after that, again and again: 2.5 metres and a quarter turn a second (the
 * owner, 30 Dec 2026). Short, as one that has begun runs to its end after the key is let go.
 */
const ARROW_GOES: ArrowMove = {
  amount: 0.125,
  turns: 0.0125,
  seconds: 0.05,
  style: 'beginAndEndAbruptly',
};

/** A press is the first `key` event for a key not already down; a repeat is one after it. */
type KeyPhase = 'press' | 'repeat' | 'release';

const enumOf = (type: string, value: string): Value => ({ kind: 'enum', type, value });

const enumValue = (value: Value | undefined, fallback: string) =>
  value !== undefined && isEnumValue(value) ? value.value : fallback;

const inSet = (set: Value | undefined, object: ObjectValue) =>
  Array.isArray(set) && set.some((v) => sameValue(v, object));

/**
 * Whether a key listener's `keys` detail lets this key through (spec 02 section 6a, rule 1):
 * without the detail, every key the event is for; with it, only a key in the list, so an empty
 * list lets none through, as an empty `setOfVisuals` matches nothing.
 */
const keyListed = (keys: Value | undefined, key: string) =>
  keys === undefined ||
  (Array.isArray(keys) && keys.some((v) => isEnumValue(v) && v.value === key));

/** Whether a key listener with this `heldKeyPolicy` fires at this phase. */
function firesAt(held: string, phase: KeyPhase): boolean {
  switch (held) {
    case 'fireOnceOnPress':
      return phase === 'press';
    case 'fireOnceOnRelease':
      return phase === 'release';
    default:
      return phase !== 'release';
  }
}

export class EventRouter {
  private readonly scheduler: Scheduler;
  private readonly interpreter: Interpreter;
  private readonly type: TypeDecl;
  private readonly onWatch: (watches: readonly Watch[]) => void;
  private armed: Armed[] = [];
  private readonly down = new Set<string>();
  private readonly buttons = new Set<number>();
  /** The arrows that keep things going under `moveWithArrowKeys`, until `on` is false. */
  private readonly going = new Map<string, { on: boolean }>();
  private push: Push = { across: 0, forwards: 0 };
  /** The scene's events have been read. A push held from the scene before can come sooner. */
  private ready = false;

  constructor(
    scheduler: Scheduler,
    interpreter: Interpreter,
    type: TypeDecl,
    onWatch: (watches: readonly Watch[]) => void = () => undefined,
  ) {
    this.scheduler = scheduler;
    this.interpreter = interpreter;
    this.type = type;
    this.onWatch = onWatch;
  }

  /**
   * Reads every listener's arguments, says what the stage must watch, then starts `sceneStart`
   * listeners and timers.
   */
  *arm(): Task<void> {
    for (const listener of this.type.listeners) {
      // From a newer StoryStage's film: it would never fire, and the film might wait for it for good.
      if (!findEvent(listener.event))
        throw new RuntimeFault('not_built', listener.id, `Nothing fires ${listener.event}.`);
      const args = yield* this.interpreter.argumentValues(listener.args, this.type.id);
      const details = yield* this.interpreter.argumentValues(listener.details, this.type.id);
      this.armed.push({
        listener,
        args,
        details,
        policy: enumValue(
          details.multipleEventPolicy,
          String(eventDefault(listener.event, 'multipleEventPolicy')),
        ),
        held: enumValue(
          details.heldKeyPolicy,
          String(eventDefault(listener.event, 'heldKeyPolicy')),
        ),
        turns: new Map(),
        runs: new Map(),
      });
    }
    for (const armed of this.armed)
      if (armed.listener.event === 'steerWithJoystick') this.steered(armed);
    this.onWatch(this.armed.flatMap((armed) => this.watchOf(armed)));
    this.ready = true;
    if (this.push.across !== 0 || this.push.forwards !== 0) this.sendPush();
    for (const armed of this.armed) {
      if (armed.listener.event === 'sceneStart') this.trigger(armed, {});
      else if (armed.listener.event === 'timer') this.scheduler.spawn(this.timer(armed));
    }
  }

  /** The names of the objects in one of a listener's sets. */
  private names(set: Value | undefined, node: NodeId): ObjectId[] {
    if (!Array.isArray(set) || !set.every(isObjectValue))
      throw new RuntimeFault('bad_value', node, 'A listener needs a list of objects.');
    return set.map((object) => objectId((object as ObjectValue).id));
  }

  private watchOf({ listener, args }: Armed): Watch[] {
    switch (listener.event) {
      case 'proximityEnter':
      case 'proximityExit': {
        const { distance } = args;
        if (typeof distance !== 'number' || distance < 0)
          throw new RuntimeFault('bad_value', listener.id, 'A distance is zero or more metres.');
        const a = this.names(args.setA, listener.id);
        const b = this.names(args.setB, listener.id);
        return [{ kind: 'proximity', a, b, distance }];
      }
      case 'viewEnter':
      case 'viewExit':
        return [{ kind: 'view', objects: this.names(args.set, listener.id) }];
      case 'letViewerMove':
        return [{ kind: 'viewerMove', objects: this.names(args.objects, listener.id) }];
      default:
        return [];
    }
  }

  private *timer(armed: Armed): Task<void> {
    const { seconds } = armed.args;
    if (typeof seconds !== 'number' || seconds <= 0)
      throw new RuntimeFault('bad_value', armed.listener.id, 'A timer needs a time above zero.');
    for (;;) {
      yield { kind: 'sleep', duration: micros(seconds) };
      this.trigger(armed, { seconds });
    }
  }

  /** `whose`: the object whose own turns these are, or `''` for the listener's. */
  private trigger(armed: Armed, values: Values, whose = ''): void {
    let turns = armed.turns.get(whose);
    if (!turns) armed.turns.set(whose, (turns = { running: 0, queue: [] }));
    if (turns.running > 0 && armed.policy !== 'combine') {
      if (armed.policy === 'enqueue') turns.queue.push(values);
      return;
    }
    turns.running++;
    const who = Object.values(values).flatMap((v) => (isObjectValue(v) ? [v.id] : []));
    const name = `${armed.listener.id}(${who.join()})`;
    const run = (armed.runs.get(name) ?? 0) + 1;
    armed.runs.set(name, run);
    this.scheduler.spawn(this.handle(armed, values, whose, turns), strandOf(`${name}#${run}`));
  }

  private *handle(armed: Armed, values: Values, whose: string, turns: Turns): Task<void> {
    yield* this.interpreter.runListener(armed.listener, this.type.id, values);
    turns.running--;
    const next = turns.queue.shift();
    if (next) this.trigger(armed, next, whose);
  }

  private each(event: string, fire: (armed: Armed) => void): void {
    for (const armed of this.armed) if (armed.listener.event === event) fire(armed);
  }

  private object(name: string): ObjectValue {
    return this.interpreter.objectNamed(this.type.id, name);
  }

  /** Runs the listeners a stage event matches. */
  fire(event: StageEvent): void {
    switch (event.kind) {
      case 'click':
        this.click(event.object, event.x, event.y);
        break;
      case 'key': {
        const phase = this.down.has(event.key) ? 'repeat' : 'press';
        this.down.add(event.key);
        this.key(event.key, phase);
        break;
      }
      case 'keyRelease':
        this.down.delete(event.key);
        this.key(event.key, 'release');
        break;
      case 'collisionStart':
      case 'collisionEnd':
        this.pair(event.kind, event.a, event.b, () => true);
        break;
      case 'proximityEnter':
      case 'proximityExit':
        this.pair(event.kind, event.a, event.b, (armed) => armed.args.distance === event.distance);
        break;
      case 'viewEnter':
      case 'viewExit': {
        const model = this.object(event.object);
        this.each(event.kind, (armed) => {
          if (inSet(armed.args.set, model)) this.trigger(armed, { model });
        });
        break;
      }
      case 'dropped':
        this.dropped(event.object, event.onto);
        break;
      case 'drag':
        // No block listens for it: the player needs it, as the viewer taking part.
        break;
      case 'steer':
        this.steer(event);
        break;
      case 'button':
      case 'buttonRelease': {
        const { button } = event;
        const again = this.buttons.has(button);
        if (event.kind === 'button') this.buttons.add(button);
        else this.buttons.delete(button);
        this.button(button, event.kind !== 'button' ? 'release' : again ? 'repeat' : 'press');
        break;
      }
    }
  }

  /** These were pressed in the scene before, and are still down: no event of this scene runs yet. */
  hold(keys: readonly string[], buttons: readonly number[]): void {
    for (const key of keys) this.down.add(key);
    for (const button of buttons) this.buttons.add(button);
  }

  private click(name: string | null, x: number, y: number): void {
    this.each('clickOnScreen', (armed) => this.trigger(armed, { x, y }));
    if (name === null) return;
    const model = this.object(name);
    this.each('clickOnObject', (armed) => {
      const { setOfVisuals } = armed.details;
      if (setOfVisuals === undefined || inSet(setOfVisuals, model))
        // Each object answers its own clicks: the fox, while the penguin still talks (the owner, 30 Dec).
        this.trigger(armed, { model, x, y }, name);
    });
  }

  /**
   * Each key listener whose `keys` lists this key (or that has no `keys`), if its
   * `heldKeyPolicy` fires at this phase.
   */
  private keyed(event: string, key: string, phase: KeyPhase, values: Values): void {
    this.each(event, (armed) => {
      if (keyListed(armed.details.keys, key) && firesAt(armed.held, phase))
        this.trigger(armed, values);
    });
  }

  private key(key: string, phase: KeyPhase): void {
    this.keyed('keyPress', key, phase, { key: enumOf('Key', key) });
    const digit = /^digit([0-9])$/.exec(key);
    if (digit) this.keyed('numberKeyPress', key, phase, { number: Number(digit[1]) });
    const arrow = Object.hasOwn(ARROWS, key) ? ARROWS[key]! : null;
    if (!arrow) return;
    this.keyed('arrowKeyPress', key, phase, {
      moveDirection: enumOf('MoveDirection', arrow.move),
      turnDirection: enumOf('TurnDirection', arrow.turn),
    });
    if (phase === 'release') this.arrowStops(key);
    // A repeat starts nothing while the arrow is going. After a pause or a new scene it says that the
    // key is still down, which nothing else does.
    else if (phase === 'press' || !this.going.has(key)) {
      const going = { on: true };
      this.going.set(key, going);
      this.each('moveWithArrowKeys', (armed) =>
        this.scheduler.spawn(this.arrow(armed, key, phase === 'press', going)),
      );
    }
  }

  private arrowStops(key: string): void {
    const going = this.going.get(key);
    if (going) going.on = false;
    this.going.delete(key);
  }

  /** A pause or a question: a key let go meanwhile may never be heard, so no arrow goes on. */
  rest(): void {
    for (const key of [...this.going.keys()]) this.arrowStops(key);
  }

  /** Every event for this button, like every one for a key: two for the same button both run. */
  private button(button: 1 | 2, phase: KeyPhase): void {
    this.each('buttonPress', (armed) => {
      if (enumValue(armed.args.button, '') === `button${button}` && firesAt(armed.held, phase))
        this.trigger(armed, {});
    });
  }

  /** What an event steers, and how fast: worked out as the scene starts, as a timer's time is. */
  private steered({ listener, args, details }: Armed): { name: string; speed?: number } {
    const { object } = args;
    const { speed } = details;
    if (object === undefined || !isObjectValue(object))
      throw new RuntimeFault('bad_value', listener.id, 'The joystick needs something to steer.');
    if (speed === undefined) return { name: object.id };
    if (typeof speed !== 'number' || speed <= 0)
      throw new RuntimeFault('bad_value', listener.id, 'A speed is above zero.');
    return { name: object.id, speed };
  }

  /**
   * One command for each thing steered, and only when the push has changed: the stage holds it until
   * the next, and works out more for every one it's sent. Of two events that steer the same thing,
   * the later one in the scene counts.
   */
  private steer({ across, forwards }: Push): void {
    if (across === this.push.across && forwards === this.push.forwards) return;
    this.push = { across, forwards };
    if (this.ready) this.sendPush();
  }

  private sendPush(): void {
    const { across, forwards } = this.push;
    const last = new Map<string, Armed>();
    this.each('steerWithJoystick', (armed) => last.set(this.steered(armed).name, armed));
    for (const [name, armed] of last) {
      const { speed } = this.steered(armed);
      this.interpreter.send({
        kind: 'steer',
        object: objectId(name),
        forwards,
        across,
        ...(speed === undefined ? {} : { speed }),
        duration: 0,
        style: 'beginAndEndAbruptly',
      });
    }
  }

  /** One step for a press, then on for as long as the arrow is held. */
  private *arrow(armed: Armed, key: string, step: boolean, going: { on: boolean }): Task<void> {
    if (step) yield* this.arrowMove(armed, key, ARROW_STEP);
    while (going.on) {
      const from = this.scheduler.now;
      yield* this.arrowMove(armed, key, ARROW_GOES);
      // A library whose blocks take no time mustn't stop the scene's clock here.
      if (this.scheduler.now === from)
        yield { kind: 'sleep', duration: micros(ARROW_GOES.seconds) };
    }
  }

  private arrowMove(armed: Armed, key: string, by: ArrowMove): Task<void> {
    const arrow = ARROWS[key]!;
    const forwards = key === 'up' || key === 'down';
    return this.interpreter.runStory(
      forwards ? 'move' : 'turn',
      armed.listener.id,
      armed.args.object ?? null,
      forwards
        ? { direction: enumOf('MoveDirection', arrow.move), amount: by.amount }
        : { direction: enumOf('TurnDirection', arrow.turn), amount: by.turns },
      { duration: by.seconds, animationStyle: enumOf('AnimationStyle', by.style) },
    );
  }

  /**
   * What the viewer let go of, on the first of `onto` that a block names with it (spec 23, section
   * 9): so a chest in front of a house counts before the house, and a table no block names doesn't
   * count at all. Every block that names those two runs. Never the other way round.
   */
  private dropped(name: string, onto: readonly string[]): void {
    const object = this.object(name);
    const named = this.armed.filter(
      ({ listener, args }) => listener.event === 'droppedOn' && inSet(args.objects, object),
    );
    const target = onto
      .map((each) => this.object(each))
      .find((each) => named.some(({ args }) => inSet(args.onto, each)));
    if (!target) return;
    for (const armed of named)
      if (inSet(armed.args.onto, target)) this.trigger(armed, { object, target });
  }

  private pair(event: string, a: string, b: string, also: (armed: Armed) => boolean): void {
    const first = this.object(a);
    const second = this.object(b);
    this.each(event, (armed) => {
      if (!also(armed)) return;
      const { setA, setB } = armed.args;
      if (inSet(setA, first) && inSet(setB, second)) this.trigger(armed, { a: first, b: second });
      else if (inSet(setA, second) && inSet(setB, first))
        this.trigger(armed, { a: second, b: first });
    });
  }
}
