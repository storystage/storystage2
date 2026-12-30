/**
 * Plays a film with no screen, as StoryStage's own check and export do: how long each frame lasts,
 * what the automatic check says of it, and for an interactive film, whether each thing the viewer
 * can do really does what the storyboard says.
 */
import { indexProgram, type NodeId } from '@storystage/ast';
import { checkFilm, traceScene } from '@storystage/check';
import { measure, type RuntimeWorker, type Timeline } from '@storystage/playback';
import type { Production, SceneId } from '@storystage/production';
import { inMemoryPorts, serve } from '@storystage/runtime';

import type { ModelSource } from '@storystage/stage/babylon';
import { BabylonStage } from '@storystage/stage/babylon';
import { headlessEngine, quietEngine } from '@storystage/stage/headless';
import {
  STORY_LIBRARY,
  StageError,
  type ObjectId,
  type StageCommand,
  type StageEvent,
} from '@storystage/story-api';
import { SETTLE } from './code.ts';
import type { Catalogue } from './catalogue.ts';
import { frameOf } from './film.ts';
import { objectName, type ViewerPlan } from './plan.ts';

const SECOND = 1_000_000;

function player(): RuntimeWorker {
  const { main, worker } = inMemoryPorts();
  serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
  return { port: main, terminate: () => undefined };
}
/** Babylon and the browser parts it looks for say a lot that means nothing here. */
async function quietly<T>(work: () => Promise<T>): Promise<T> {
  const { warn, error, log, info } = console;
  quietEngine();
  console.warn = console.error = console.log = console.info = () => undefined;
  try {
    return await work();
  } finally {
    Object.assign(console, { warn, error, log, info });
  }
}

/** A walk that isn't as long as its way: how long it was given, and how long it should take. */
interface Mistimed {
  readonly object: string;
  /** Which scene the stage had, counted from the first it opened, and seconds into it. */
  readonly scene: number;
  readonly at: number;
  readonly given: number;
  readonly own: number;
}

/**
 * A stage that remembers, in its own words, why it last refused a block, and which walks were
 * given the wrong time.
 */
function telling(models: ModelSource): {
  stage: BabylonStage;
  why: () => string;
  mistimed: Mistimed[];
} {
  const mistimed: Mistimed[] = [];
  let scene = -1;
  /** Hands the stage its commands, and asks how long each walk should take just before it has it. */
  const timed = (commands: readonly StageCommand[]) => {
    let from = 0;
    commands.forEach((c, i) => {
      if (c.kind !== 'walk' && c.kind !== 'enter') return;
      real.schedule(commands.slice(from, i));
      from = i;
      const own = real.answer({ kind: 'naturalDuration', action: c, at: c.start }).value as number;
      if (Math.max(c.duration, own) > 1.3 * Math.min(c.duration, own) + 0.2 * SECOND)
        mistimed.push({
          object: c.object,
          scene,
          at: c.start / SECOND,
          given: c.duration / SECOND,
          own: own / SECOND,
        });
    });
    real.schedule(commands.slice(from));
  };
  const real = new BabylonStage(headlessEngine(), { models });
  let last = '';
  const stage = new Proxy(real, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name, target);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]): unknown => {
        const note = (e: unknown): never => {
          if (e instanceof StageError) last = ` (${e.message})`;
          throw e;
        };
        try {
          if (name === 'load') scene++;
          if (name === 'schedule') return timed(args[0] as readonly StageCommand[]);
          const made = (value as (...a: unknown[]) => unknown).apply(target, args);
          return made instanceof Promise ? made.catch(note) : made;
        } catch (e) {
          return note(e);
        }
      };
    },
  });
  return { stage, why: () => last, mistimed };
}

/** Which block it was: "in frame 1.2, juno's walkTo". */
function blockAt(p: Production, node: NodeId | null | undefined, frame: string | null): string {
  const at = node && indexProgram(p.program).get(node)?.node;
  const where = frame
    ? `in frame ${frame}`
    : 'before the first frame, perhaps in how a scene is set up';
  if (!at || at.kind !== 'call') return where;
  const t = at.target as { kind: string; field?: string; target?: { field?: string } } | null;
  const id = t?.kind === 'functionCall' ? t.target?.field : t?.field;
  const field = id && indexProgram(p.program).get(id as NodeId)?.node;
  const who = field && 'name' in field ? String(field.name) : 'the scene or camera';
  const values = Object.values(at.args).map((v) =>
    'value' in v ? String(v.value) : v.kind === 'fieldRef' ? nameOf(p, v.field) : v.kind,
  );
  return `${where}, at ${who}'s ${at.callee.kind === 'story' ? at.callee.name : 'method'}(${values.join(', ')})`;
}
const nameOf = (p: Production, field: NodeId): string => {
  const n = indexProgram(p.program).get(field)?.node;
  return n && 'name' in n ? String(n.name) : '?';
};

