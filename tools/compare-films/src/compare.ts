/**
 * What's different between one film in two versions of StoryStage. Each difference is a line in
 * plain words, with the time in the film to look at. It says what changed, never whether it
 * should have: a person looks at each.
 */
import {
  ACROSS,
  A_SECOND,
  DOWN,
  EACH,
  GRID,
  type FilmRun,
  type Line,
  type ScenePlaces,
} from '../page/run.ts';

/** Smaller differences than these aren't told: nobody could see them. */
export const LIMITS = {
  /** A block's average colour, of 255. */
  colour: 4,
  metres: 0.01,
  degrees: 1,
  /** A share of its size. */
  size: 0.01,
} as const;

export interface Difference {
  readonly kind:
    'opens' | 'timing' | 'missing' | 'places' | 'words' | 'sounds' | 'check' | 'pictures';
  readonly words: string;
  /** For the pictures: the first and last drawn, and the one that differs most. */
  readonly frames?: { readonly from: number; readonly to: number; readonly most: number };
}

export interface Comparison {
  readonly differences: readonly Difference[];
  /** Pictures whose every pixel is the same, of all of them. */
  readonly same: number;
  readonly pictures: number;
  /**
   * Something went wrong in either version, or it drew nothing, so finding no difference would
   * prove nothing.
   */
  readonly failed: boolean;
}

const seconds = (us: number) => `${(us / 1e6).toFixed(2)} s`;
const atFrame = (frame: number) => `${(frame / A_SECOND).toFixed(1)} s`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface Ran {
  /** Which block, and which time it ran: a loop runs one again and again. */
  readonly key: string;
  readonly scene: string;
  /** From its own scene's start: one late scene mustn't make every later block late. */
  readonly in: number;
}

function ranIn(run: FilmRun): readonly Ran[] {
  const times = new Map<string, number>();
  return run.blocks.map(({ scene, node, at }) => {
    const nth = (times.get(`${scene} ${node}`) ?? 0) + 1;
    times.set(`${scene} ${node}`, nth);
    const from = run.scenes.findLast((s) => s.scene === scene && s.start <= at)?.start ?? 0;
    return { key: `${scene} ${node} ${nth}`, scene, in: at - from };
  });
}

/** Blocks that no longer run, are new, run in another order or start at another time. */
function blocks(a: FilmRun, b: FilmRun): string[] {
  const [was, now] = [ranIn(a), ranIn(b)];
  const [old, later] = [was, now].map((ran) => new Map(ran.map((r) => [r.key, r])));
  const where = (r: Ran) => {
    const { scenes } = a.scenes.some((s) => s.scene === r.scene) ? a : b;
    return `in scene ${scenes.findIndex((s) => s.scene === r.scene) + 1} at ${seconds(r.in)}`;
  };
  const found: string[] = [];
  const gone = was.filter((r) => !later!.has(r.key));
  const added = now.filter((r) => !old!.has(r.key));
  if (gone.length > 0)
    found.push(
      `${plural(gone.length, 'block no longer runs', 'blocks no longer run')}. The first was ${where(gone[0]!)}.`,
    );
  if (added.length > 0)
    found.push(
      `${plural(added.length, 'block is new', 'blocks are new')}. The first is ${where(added[0]!)}.`,
    );
  const kept = was.filter((r) => later!.has(r.key));
  const order = now.filter((r) => old!.has(r.key));
  const swapped = kept.find((r, i) => order[i]!.key !== r.key);
  if (swapped) found.push(`Blocks run in another order, from the one ${where(swapped)}.`);
  const moved = kept
    .map((r) => ({ ...r, by: later!.get(r.key)!.in - r.in }))
    .filter(({ by }) => by !== 0);
  if (moved.length > 0) {
    const most = moved.reduce((x, y) => (Math.abs(y.by) > Math.abs(x.by) ? y : x));
    found.push(
      `${plural(moved.length, 'block starts', 'blocks start')} at another time. The most: ${seconds(Math.abs(most.by))} ${most.by > 0 ? 'later' : 'sooner'}, ${where(most)}.`,
    );
  }
  return found;
}

