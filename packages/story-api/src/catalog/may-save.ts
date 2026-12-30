/**
 * Which of a film's variables may be saved on the device (workplan 27.2; spec 22, section 3.1). It's
 * judged from the whole program, never from how somebody played. **If the check can't tell, the
 * variable isn't saved.** The runtime asks as it saves, and the dialog as it tells the maker.
 *
 * - **Words** are saved only if every one that can be in the variable is written in the blocks.
 * - **Numbers, and yes or no,** are saved only if the film does nothing with what somebody types but
 *   check it and say it. Following a typed number through a program is hard to get right, so this
 *   looks for any use that isn't on a short list, and one is enough to save none of them.
 *
 * Every "no" here is safe, and a wrong "yes" could save somebody's age. So anything this file
 * doesn't know is a "no": `KINDS` and `QUESTIONS` don't compile until a new kind is thought about.
 *
 * Reached by `@storystage/story-api/may-save`, so that only what needs it depends on `ast`.
 */
import {
  childrenOf,
  EXPRESSION_KINDS,
  walk,
  walkProgram,
  type AstNode,
  type Expression,
  type FieldDecl,
  type MethodDecl,
  type NodeId,
  type NodeKind,
  type Program,
  type Statement,
  type TypeDecl,
} from '@storystage/ast';
import { findEvent } from './catalog.ts';
import { ENTRIES } from './entries.ts';
import { isViewerEvent, isViewerQuestion, type ViewerQuestion } from './interactive.ts';

/** A scene as the film plays it. */
export interface PlayedScene {
  /** The id that "go to scene" uses. */
  readonly scene: string;
  /** Its type in the program. */
  readonly type: NodeId;
  /** Its script: the method of that type that runs as the scene starts, whatever its name. */
  readonly method: NodeId;
}

/**
 * Why a variable isn't saved, the first that's true:
 * - `typed`: it holds what somebody typed, or is tested against it.
 * - `usedElsewhere`: it's a number, or yes or no, and the film does more with a typed answer than
 *   check it or say it.
 * - `notWritten`: it holds words that aren't all written in the blocks.
 * - `unknown`: the check can't tell.
 */
export type NotSaved = 'typed' | 'usedElsewhere' | 'notWritten' | 'unknown';

export type MaySave =
  /** `words`: all that a variable of words can hold. It's saved as its place among them. */
  | { readonly saved: true; readonly words?: readonly string[] }
  /** `blocks`: the ones that stop it, for "Show me the block". */
  | { readonly saved: false; readonly why: NotSaved; readonly blocks: readonly NodeId[] };

/**
 * How a saved word's place is counted: in the order of `words`. **It goes up by 1 with any change
 * that could put a film's words in another order,** so that a place saved before isn't read as
 * another word (S8). The saved file's fingerprint has it in.
 */
export const WORDS_ORDER = 1;

/** Every kind of thing in a program that this file has been written for. */
const KINDS = {
  type: true,
  field: true,
  method: true,
  parameter: true,
  listener: true,
  loopItem: true,
  doInOrder: true,
  doTogether: true,
  count: true,
  while: true,
  forEach: true,
  eachTogether: true,
  if: true,
  local: true,
  assign: true,
  comment: true,
  call: true,
  return: true,
  number: true,
  wholeNumber: true,
  boolean: true,
  text: true,
  enum: true,
  none: true,
  this: true,
  fieldRef: true,
  filmRef: true,
  variableRef: true,
  functionCall: true,
  arithmetic: true,
  compare: true,
  logic: true,
  not: true,
  join: true,
  arrayOf: true,
  arrayItem: true,
  arrayLength: true,
  randomNumber: true,
  randomItem: true,
} satisfies Record<NodeKind, true>;

/** Whether somebody writes the answer, or picks one the maker wrote. */
const QUESTIONS = {
  getBooleanFromUser: 'picked',
  getChoiceFromUser: 'picked',
  getStringFromUser: 'typed',
  getDoubleFromUser: 'typed',
  getIntegerFromUser: 'typed',
} satisfies Record<ViewerQuestion, 'picked' | 'typed'>;

/** The events that give what somebody typed: a number, or the key itself, which can be a digit. */
const TYPING_EVENTS: ReadonlySet<string> = new Set(['numberKeyPress', 'keyPress']);
/** The blocks that leave the scene. */
const LEAVING: ReadonlySet<string> = new Set(['goToScene', 'crossfade', 'fadeToBlack']);
/** Those of them that name the scene to go to. */
const GOING: ReadonlySet<string> = new Set(['goToScene', 'crossfade']);
const SPEAKING: ReadonlySet<string> = new Set(['say', 'think']);
const RANDOM = 'getRandomWholeNumber';
/** These name a part of somebody, and read nothing. */
const NAMING: ReadonlySet<string> = new Set(['getJoint', 'getJointChain']);