export interface PlayedFrame {
  /** Seconds from the start of the film. */
  readonly start: number;
  readonly seconds: number;
  /** When it starts to fade to black, if it does, in seconds from its own start. */
  readonly fades?: number;
}
export interface Played {
  readonly seconds: number;
  readonly frames: ReadonlyMap<string, PlayedFrame>;
  /**
   * What to fix and what to look at, by frame, in the automatic check's words. `left`: it says
   * somebody seen in the frame is out of sight when it ends.
   */
  readonly checks: ReadonlyMap<
    string,
    readonly { readonly fix: boolean; readonly words: string; readonly left?: boolean }[]
  >;
  /** Why it stopped, if it did. */
  readonly stopped?: string;
}

/** Plays `p` right through and checks it. `names` are the plan's names of the frames in it. */
export async function playFilm(
  p: Production,
  names: readonly string[],
  models: ModelSource,
  c: Catalogue,
): Promise<Played> {
  const shelf = c.sounds.map((s) => ({ id: s.id, length: s.length }));
  return quietly(async () => {
    const { stage, why, mistimed } = telling(models);
    let line: Timeline;
    try {
      line = await measure({ production: p, stage, port: player().port, seed: 1, shelf });
      // StoryStage's own fault, not the film's: no block to look at.
      if (line.end.kind === 'error' && line.end.cause !== undefined) throw line.end.cause;
    } finally {
      stage.dispose();
    }
    const index = indexProgram(p.program);
    const called = (id: NodeId) => {
      const n = index.get(id)?.node;
      return n?.kind === 'call' && n.callee.kind === 'story' ? n.callee.name : null;
    };
    const frames = new Map<string, PlayedFrame>();
    for (const s of line.scenes) {
      const own = p.frames.filter((f) => f.scene === s.scene).sort((a, b) => a.order - b.order);
      const starts = own.flatMap((f) => {
        const at = line.blocks
          .filter((b) => b.scene === s.scene && f.links.includes(b.node))
          .map((b) => b.at);
        return at.length ? [{ id: f.id as string, at: Math.min(...at) }] : [];
      });
      starts.forEach((f, i) => {
        const name = names.find((n) => frameOf(n) === f.id)!;
        const until = starts[i + 1]?.at ?? s.start + s.length;
        const fade = line.blocks.find(
          (b) =>
            b.scene === s.scene && b.at >= f.at && b.at < until && called(b.node) === 'fadeToBlack',
        );
        frames.set(name, {
          start: f.at / SECOND,
          seconds: (until - f.at) / SECOND,
          ...(fade ? { fades: (fade.at - f.at) / SECOND } : {}),
        });
      });
    }
    // The check is for whoever acts. A lamp is seen by its light alone, scenery needn't match its
    // drawing, and a wide shot may well be close to a building. It pairs drawings with objects by
    // their model, so of two of the same (wings, trees) it can't say which is which.
    const items = new Map(c.items.map((i) => [i.id, i]));
    const actors = new Map(
      p.scenes.map((s) => {
        const models = s.setup.objects.map((o) => String(o.model));
        const own = s.setup.objects.filter((o) => {
          const model = String(o.model);
          const item = items.get(model);
          return (
            !!item &&
            item.class !== 'Light' &&
            item.class !== 'Prop' &&
            !o.vehicle &&
            models.filter((m) => m === model).length === 1
          );
        });
        return [
          s.id as string,
          {
            objects: new Set(own.map((o) => o.id as string)),
            models: new Set(own.map((o) => String(o.model))),
          },
        ];
      }),
    );
    const sketched = new Map(p.frames.flatMap((f) => f.sketches.map((k) => [k.id as string, k])));
    const beside = (frame: string, i: { id: string; sketch?: string | undefined }) => {
      const own = actors.get(p.frames.find((f) => f.id === frame)!.scene as string)!;
      if (i.id.startsWith('extra:')) return !own.objects.has(i.id.slice('extra:'.length));
      return [...i.id.split(':'), i.sketch ?? ''].some(
        (part) => sketched.has(part) && !own.models.has(String(sketched.get(part)!.item)),
      );
    };
    const second = new BabylonStage(headlessEngine(), { models });
    const checks = new Map<string, { fix: boolean; words: string; left?: boolean }[]>();
    try {
      const results = await checkFilm({ production: p, stage: second, startWorker: player, shelf });
      for (const [id, r] of results) {
        const name = names.find((n) => frameOf(n) === id);
        if (name)
          checks.set(
            name,
            r.items
              .filter((i) => i.outcome !== 'passed' && !beside(id, i))
              .map((i) => ({
                fix: i.outcome === 'flag',
                words: i.words,
                ...(i.kind === 'offCamera' ? { left: true } : {}),
              })),
          );
      }
    } finally {
      second.dispose();
    }
    for (const w of mistimed) {
      const at = (line.scenes[w.scene]?.start ?? 0) / SECOND + w.at;
      const own = [...frames].filter(([, f]) => f.start <= at + 0.001).at(-1)?.[0];
      if (!own) continue;
      checks.set(own, [
        ...(checks.get(own) ?? []),
        {
          fix: true,
          words: `${w.object} walks for ${w.given.toFixed(1)} seconds, and that way takes ${w.own.toFixed(1)}. Start the walk a moment after the cut, with s.at(${SETTLE}, …).`,
        },
      ]);
    }
    const { end } = line;
    const stoppedAt = line.scenes.at(-1) && line.length;
    return {
      seconds: line.length / SECOND,
      frames,
      checks,
      ...(end.kind === 'error'
        ? {
            stopped: `${end.words} It was ${blockAt(
              p,
              end.error.node,
              [...frames]
                .filter(([, f]) => f.start * SECOND <= (stoppedAt ?? 0) + 1)
                .sort(([, a], [, b]) => b.start - a.start)[0]?.[0] ?? null,
            )}${why()}.`,
          }
        : end.kind === 'fault'
          ? { stopped: end.message }
          : end.kind === 'cap'
            ? { stopped: 'It is still going after ten minutes, the longest a film can be.' }
            : {}),
    };
  });
}