function timing(a: FilmRun, b: FilmRun): Difference[] {
  const found: Difference[] = [];
  const say = (words: string) => found.push({ kind: 'timing', words });
  if (a.length !== b.length)
    say(`The film lasts ${seconds(b.length)}. It was ${seconds(a.length)}.`);
  if (a.end !== b.end) say(`The film’s end is “${b.end}”. It was “${a.end}”.`);
  if (a.scenes.map((s) => s.scene).join() !== b.scenes.map((s) => s.scene).join())
    say(`The scenes played are ${b.scenes.length}, not the same ${a.scenes.length}.`);
  a.scenes.forEach((was, i) => {
    const now = b.scenes[i];
    if (now?.scene !== was.scene) return;
    if (now.length !== was.length)
      say(`Scene ${i + 1} lasts ${seconds(now.length)}. It was ${seconds(was.length)}.`);
    else if (now.own !== was.own)
      say(`Scene ${i + 1}’s blocks take ${seconds(now.own)}. They took ${seconds(was.own)}.`);
  });
  blocks(a, b).forEach(say);
  return found;
}

/** How far apart two directions are, in degrees, from their quaternions. */
function turned(a: readonly number[], b: readonly number[]): number {
  const dot = Math.abs(a[3]! * b[3]! + a[4]! * b[4]! + a[5]! * b[5]! + a[6]! * b[6]!);
  const long = Math.hypot(...a.slice(3, 7)) * Math.hypot(...b.slice(3, 7));
  return long === 0 ? 0 : (Math.acos(Math.min(1, dot / long)) * 360) / Math.PI;
}

function placesOf(scene: number, a: ScenePlaces, b: ScenePlaces): Difference[] {
  const found: Difference[] = [];
  const say = (words: string) => found.push({ kind: 'places', words: `Scene ${scene}: ${words}` });
  for (const name of new Set([...Object.keys(a.things), ...Object.keys(b.things)])) {
    const [was, now] = [a.things[name], b.things[name]];
    if (!was || !now) {
      say(`${name} is only in the ${was ? 'earlier' : 'later'} version.`);
      continue;
    }
    const steps = Math.min(was.length, now.length) / EACH;
    const apart = { metres: 0, degrees: 0, size: 0 };
    const when = { metres: 0, degrees: 0, size: 0 };
    let shows = -1;
    let lost = -1;
    for (let i = 0; i < steps; i++) {
      const [p, q] = [was.slice(i * EACH, (i + 1) * EACH), now.slice(i * EACH, (i + 1) * EACH)];
      // Nothing is ever more than NaN, so it would pass for no difference below.
      if (![...p, ...q].every(Number.isFinite)) {
        if (lost < 0) lost = a.times[i]!;
        continue;
      }
      const by = {
        metres: Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!),
        degrees: turned(p, q),
        size: Math.max(
          ...[7, 8, 9].map((k) => Math.abs(p[k]! - q[k]!) / Math.max(1e-6, Math.abs(p[k]!))),
        ),
      };
      for (const k of ['metres', 'degrees', 'size'] as const)
        if (by[k] > apart[k]) [apart[k], when[k]] = [by[k], a.times[i]!];
      if (shows < 0 && p[10] !== q[10]) shows = a.times[i]!;
    }
    const parts = [
      apart.metres > LIMITS.metres &&
        `up to ${apart.metres.toFixed(2)} m away, at ${seconds(when.metres)}`,
      apart.degrees > LIMITS.degrees &&
        `turned up to ${Math.round(apart.degrees)}° away, at ${seconds(when.degrees)}`,
      apart.size > LIMITS.size &&
        `up to ${Math.round(apart.size * 100)}% another size, at ${seconds(when.size)}`,
      lost >= 0 && `at a place that isn’t a number, from ${seconds(lost)}`,
      shows >= 0 && `showing in one version and not the other, from ${seconds(shows)}`,
    ].filter((part) => part !== false);
    if (parts.length > 0) say(`${name} is ${parts.join('; ')}.`);
  }
  const zoom = { by: 0, at: 0 };
  a.lens.forEach((was, i) => {
    const by = Math.abs((b.lens[i] ?? was) - was) / Math.max(1e-6, was);
    if (by > zoom.by || (Number.isNaN(by) && !Number.isNaN(zoom.by)))
      Object.assign(zoom, { by, at: a.times[i]! });
  });
  if (Number.isNaN(zoom.by)) say(`the camera’s zoom isn’t a number, at ${seconds(zoom.at)}.`);
  else if (zoom.by > LIMITS.size)
    say(`the camera’s zoom is up to ${Math.round(zoom.by * 100)}% away, at ${seconds(zoom.at)}.`);
  return found;
}