const PROCEDURES: ReadonlySet<string> = new Set(
  ENTRIES.filter((e) => e.kind === 'procedure').map((e) => e.name),
);
const FUNCTIONS: ReadonlySet<string> = new Set(
  ENTRIES.filter((e) => e.kind === 'function').map((e) => e.name),
);

type Loop = Extract<Statement, { kind: 'forEach' | 'eachTogether' }>;

/** Where a node is: what it's in, and which slot of it. */
interface Place {
  readonly node: AstNode;
  readonly slot: string;
  readonly key: string | number | null;
}

/** Something that gives a variable its value: an expression, and the block it's in. */
interface Setter {
  readonly value: Expression;
  readonly block: NodeId;
}

/**
 * Where an answer comes from, which says whether it's a new one each time round a loop: a question
 * or a key pressed (its own id), or a variable that a question's answer is kept in (that one's id).
 */
type Origins = ReadonlySet<NodeId>;

/** Something that can run again. */
interface Region {
  /** Everything in it, with what's in the methods it calls. */
  readonly inside: ReadonlySet<AstNode>;
  /** What runs every time round, in order: up to anything that could stop it. */
  readonly always: ReadonlySet<AstNode>;
  /**
   * It takes time, or can end the scene, and the program sets how fast it goes round, not the viewer.
   * So how long it lasts can tell an answer it looks for, to anything that counts beside it (S2, S8).
   */
  readonly clock: boolean;
}

/** What each of the film's own variables may do, by its id. `scenes`: in running order. */
export function whatMayBeSaved(
  program: Program,
  scenes: readonly PlayedScene[],
): ReadonlyMap<NodeId, MaySave> {
  const film = program.variables ?? [];
  if (film.length === 0) return new Map();
  return new Judge(program, scenes).verdicts(film);
}

class Judge {
  private readonly nodes = new Map<NodeId, AstNode>();
  private readonly places = new Map<AstNode, Place>();
  private readonly setters = new Map<NodeId, Setter[]>();
  private readonly loops = new Map<NodeId, Loop>();
  /** Variables that hold an answer, or were changed as one was looked for. */
  private readonly typed = new Map<NodeId, Set<NodeId>>();
  /** The block that makes each of them so. */
  private readonly because = new Map<NodeId, Set<NodeId>>();
  /** Those that a question's answer is put straight into. */
  private readonly direct = new Set<NodeId>();
  /** Set when the stage was moved while an answer was looked for: every reading of it is one. */
  private stage: Set<NodeId> | null = null;
  /** Variables whose every value the maker wrote, or chance picks from what they wrote. */
  private readonly fixed = new Set<NodeId>();
  private readonly unknown = new Set<NodeId>();
  private readonly program: Program;
  private readonly scenes: readonly PlayedScene[];
  private readonly film: ReadonlySet<NodeId>;
  private changed = false;

  constructor(program: Program, scenes: readonly PlayedScene[]) {
    this.program = program;
    this.scenes = scenes;
    this.film = new Set((program.variables ?? []).map((v) => v.id));
    walkProgram(program, (node) => this.read(node));
    this.findFixed();
  }

  verdicts(film: readonly FieldDecl[]): Map<NodeId, MaySave> {
    this.spread();
    const elsewhere = this.otherUses();
    const tested = this.tested(elsewhere);
    return new Map(film.map((v) => [v.id, this.verdict(v, tested, elsewhere)]));
  }

  private verdict(
    variable: FieldDecl,
    tested: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
    elsewhere: ReadonlySet<NodeId>,
  ): MaySave {
    const no = (why: NotSaved, blocks: Iterable<NodeId>): MaySave => ({
      saved: false,
      why,
      blocks: [...blocks],
    });
    const setters = this.setters.get(variable.id) ?? [];
    if (this.typed.has(variable.id)) return no('typed', this.because.get(variable.id) ?? []);
    // A starting value comes before any answer.
    const again = setters.some((s) => s.block !== variable.id);
    const test = tested.get(variable.id);
    if (test && again) return no('typed', test);

    const type = variable.type.kind === 'story' ? variable.type.name : '';
    if (type === 'Text') {
      if (this.unknown.size > 0) return no('unknown', this.unknown);
      const words = new Set<string>();
      const loose: NodeId[] = [];
      for (const setter of setters) {
        const those = writtenWords(setter.value);
        if (those) those.forEach((w) => words.add(w));
        else loose.push(setter.block);
      }
      return loose.length > 0 ? no('notWritten', loose) : { saved: true, words: [...words] };
    }
    if (elsewhere.size > 0) return no('usedElsewhere', elsewhere);
    if (this.unknown.size > 0) return no('unknown', this.unknown);
    const counts = type === 'Number' || type === 'WholeNumber' || type === 'Boolean';
    return counts ? { saved: true } : no('unknown', []);
  }