const eventOf = (v: ViewerPlan, at: number): StageEvent[] => {
  const e = v.event;
  if ('click' in e)
    return e.click.map((o, i) => ({
      kind: 'click',
      object: objectName(o) as ObjectId,
      x: 0.5,
      y: 0.5,
      at: at + i * SECOND,
    }));
  return [{ kind: 'key', key: 'arrow' in e ? e.arrow : e.key, at }];
};

/** The blocks a listener's code begins with, for telling whether it ran. */
function blocksOf(
  p: Production,
  scene: SceneId,
  v: ViewerPlan,
): { first: Set<NodeId>; goes: Set<NodeId> } {
  const index = indexProgram(p.program);
  const method = p.scenes.find((s) => s.id === scene)!.method;
  const type = index.get(index.get(method)!.parent!)!.node;
  const [first, goes] = [new Set<NodeId>(), new Set<NodeId>()];
  if (type.kind !== 'type') return { first, goes };
  for (const l of type.listeners) {
    const [head] = l.body;
    if (head?.kind !== 'comment' || !head.text.endsWith(`The viewer: ${v.does}`)) continue;
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      const node = n as { id?: NodeId; kind?: string; callee?: { name?: string } };
      if (node.kind === 'call' && node.id) {
        first.add(node.id);
        if (node.callee?.name === 'goToScene') goes.add(node.id);
      }
      Object.values(n).forEach(walk);
    };
    l.body.forEach(walk);
  }
  return { first, goes };
}

/** Does what the viewer would, for real, and says what didn't work. */
export async function tryChoice(
  p: Production,
  scene: SceneId,
  v: ViewerPlan,
  after: number,
  models: ModelSource,
  c: Catalogue,
): Promise<string[]> {
  return quietly(async () => {
    const stage = new BabylonStage(headlessEngine(), { models });
    try {
      const shelf = c.sounds.map((s) => ({ id: s.id, length: s.length }));
      const run = await traceScene({
        production: p,
        stage,
        startWorker: player,
        shelf,
        scene,
        events: eventOf(v, Math.round(after * SECOND)),
      });
      const { first, goes } = blocksOf(p, scene, v);
      const ran = new Set(run.blocks.map((b) => b.node));
      const problems: string[] = [];
      if (run.error) problems.push(`it stopped the film: ${run.error.words}`);
      if (![...first].some((b) => ran.has(b))) problems.push('nothing happened.');
      else if (v.kind === 'choice' && !run.error && ![...goes].some((b) => ran.has(b)))
        problems.push(`it never went on to the scene ${v.goes}.`);
      return problems;
    } finally {
      stage.dispose();
    }
  });
}