/** Things in one list and not the other. One that only starts at another time says so. */
function apart<T extends { readonly start: number }>(
  was: readonly T[],
  now: readonly T[],
  key: (one: T) => string,
  name: (one: T) => string,
): string[] {
  const left = [...now];
  const gone: string[] = [];
  const moved: string[] = [];
  for (const one of was) {
    const same = left.filter((other) => key(other) === key(one));
    if (same.length === 0) {
      gone.push(`${name(one)} at ${seconds(one.start)} is gone.`);
      continue;
    }
    const nearest = same.reduce((x, y) =>
      Math.abs(y.start - one.start) < Math.abs(x.start - one.start) ? y : x,
    );
    left.splice(left.indexOf(nearest), 1);
    if (nearest.start !== one.start)
      moved.push(`${name(one)} starts at ${seconds(nearest.start)}. It was ${seconds(one.start)}.`);
  }
  return [...gone, ...moved, ...left.map((one) => `${name(one)} at ${seconds(one.start)} is new.`)];
}

function wordsOf(scene: number, a: ScenePlaces, b: ScenePlaces): Difference[] {
  const key = (l: Line) => `${l.object} ${l.text}`;
  const lines = (what: string, was: readonly Line[], now: readonly Line[]) =>
    apart(was, now, key, (l) => `${l.object}’s ${what} “${l.text}”`);
  return [
    ...lines('line', a.said, b.said),
    ...lines('caption', a.captions, b.captions),
    ...(a.error === b.error
      ? a.error === null
        ? []
        : [`stops with “${a.error}” in both versions`]
      : [
          b.error === null
            ? `no longer stops with “${a.error}”`
            : `stops with “${b.error}”${a.error === null ? '' : `. It was “${a.error}”`}`,
        ]),
  ].map((words) => ({ kind: 'words', words: `Scene ${scene}: ${words}` }));
}

/** From each scene's start: one late scene mustn't make every later sound late. */
function soundsOf(a: FilmRun, b: FilmRun): Difference[] {
  return a.scenes.flatMap(({ scene }, i) => {
    const [was, now] = [a, b].map((run) => {
      const from = run.scenes.find((s) => s.scene === scene)?.start;
      return from === undefined
        ? null
        : run.sounds.filter((s) => s.scene === scene).map((s) => ({ ...s, start: s.start - from }));
    });
    if (!was || !now) return []; // The scenes themselves are told as different.
    return apart(
      was,
      now,
      (s) => `${s.sound} ${s.duration}`,
      (s) => `the sound ${s.sound}, for ${seconds(s.duration)},`,
    ).map((words) => ({ kind: 'sounds' as const, words: `Scene ${i + 1}: ${words}` }));
  });
}

function checks(a: FilmRun, b: FilmRun): Difference[] {
  const key = (c: FilmRun['checks'][number]) => `${c.frame} ${c.id}`;
  /** A straight apostrophe made curly isn't a change to look at. */
  const plain = (words: string) => words.replaceAll('’', "'");
  const [was, now] = [a, b].map((run) => new Map(run.checks.map((c) => [key(c), c])));
  const frames = [...new Set([...a.checks, ...b.checks].map((c) => c.frame))];
  const say = (frame: string, words: string): Difference => ({
    kind: 'check',
    words: `Storyboard frame ${frames.indexOf(frame) + 1}: ${words}`,
  });
  return [
    ...a.checks.flatMap((c) => {
      const other = now!.get(key(c));
      if (!other)
        return c.outcome === 'passed'
          ? []
          : [say(c.frame, `no longer has the ${c.outcome} “${c.words}”`)];
      return other.outcome === c.outcome && plain(other.words) === plain(c.words)
        ? []
        : [say(c.frame, `${other.outcome} “${other.words}”. It was ${c.outcome} “${c.words}”`)];
    }),
    ...b.checks.flatMap((c) =>
      was!.has(key(c)) || c.outcome === 'passed'
        ? []
        : [say(c.frame, `a new ${c.outcome}, “${c.words}”`)],
    ),
  ];
}