  // ---- Reading the program --------------------------------------------------------------------

  private read(node: AstNode): void {
    this.nodes.set(node.id, node);
    if (!Object.hasOwn(KINDS, node.kind)) this.unknown.add(node.id);
    for (const child of childrenOf(node)) this.places.set(child.node, { ...child, node });
    switch (node.kind) {
      case 'field':
        if (node.initial) this.sets(node.id, node.initial, node.id);
        break;
      case 'local':
        this.sets(node.id, node.value, node.id);
        break;
      case 'assign': {
        const variable = variableOf(node.target);
        if (variable) this.sets(variable, node.value, node.id);
        break;
      }
      case 'forEach':
      case 'eachTogether':
        this.loops.set(node.item.id, node);
        break;
      case 'call':
        if (node.callee.kind === 'story' && !PROCEDURES.has(node.callee.name))
          this.unknown.add(node.id);
        break;
      case 'functionCall':
        if (node.callee.kind === 'story' && !FUNCTIONS.has(node.callee.name))
          this.unknown.add(node.id);
        break;
      case 'listener':
        if (!findEvent(node.event)) this.unknown.add(node.id);
        break;
    }
  }

  private sets(variable: NodeId, value: Expression, block: NodeId): void {
    const known = this.setters.get(variable);
    if (known) known.push({ value, block });
    else this.setters.set(variable, [{ value, block }]);
  }

  // ---- What's typed -----------------------------------------------------------------------------

  /** Where the answer in `e` came from, or `null` if `e` isn't one just as it was typed. */
  private origins(e: Expression): Origins | null {
    switch (e.kind) {
      case 'functionCall':
        if (e.callee.kind === 'user') return null;
        if (isViewerQuestion(e.callee.name))
          return QUESTIONS[e.callee.name] === 'typed' ? new Set([e.id]) : null;
        return e.callee.name === RANDOM || NAMING.has(e.callee.name) ? null : this.stage;
      case 'variableRef':
      case 'fieldRef':
      case 'filmRef': {
        const variable = variableOf(e)!;
        if (this.isKey(variable)) return new Set([variable]);
        const known = this.typed.get(variable);
        if (!known) return null;
        // Kept straight from a question, it's a new answer whenever it's set again.
        return this.direct.has(variable) ? new Set([variable, ...known]) : known;
      }
      // Whether an answer is right says something about it, so it counts as one too.
      case 'compare':
      case 'logic':
        return together(this.origins(e.left), this.origins(e.right));
      case 'not':
        return this.origins(e.value);
      default:
        return null;
    }
  }

  private isKey(variable: NodeId): boolean {
    const node = this.nodes.get(variable);
    if (node?.kind !== 'parameter') return false;
    const owner = this.places.get(node)?.node;
    return owner?.kind === 'listener' && TYPING_EVENTS.has(owner.event);
  }

  private mark(variable: NodeId, origins: Iterable<NodeId>, because: NodeId): void {
    const known = this.typed.get(variable) ?? new Set<NodeId>();
    const size = this.typed.has(variable) ? known.size : -1;
    for (const o of origins) known.add(o);
    this.typed.set(variable, known);
    this.because.set(variable, (this.because.get(variable) ?? new Set()).add(because));
    if (known.size !== size) this.changed = true;
  }

  /** Everything that counts as typed, until there's no more to find. */
  private spread(): void {
    const regions = this.regions();
    const rounds = this.sceneRounds();
    do {
      this.changed = false;
      for (const [variable, setters] of this.setters)
        for (const { value, block } of setters) {
          const origins = this.origins(value);
          if (!origins) continue;
          if (!this.direct.has(variable)) {
            this.direct.add(variable);
            this.changed = true;
          }
          // Its own id is added as it's read, so only what a loop found is kept here.
          this.mark(variable, [], block);
        }
      for (const region of regions) this.spreadIn(region);
      for (const round of rounds) this.spreadRound(round);
      if (this.stage) this.spreadFromStage(this.stage);
    } while (this.changed);
  }

  /** A test of an answer that isn't a new one each time round can tell what was typed. */
  private spreadIn(region: Region): void {
    const isNew = this.newIn(region);
    for (const { node, origins } of this.tests(region.inside)) {
      if ([...origins].every(isNew)) continue;
      for (const n of region.inside) {
        if (n.kind === 'assign') {
          const variable = changedBy(n.target);
          if (variable) this.mark(variable, origins, node.id);
        }
        if (movesStage(n)) this.moved(origins);
      }
      if (!region.clock) continue;
      // What moves on the stage meanwhile is in with the rest: only the film's variables outlast the
      // scene, and all that it changes are marked.
      this.rounds.forEach(({ inside, together }) => {
        if (together && inside.has(node)) this.markFilm(inside, origins, node.id);
      });
    }
  }

  /** Every one of the film's variables that's changed in a scene. */
  private markFilm(inside: ReadonlySet<AstNode>, origins: Origins, because: NodeId): void {
    for (const n of inside) {
      const variable = n.kind === 'assign' && changedBy(n.target);
      if (variable && this.film.has(variable)) this.mark(variable, origins, because);
    }
  }

  private moved(origins: Origins): void {
    const size = this.stage?.size ?? -1;
    this.stage = new Set([...(this.stage ?? []), ...origins]);
    if (this.stage.size !== size) this.changed = true;
  }

  /** What the stage sets off by itself, such as a cat that reaches a coin, depends on it too. */
  private spreadFromStage(origins: Origins): void {
    for (const type of this.program.types)
      for (const listener of type.listeners) {
        if (isViewerEvent(listener.event) || ['sceneStart', 'timer'].includes(listener.event))
          continue;
        for (const n of this.reach(listener.body)) {
          if (n.kind !== 'assign') continue;
          const variable = changedBy(n.target);
          if (variable) this.mark(variable, origins, listener.id);
        }
      }
  }

  /** The answers in `nodes` that something is decided by, each with the block that decides. */
  private *tests(nodes: Iterable<AstNode>): Iterable<{ node: AstNode; origins: Origins }> {
    for (const node of nodes) {
      if (!isExpression(node)) continue;
      const at = this.places.get(node);
      if (!at) continue;
      const decides =
        at.node.kind === 'compare' ||
        at.node.kind === 'logic' ||
        at.node.kind === 'not' ||
        at.slot === 'condition';
      if (!decides) continue;
      const origins = this.origins(node);
      if (origins) yield { node: at.node, origins };
    }
  }

  // ---- What can run again ---------------------------------------------------------------------

  private regions(): Region[] {
    const regions: Region[] = [];
    const region = (
      body: readonly AstNode[],
      own: NodeId | null = null,
      byViewer = false,
    ): Region => {
      const inside = this.reach(body);
      return {
        inside,
        always: this.always(body, own),
        clock: !byViewer && [...inside].some((n) => takesTime(n) || leaves(n)),
      };
    };
    for (const node of this.nodes.values()) {
      if (node.kind === 'while') regions.push(region([node.condition, ...node.body]));
      else if (node.kind === 'count' || node.kind === 'forEach' || node.kind === 'eachTogether')
        regions.push(region(node.body));
      else if (node.kind === 'listener')
        regions.push(region([...node.params, ...node.body], null, isViewerEvent(node.event)));
      else if (node.kind === 'method' && this.reach(node.body).has(node))
        regions.push(region(node.body, node.id));
    }
    return regions;
  }

  /** Everything in `body`, and in the methods it calls, directly or through another. */
  private reach(body: readonly AstNode[]): Set<AstNode> {
    const seen = new Set<AstNode>();
    const go = (start: AstNode) =>
      walk(start, (n) => {
        if (seen.has(n)) return;
        seen.add(n);
        const method = this.methodOf(n);
        if (method && !seen.has(method)) go(method);
      });
    body.forEach(go);
    return seen;
  }

  private methodOf(n: AstNode): MethodDecl | null {
    if ((n.kind !== 'call' && n.kind !== 'functionCall') || n.callee.kind !== 'user') return null;
    const method = this.nodes.get(n.callee.method);
    return method?.kind === 'method' ? method : null;
  }