/** Stretches of the film whose pictures look different, joined when under half a second apart. */
function pictures(a: FilmRun, b: FilmRun): Difference[] {
  const [ga, gb] = [a, b].map((run) => Buffer.from(run.pictures.grids, 'base64'));
  const [was, now] = [a.pictures.hashes.length, b.pictures.hashes.length];
  const frames = Math.min(was, now);
  const found: Difference[] = [];
  if (was !== now)
    found.push({
      kind: 'pictures',
      words: `${plural(now, 'picture was', 'pictures were')} drawn. It was ${was}.`,
    });
  const spans: { from: number; to: number; most: number; by: number; blocks: number }[] = [];
  for (let f = 0; f < frames; f++) {
    if (a.pictures.hashes[f] === b.pictures.hashes[f]) continue;
    let [by, blocks] = [0, 0];
    for (let block = f * GRID; block < (f + 1) * GRID; block += 3) {
      const apart = Math.max(
        Math.abs(ga![block]! - gb![block]!),
        Math.abs(ga![block + 1]! - gb![block + 1]!),
        Math.abs(ga![block + 2]! - gb![block + 2]!),
      );
      by = Math.max(by, apart);
      if (apart > LIMITS.colour) blocks++;
    }
    if (by <= LIMITS.colour) continue;
    const last = spans.at(-1);
    if (!last || f - last.to > A_SECOND / 2) spans.push({ from: f, to: f, most: f, by, blocks });
    else {
      last.to = f;
      if (blocks > last.blocks || (blocks === last.blocks && by > last.by))
        Object.assign(last, { most: f, by, blocks });
    }
  }
  for (const { from, to, most, by, blocks } of spans) {
    const where = from === to ? `At ${atFrame(from)}` : `From ${atFrame(from)} to ${atFrame(to)}`;
    const share = (blocks / (ACROSS * DOWN)) * 100;
    found.push({
      kind: 'pictures',
      words: `${where} the pictures differ: most at ${atFrame(most)}, by ${by} of 255, over ${share < 1 ? 'less than 1' : Math.round(share)}% of the picture.`,
      frames: { from, to, most },
    });
  }
  return found;
}

/** Whether the film didn't open, or something stopped it part-way. */
const wentWrong = (run: FilmRun) => run.opened === 'broken' || run.problems.length > 0;

export function compare(a: FilmRun, b: FilmRun): Comparison {
  const all = Math.max(a.pictures.hashes.length, b.pictures.hashes.length);
  const same = a.pictures.hashes.filter((hash, i) => hash === b.pictures.hashes[i]).length;
  const differences: Difference[] = [];
  if (a.opened !== b.opened || a.problems.join() !== b.problems.join())
    differences.push({
      kind: 'opens',
      words: `${b.opened === 'open' ? 'Opens' : 'Doesn’t open'}${b.problems.length ? ` (${b.problems.join(' ')})` : ''}. It was: ${a.opened === 'open' ? 'opens' : 'doesn’t open'}${a.problems.length ? ` (${a.problems.join(' ')})` : ''}.`,
    });
  else if (wentWrong(a))
    differences.push({
      kind: 'opens',
      words: `In both versions: ${a.problems.join(' ') || 'the film doesn’t open.'}`,
    });
  for (const m of b.missing)
    if (!a.missing.includes(m)) differences.push({ kind: 'missing', words: `Now missing: ${m}` });
  for (const m of a.missing)
    if (!b.missing.includes(m)) differences.push({ kind: 'missing', words: `Found now: ${m}` });
  const neither = a.missing.filter((m) => b.missing.includes(m));
  if (neither.length > 0)
    differences.push({ kind: 'missing', words: `Missing in both versions: ${neither.join('; ')}` });
  differences.push(...timing(a, b));
  a.places.forEach((was, i) => {
    const now = b.places.find((p) => p.scene === was.scene);
    if (now) differences.push(...placesOf(i + 1, was, now), ...wordsOf(i + 1, was, now));
  });
  differences.push(...soundsOf(a, b));
  differences.push(...checks(a, b), ...pictures(a, b));
  const failed = [a, b].some(
    (run) =>
      wentWrong(run) ||
      run.pictures.hashes.length === 0 ||
      run.places.some((p) => p.error !== null),
  );
  return { differences, same, pictures: all, failed };
}

/** One film's part of the report, in Markdown. */
export function report(
  film: string,
  { differences, same, pictures: all, failed }: Comparison,
): string {
  const of = `${same} of ${all} pictures are the same to the last pixel.`;
  // Nothing drawn is never "the same": a film that couldn't be played proves nothing.
  const verdict =
    all === 0
      ? '**Nothing was drawn, so this film wasn’t compared.**'
      : failed
        ? '**Something went wrong as it played, so it was only compared in part:**'
        : differences.length === 0
          ? 'No difference anybody could see.'
          : `**${plural(differences.length, 'difference')} to look at:**`;
  return [
    `### ${film}`,
    '',
    `${verdict} ${of}`,
    ...(differences.length ? ['', ...differences.map((d) => `- ${d.words}`)] : []),
    '',
  ].join('\n');
}