  /**
   * What in `body` runs every time: not what's in an "if" or an inner loop, nor anything after a
   * "return", a block that leaves the scene, or (`own`) the method calling itself again.
   */
  private always(body: readonly AstNode[], own: NodeId | null): Set<AstNode> {
    const found = new Set<AstNode>();
    const calling = new Set<NodeId>(own ? [own] : []);
    /** `false` when what follows might not run. */
    const all = (nodes: readonly AstNode[]): boolean => nodes.every(run);
    const run = (node: AstNode): boolean => {
      found.add(node);
      switch (node.kind) {
        case 'doInOrder':
          return all(node.body);
        case 'doTogether':
          // They run side by side, so one that stops could stop the others before they've begun.
          return this.goesOn(node, own) && node.body.map(run).every(Boolean);
        case 'if':
          return run(node.condition) && this.goesOn(node, own);
        case 'while':
          return this.goesOn(node, own);
        case 'count':
          return run(node.times) && this.goesOn(node, own);
        case 'forEach':
        case 'eachTogether':
          return run(node.items) && this.goesOn(node, own);
        case 'logic':
          // The second half may never be looked at.
          return run(node.left) && this.goesOn(node, own);
        case 'return':
          if (node.value) run(node.value);
          return false;
        case 'call':
        case 'functionCall': {
          if (!childrenOf(node).every((c) => run(c.node))) return false;
          if (node.callee.kind === 'story') return !LEAVING.has(node.callee.name);
          const method = this.methodOf(node);
          if (!method || calling.has(method.id)) return false;
          calling.add(method.id);
          // A "return" in it ends only that method, but it may leave the scene.
          all(method.body);
          calling.delete(method.id);
          return this.staysIn(method, own);
        }
        default:
          return childrenOf(node).every((c) => run(c.node));
      }
    };
    all(body);
    return found;
  }

  private goesOn(node: AstNode, own: NodeId | null): boolean {
    let on = true;
    walk(node, (n) => {
      if (n.kind === 'return') on = false;
    });
    return on && this.staysIn(node, own);
  }

  /** Nothing in `node` leaves the scene, or calls the method `own` again. */
  private staysIn(node: AstNode, own: NodeId | null): boolean {
    for (const n of this.reach([node])) {
      if (leaves(n)) return false;
      if (own && this.methodOf(n)?.id === own) return false;
    }
    return true;
  }

  /** The answers that are new ones each time round `region`: a test of one tells nothing more. */
  private newIn(region: Region): (origin: NodeId) => boolean {
    const found = new Set<NodeId>();
    const isNew = (origin: NodeId): boolean => {
      const node = this.nodes.get(origin);
      // A question asked there and then, or the key just pressed.
      if (node?.kind === 'functionCall') return region.inside.has(node);
      if (node?.kind === 'parameter') return region.always.has(node);
      return found.has(origin);
    };
    const isSetAgain = (variable: NodeId): boolean => {
      let asked = false;
      for (const { value, block } of this.setters.get(variable) ?? []) {
        const setting = this.nodes.get(block)!;
        if (!region.inside.has(setting)) continue;
        const from = this.origins(value);
        if (from ? ![...from].every(isNew) : !this.isFixed(value)) return false;
        if (from && region.always.has(setting)) asked = true;
      }
      return asked;
    };
    grow(found, this.direct, isSetAgain);
    return isNew;
  }

  // ---- Scenes that come back --------------------------------------------------------------------

  private readonly rounds: {
    readonly type: TypeDecl;
    readonly inside: ReadonlySet<AstNode>;
    readonly next: Set<number>;
    /** Whether anything in it can run beside something else. */
    readonly together: boolean;
  }[] = [];

  /** The scenes that the film can come back to, as their places in the running order. */
  private sceneRounds(): number[] {
    this.scenes.forEach(({ type: id, method }, i) => {
      const type = this.nodes.get(id);
      if (type?.kind !== 'type' || !type.methods.some((m) => m.id === method)) {
        // Not a scene this program has: `unknown`, as what it does can't be read.
        this.unknown.add(id);
        return;
      }
      const inside = this.reach([...type.fields, ...type.methods, ...type.listeners]);
      const next = new Set<number>(i + 1 < this.scenes.length ? [i + 1] : []);
      for (const n of inside) {
        if (n.kind !== 'call' || n.callee.kind !== 'story' || !GOING.has(n.callee.name)) continue;
        const to = n.args.scene;
        this.scenes.forEach((s, at) => {
          if (to?.kind !== 'text' || to.value === s.scene) next.add(at);
        });
      }
      this.rounds[i] = { type, inside, next, together: [...inside].some(isBeside) };
    });
    return this.scenes.flatMap((_, i) => (this.rounds[i] && this.comesBack(i, null) ? [i] : []));
  }

  /** Whether the film can go from scene `from` back to it, without `except`. */
  private comesBack(from: number, except: number | null): boolean {
    return this.after(from, except).has(from);
  }

  private after(from: number, except: number | null = null): Set<number> {
    const seen = new Set<number>();
    const go = (i: number) => {
      for (const n of this.rounds[i]?.next ?? [])
        if (n !== except && !seen.has(n)) {
          seen.add(n);
          go(n);
        }
    };
    go(from);
    return seen;
  }

  /**
   * As `spreadIn`, for a scene that comes back. Only the film's variables outlast a scene, so only
   * they can carry an answer round, or a count.
   */
  private spreadRound(at: number): void {
    const { inside } = this.rounds[at]!;
    // Every scene on the way round.
    const round = [...this.after(at)].filter((i) => this.rounds[i] && this.after(i).has(at));
    const known = new Map<string, boolean>();
    for (const { node, origins } of this.tests(inside)) {
      if ([...origins].every((o) => this.isNewScene(o, node, at, round, known))) continue;
      for (const i of round) this.markFilm(this.rounds[i]!.inside, origins, node.id);
    }
  }

  /** Whether the answer from `origin`, tested at `test` in scene `at`, is new on every way round. */
  private isNewScene(
    origin: NodeId,
    test: AstNode,
    at: number,
    round: readonly number[],
    known: Map<string, boolean>,
  ): boolean {
    const key = `${origin} ${test.id}`;
    const before = known.get(key);
    if (before !== undefined) return before;
    // One that goes round to itself is never new.
    known.set(key, false);
    const isNew = this.findNewScene(origin, test, at, round, known);
    known.set(key, isNew);
    return isNew;
  }

  private findNewScene(
    origin: NodeId,
    test: AstNode,
    at: number,
    round: readonly number[],
    known: Map<string, boolean>,
  ): boolean {
    const node = this.nodes.get(origin);
    if (!node) return false;
    if (node.kind === 'functionCall' || node.kind === 'parameter') return true;
    const outlasts = this.film.has(origin);
    const asking: AstNode[] = [];
    for (const { value, block } of this.setters.get(origin) ?? []) {
      const setting = this.nodes.get(block)!;
      const from = this.origins(value);
      if (!from) {
        if (outlasts && !this.isFixed(value)) return false;
        continue;
      }
      if (![...from].every((o) => this.isNewScene(o, setting, at, round, known))) return false;
      asking.push(setting);
    }
    // One that belongs to the scene begins again with it.
    if (!outlasts) return true;
    return asking.some((setting) => {
      if (this.asksFirst(at, setting, test)) return true;
      return round.some((i) => i !== at && !this.comesBack(at, i) && this.asksFirst(i, setting));
    });
  }

  /** Whether scene `at` always runs `setting`, before `test` or else before it can end. */
  private asksFirst(at: number, setting: AstNode, test: AstNode | null = null): boolean {
    const { type } = this.rounds[at]!;
    const main = type.methods.find((m) => m.id === this.scenes[at]!.method);
    if (!main) return false;
    const ran = [...this.always(main.body, main.id)];
    const asked = ran.indexOf(setting);
    if (asked === -1) return false;
    // Code that an event sets off might run before the question.
    const byEvent = this.reach([...type.listeners, ...type.fields]);
    const follows = (node: AstNode) =>
      !byEvent.has(node) &&
      ran.slice(asked + 1).some((n) => this.reach([n]).has(node)) &&
      ran.slice(0, asked).every((n) => {
        const inside = this.reach([n]);
        // Something that holds both has to run them in turn, not side by side.
        return !inside.has(node) || (inside.has(setting) && n.kind !== 'doTogether');
      });
    return test ? follows(test) : [...this.rounds[at]!.inside].filter(leaves).every(follows);
  }

  // ---- What's fixed -----------------------------------------------------------------------------

  /** Whether the maker wrote `e`, or it's worked out only from what they wrote and from chance. */
  private isFixed(e: Expression): boolean {
    const fixed = (x: Expression | undefined) => x !== undefined && this.isFixed(x);
    switch (e.kind) {
      case 'number':
      case 'wholeNumber':
      case 'boolean':
      case 'text':
      case 'enum':
        return true;
      case 'arithmetic':
        return fixed(e.left) && fixed(e.right);
      case 'randomNumber':
        return fixed(e.from) && fixed(e.to);
      case 'functionCall':
        return (
          e.callee.kind === 'story' &&
          e.callee.name === RANDOM &&
          fixed(e.args.a) &&
          fixed(e.args.b)
        );
      // The list is written there and then: a second name for one could change it.
      case 'arrayItem':
        return e.array.kind === 'arrayOf' && e.array.items.every(fixed) && fixed(e.index);
      case 'randomItem':
        return e.list.kind === 'arrayOf' && e.list.items.every(fixed);
      case 'variableRef':
      case 'fieldRef':
      case 'filmRef':
        return this.fixed.has(variableOf(e)!);
      default:
        return false;
    }
  }

  /** Those with only fixed values. One that's set from itself counts something, as a score does. */
  private findFixed(): void {
    grow(this.fixed, [...this.setters.keys(), ...this.loops.keys()], (variable) => {
      const loop = this.loops.get(variable);
      if (loop)
        return loop.items.kind === 'arrayOf' && loop.items.items.every((x) => this.isFixed(x));
      return this.setters.get(variable)!.every((s) => this.isFixed(s.value));
    });
  }

  // ---- What's done with it ----------------------------------------------------------------------

  /** Each block that does more with an answer than keep it, test it or say it. */
  private otherUses(): Set<NodeId> {
    const found = new Set<NodeId>();
    for (const node of this.nodes.values()) {
      if (!isExpression(node) || !isRead(node, this.places.get(node))) continue;
      if (node.kind === 'compare' || node.kind === 'logic' || node.kind === 'not') continue;
      if (!this.origins(node)) continue;
      const other = this.otherUse(node);
      if (other) found.add(this.blockOf(other));
    }
    // Kept beside something that isn't an answer, and isn't fixed.
    for (const variable of this.direct)
      for (const { value, block } of this.setters.get(variable) ?? [])
        if (!this.origins(value) && !this.isFixed(value) && !this.typedByLoop(variable))
          found.add(block);
    return found;
  }

  /** Changed as an answer was looked for, so what sets it needn't be fixed. */
  private typedByLoop(variable: NodeId): boolean {
    return (this.typed.get(variable)?.size ?? 0) > 0;
  }

  /** What `answer` is used in, if that's more than keeping, testing or saying it. */
  private otherUse(answer: Expression): AstNode | null {
    let node: AstNode = answer;
    for (;;) {
      const at = this.places.get(node);
      if (!at) return node;
      const within = at.node;
      if (within.kind === 'compare') {
        const other = at.slot === 'left' ? within.right : within.left;
        if (!this.origins(other) && !this.isFixed(other)) return within;
        node = within;
      } else if (within.kind === 'logic' || within.kind === 'not') node = within;
      else if (within.kind === 'join') return this.isSaid(within) ? null : within;
      else if (at.slot === 'condition') return null;
      else if (this.isSaid(node)) return null;
      else if (at.slot === 'value' && this.keeps(within) !== null) return null;
      else if (within.kind === 'field') return null;
      else return within;
    }
  }

  /** The variable that `node` puts a value in, if it's a plain one. */
  private keeps(node: AstNode): NodeId | null {
    if (node.kind === 'local') return node.id;
    return node.kind === 'assign' ? variableOf(node.target) : null;
  }

  /** Whether `node` is in the words that somebody says or thinks, or that a question asks. */
  private isSaid(node: AstNode): boolean {
    let at = this.places.get(node);
    while (at?.node.kind === 'join') at = this.places.get(at.node);
    if (!at || at.slot !== 'args') return false;
    const call = at.node;
    if (call.kind === 'call')
      return call.callee.kind === 'story' && SPEAKING.has(call.callee.name) && at.key === 'text';
    return (
      call.kind === 'functionCall' &&
      call.callee.kind === 'story' &&
      isViewerQuestion(call.callee.name) &&
      at.key === 'message'
    );
  }

  /**
   * What an answer is tested against, and all that's worked out from: it can end up the same as the
   * answer. Each has the tests that make it so. Any other use of one goes in `elsewhere`.
   */
  private tested(elsewhere: Set<NodeId>): Map<NodeId, Set<NodeId>> {
    const tested = new Map<NodeId, Set<NodeId>>();
    const from = (e: AstNode, test: NodeId) =>
      walk(e, (n) => {
        const variable = isExpression(n) ? variableOf(n) : null;
        if (!variable || tested.get(variable)?.has(test)) return;
        tested.set(variable, (tested.get(variable) ?? new Set()).add(test));
        for (const { value } of this.setters.get(variable) ?? []) from(value, test);
        const loop = this.loops.get(variable);
        if (loop) from(loop.items, test);
      });
    for (const node of this.nodes.values()) {
      if (node.kind !== 'compare') continue;
      const left = this.origins(node.left);
      const right = this.origins(node.right);
      if (left && !right) from(node.right, this.blockOf(node));
      if (right && !left) from(node.left, this.blockOf(node));
    }
    for (const node of this.nodes.values()) {
      if (!isExpression(node) || !isRead(node, this.places.get(node))) continue;
      const variable = variableOf(node);
      // One that holds an answer too has been looked at already, and more strictly.
      if (!variable || !tested.has(variable) || this.typed.has(variable)) continue;
      const other = this.otherUseOfTested(node, tested);
      if (other) elsewhere.add(this.blockOf(other));
    }
    return tested;
  }

  private otherUseOfTested(ref: Expression, tested: ReadonlyMap<NodeId, unknown>): AstNode | null {
    const plain = (e: Expression) => this.origins(e) !== null || this.isFixed(e);
    let node: AstNode = ref;
    for (;;) {
      if (this.isSaid(node)) return null;
      const at = this.places.get(node);
      if (!at) return node;
      const within = at.node;
      switch (within.kind) {
        case 'arithmetic':
        case 'randomNumber':
        case 'randomItem':
        case 'arrayItem':
        case 'arrayOf':
          node = within;
          continue;
        case 'functionCall':
          if (within.callee.kind !== 'story' || within.callee.name !== RANDOM) return within;
          node = within;
          continue;
        case 'compare':
          return plain(within.left) && plain(within.right) ? null : within;
        case 'forEach':
        case 'eachTogether':
          return at.slot === 'items' && tested.has(within.item.id) ? null : within;
        case 'field':
          return tested.has(within.id) ? null : within;
        default: {
          const kept = at.slot === 'value' ? this.keeps(within) : null;
          return kept && tested.has(kept) ? null : within;
        }
      }
    }
  }

  /** The block to show the maker: the statement that `node` is in, or what it's declared in. */
  private blockOf(node: AstNode): NodeId {
    let at: AstNode = node;
    while (isExpression(at)) {
      const place = this.places.get(at);
      if (!place) break;
      at = place.node;
    }
    return at.id;
  }
}

const EXPRESSIONS: ReadonlySet<string> = new Set(EXPRESSION_KINDS);
const isExpression = (node: AstNode): node is Expression => EXPRESSIONS.has(node.kind);

// ---- Small questions about one node -------------------------------------------------------------

/** The variable that `e` is, whichever kind. */
function variableOf(e: Expression): NodeId | null {
  if (e.kind === 'variableRef') return e.variable;
  return e.kind === 'fieldRef' || e.kind === 'filmRef' ? e.field : null;
}

/** The variable that setting `target` changes: a place in a list changes the whole list. */
function changedBy(target: Expression): NodeId | null {
  return target.kind === 'arrayItem' ? changedBy(target.array) : variableOf(target);
}

/** Whether `e` is read where it is, rather than set. */
const isRead = (e: Expression, at: Place | undefined): boolean =>
  !(at?.node.kind === 'assign' && at.slot === 'target' && variableOf(e) !== null);

const leaves = (n: AstNode): boolean =>
  n.kind === 'call' && n.callee.kind === 'story' && LEAVING.has(n.callee.name);

/** Whether `n` is one of the stage's blocks but say or think. */
const movesStage = (n: AstNode): boolean =>
  n.kind === 'call' && n.callee.kind === 'story' && !SPEAKING.has(n.callee.name);

/** Whether `n` can take time: any of the stage's blocks, or waiting for the viewer's answer. */
const takesTime = (n: AstNode): boolean =>
  (n.kind === 'call' && n.callee.kind === 'story') ||
  (n.kind === 'functionCall' && n.callee.kind === 'story' && isViewerQuestion(n.callee.name));

/** Whether `n` lets things run side by side. An event's code runs beside everything else. */
const isBeside = (n: AstNode): boolean =>
  n.kind === 'doTogether' || n.kind === 'eachTogether' || n.kind === 'listener';

/** Adds each of `from` that `belongs`, until there are no more: adding one can let in another. */
function grow(
  into: Set<NodeId>,
  from: Iterable<NodeId>,
  belongs: (variable: NodeId) => boolean,
): void {
  const left = new Set(from);
  for (let size = -1; size !== into.size;) {
    size = into.size;
    for (const variable of left)
      if (belongs(variable)) {
        into.add(variable);
        left.delete(variable);
      }
  }
}

function together(a: Origins | null, b: Origins | null): Origins | null {
  return a && b ? new Set([...a, ...b]) : (a ?? b);
}

/** All the words that `e` can be, if they're written in it, or `null`. */
function writtenWords(e: Expression): readonly string[] | null {
  if (e.kind === 'text') return [e.value];
  if (
    e.kind !== 'functionCall' ||
    e.callee.kind !== 'story' ||
    e.callee.name !== 'getChoiceFromUser' ||
    e.args.choices?.kind !== 'arrayOf'
  )
    return null;
  const words: string[] = [];
  for (const item of e.args.choices.items) {
    if (item.kind !== 'text') return null;
    words.push(item.value);
  }
  // Nobody answered.
  return [...words, ''];
}
