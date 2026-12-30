/**
 * What a frame did against what its storyboard planned (spec 08 sections 9.4 and 9.5): from the
 * scene's state at the frame's end, never from pictures. Each comparison gives an item, passed or
 * a flag, and a few give a note; the tolerances are chosen so a matching frame gives no flags.
 */
import type { NodeId } from '@storystage/ast';
import type { Missing } from '@storystage/playback';
import type {
  CheckItem,
  CheckOutcome,
  Frame,
  LineId,
  PlacedSketch,
  ScriptLine,
} from '@storystage/production';
import type { BackstageId, Micros, StandIn, Transform } from '@storystage/story-api';
import { facing, figureOnPicture, heightOnPicture, type OnPicture, type View } from './geometry.ts';
import type { Overlapping } from './overlaps.ts';
import type { FrameSpan } from './spans.ts';
import { plural, t } from './strings.ts';

/** Flags first, then notes, then passed items, so every view lists them the same way. */
export const ITEM_ORDER: readonly CheckOutcome[] = ['flag', 'note', 'passed'];

/**
 * How the id of a note about two characters in each other starts. Saved films hold it, and only it
 * tells the note from other positions, so it mustn't change.
 */
const OVERLAP = 'overlap:';
/** It's that note, which the Screening room lists with the flags. */
export const isOverlap = (item: Pick<CheckItem, 'id' | 'outcome'>): boolean =>
  item.outcome === 'note' && item.id.startsWith(OVERLAP);

// ---- What the runner gives for a frame -------------------------------------------------------

/** A character of the scene's set-up, as the stage had it at the frame's end. */
export interface Seen {
  /** Its object id in the set-up. */
  readonly object: string;
  /** Its name for the learner: the script's, or else the set-up's. */
  readonly name: string;
  readonly model: BackstageId | StandIn;
  readonly transform: Transform;
  /** Its height, metres. */
  readonly height: number;
  /** Showing: its opacity above 0 (the stage's `isVisible`). */
  readonly showing: boolean;
  /** On screen at some moment during the frame. */
  readonly seenDuring: boolean;
  /** It stayed where it was all through the frame, so it can't have walked off camera. */
  readonly still?: boolean;
  /** Not a person or an animal: a prop, a building, a boat, words or a light. */
  readonly thing?: boolean;
  /** A placed light: it lights the scene, but it isn't in the picture itself. */
  readonly light?: boolean;
}

/** A speak line spoken in the scene's run: a `say` whose bubble is `caption` (spec 06 section 4.7). */
export interface Spoken {
  /** The `speakLine` block that spoke it, when its run is found. */
  readonly node: NodeId | null;
  /** The speaker's object id, and its name for the learner. */
  readonly object: string;
  readonly name: string;
  readonly text: string;
  /** The script line the block was made from, if any. */
  readonly line: LineId | null;
  readonly start: Micros;
}

/** A dialogue line of the film, by id: its number ("2.3") and words. */
export interface NumberedLine {
  readonly number: string;
  readonly text: string;
}

/**
 * A sound the scene's run played that the film hasn't got (decision 0076): the stage's
 * `sound` command marked `missing`, with its block and when it played, on the film's clock.
 */
export interface SilentSound {
  readonly node: NodeId | null;
  readonly sound: string;
  readonly start: Micros;
}

/** A list item a block wanted that isn't there (spec 22, section 2.2). It went on without it. */
export interface NoItemNote {
  readonly node: NodeId;
  readonly words: string;
  readonly at: Micros;
}

export interface FrameRun {
  /** With only the sketches that say where something goes (`plannedSketches`). */
  readonly frame: Frame;
  /**
   * Whether the frame still has sketches an Alice import drew (spec 19, section 8). It isn't a
   * picture of the shot yet, so what's on screen and not on it says nothing.
   */
  readonly importDrew?: boolean;
  /** The scene's place in the running order, and the frame's number ("2.1"). */
  readonly sceneNumber: number;
  readonly frameNumber: string;
  readonly span: FrameSpan;
  readonly camera: Transform;
  /** The camera's vertical angle, in turns. */
  readonly lens: number;
  readonly characters: readonly Seen[];
  /** The scene's script lines, in order: their place gives "Line 2.3". */
  readonly script: readonly ScriptLine[];
  /** What was said or spoken in the scene's run, on the film's clock. */
  readonly said: readonly { readonly text: string; readonly start: Micros }[];
  /** The speak lines spoken in the scene's run, on the film's clock. */
  readonly spoken: readonly Spoken[];
  /** Every script line of the film by id, numbered by its scene, for speak lines from any scene. */
  readonly lines: ReadonlyMap<LineId, NumberedLine>;
  /** The scene's other frames, for "said in frame 2.4". */
  readonly otherFrames: readonly { readonly frameNumber: string; readonly span: FrameSpan }[];
  /** The error that stopped the scene's run, if any. */
  readonly error: {
    readonly at: Micros;
    readonly node: NodeId | null;
    readonly words: string;
  } | null;
  /**
   * The runner's word on where the error goes: the frame the run stopped in has it, even at the
   * frame's very end, as when a block the stage refuses stops the scene before any frame has had
   * time. Without it, a frame has the error if it happened within the frame.
   */
  readonly stoppedHere?: boolean;
  readonly missing: readonly Missing[];
  /**
   * The scene's sounds that played silent, because the film hasn't got them. Optional, so a
   * frame run built before decision 0076 (staging's tests, say) still compares, with none.
   */
  readonly silent?: readonly SilentSound[];
  /** The scene's sounds with no part to play: they stop before they start. */
  readonly empty?: readonly SilentSound[];
  /** The list items that weren't there, in this frame. */
  readonly noItems?: readonly NoItemNote[];
  /** Who's in whom at the frame's end (`overlapsAt`), deepest first. */
  readonly overlapping?: readonly Overlapping[];
  /** The scene card's cast: a sketch of one of them is a character, even with no object for it. */
  readonly cast: readonly (BackstageId | StandIn)[];
}

// ---- The tolerances (9.4) --------------------------------------------------------------------

/** A side of the picture counts when it's this far from the middle. */
const SIDE = 0.15;
/** Two characters closer than this across the picture aren't in an order. */
const ORDER = 0.1;
/** A close-up fills at least this much of the picture's height; a wide shot no more than this. */
const CLOSE_UP = 0.4;
const WIDE = 0.6;
/**
 * Unflipped, a side or three-quarter sketch faces the picture's left, and `flipped` turns it to
 * the right (S5, from the sketch renderer's `VIEWS` in `packages/sketches`).
 */
export const UNFLIPPED_FACES: 'left' | 'right' = 'left';

const VIEWS: readonly View[] = ['front', 'threeQuarter', 'side', 'back'];

const sameModel = (a: BackstageId | StandIn, b: BackstageId | StandIn) =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.standIn === b.standIn;

/** Words compared as captions compare them: case, spacing and end marks aside. */
function sameWords(a: string, b: string): boolean {
  const plain = (text: string) => {
    const words = text.replace(/\s+/g, ' ').trim().toLowerCase();
    let end = words.length;
    while (end > 0 && '.!?…,;:'.includes(words[end - 1]!)) end--;
    return words.slice(0, end);
  };
  return plain(a) === plain(b);
}

/** A model's name from its id, for a character with no object: "class/Quadruped/red-fox" is "Red fox". */
function nameOf(item: BackstageId | StandIn): string {
  const raw = typeof item === 'string' ? item.slice(item.lastIndexOf('/') + 1) : item.standIn;
  const words = raw.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const side = (x: number) => (x < 0.5 - SIDE ? 'left' : x > 0.5 + SIDE ? 'right' : null);

/** A sketch of a character, the object it stands for, and what to call it. */
interface Pair {
  readonly sketch: PlacedSketch;
  readonly seen: Seen | null;
  readonly name: string;
}

/**
 * One model's sketches and its objects on screen, both from left to right: as many pairs as there
 * can be, the nearest across the picture in all. Pairs never cross, as crossing two never brings
 * them nearer.
 */
function nearest(
  sketches: readonly PlacedSketch[],
  objects: readonly Seen[],
  x: (seen: Seen) => number,
): Map<PlacedSketch, Seen> {
  const fewer = Math.min(sketches.length, objects.length);
  // best[i][j]: the least distance pairing all of the first i of the shorter list within the
  // first j of the longer one.
  const swap = sketches.length > objects.length;
  const apart = (i: number, j: number) => {
    const [s, o] = swap ? [j, i] : [i, j];
    return Math.abs(sketches[s]!.x - x(objects[o]!));
  };
  const more = Math.max(sketches.length, objects.length);
  const best = Array.from({ length: fewer + 1 }, (_, i) =>
    new Array<number>(more + 1).fill(i === 0 ? 0 : Infinity),
  );
  for (let i = 1; i <= fewer; i++)
    for (let j = i; j <= more; j++)
      best[i]![j] = Math.min(best[i]![j - 1]!, best[i - 1]![j - 1]! + apart(i - 1, j - 1));
  const pairs = new Map<PlacedSketch, Seen>();
  for (let i = fewer, j = more; i > 0; j--)
    if (best[i]![j - 1]! > best[i]![j]!) {
      i--;
      const [s, o] = swap ? [j - 1, i] : [i, j - 1];
      pairs.set(sketches[s]!, objects[o]!);
    }
  return pairs;
}

/**
 * The sketches of characters, each with the set-up object it stands for. Where objects share a
 * model, a sketch doesn't say which it is: those on screen are taken first, each with the nearest
 * sketch (S3, 26 Dec: taken from left to right, off screen or not, most were paired wrongly).
 */
function match(
  frame: Frame,
  characters: readonly Seen[],
  cast: readonly (BackstageId | StandIn)[],
  pictured: ReadonlyMap<Seen, OnPicture>,
  onScreen: (seen: Seen) => boolean,
) {
  const pairs: Pair[] = [];
  const used = new Set<Seen>();
  const models = new Map<string, PlacedSketch[]>();
  for (const s of frame.sketches) {
    // A character: an object of the set-up, or one of the scene's cast. Marks and backdrop
    // sketches are neither.
    if (
      !characters.some((c) => sameModel(c.model, s.item)) &&
      !cast.some((c) => sameModel(c, s.item))
    )
      continue;
    const key = typeof s.item === 'string' ? s.item : `standIn:${s.item.standIn}`;
    models.set(key, [...(models.get(key) ?? []), s]);
  }
  const x = (c: Seen) => pictured.get(c)!.x;
  for (const sketches of models.values()) {
    const ordered = [...sketches].sort((a, b) => a.x - b.x);
    const objects = characters
      .filter((c) => sameModel(c.model, ordered[0]!.item))
      .sort((a, b) => x(a) - x(b));
    const on = nearest(ordered, objects.filter(onScreen), x);
    // Then the others, those seen during the frame first. With more of them than sketches left,
    // which is missing can't be told, so it goes by its model's name.
    const off = objects
      .filter((c) => !onScreen(c))
      .sort((a, b) => Number(b.seenDuring) - Number(a.seenDuring));
    const left = ordered.filter((s) => !on.has(s)).length;
    const during = off.filter((c) => c.seenDuring).length;
    const known = off.length <= left || during === left;
    for (const sketch of ordered) {
      const seen = on.get(sketch) ?? off.shift() ?? null;
      if (seen) used.add(seen);
      const named = seen && (known || on.has(sketch));
      pairs.push({ sketch, seen, name: named ? seen.name : nameOf(sketch.item) });
    }
  }
  return { pairs, unsketched: characters.filter((c) => !used.has(c)) };
}

/** Every item for one frame, flags first. */
export function compareFrame(run: FrameRun): CheckItem[] {
  const items: CheckItem[] = [];
  const add = (item: CheckItem) => items.push(item);
  const { frame, camera, lens } = run;

  // Where each is on the picture: its middle, or the part of it that's in the picture.
  const pictured = new Map(
    run.characters.map((c) => [c, figureOnPicture(camera, lens, c.transform.position, c.height)]),
  );
  const onScreen = (c: Seen) => c.showing && pictured.get(c)!.onScreen;
  const { pairs, unsketched } = match(frame, run.characters, run.cast, pictured, onScreen);

  // Who's on screen, where, and which way they face.
  for (const { sketch, seen, name } of pairs) {
    const base = { sketch: sketch.id };
    if (!seen || !onScreen(seen)) {
      add(
        seen?.seenDuring && seen.showing && !seen.still
          ? {
              id: `onScreen:${sketch.id}`,
              kind: 'offCamera',
              outcome: 'flag',
              words: t('offCamera.flag', { name }),
              ...base,
            }
          : {
              id: `onScreen:${sketch.id}`,
              kind: 'onScreen',
              outcome: 'flag',
              words: t('onScreen.flag', { name }),
              ...base,
            },
      );
      continue;
    }
    add({
      id: `onScreen:${sketch.id}`,
      kind: 'onScreen',
      outcome: 'passed',
      words: t('onScreen.passed', { name }),
      ...base,
    });

    const wanted = side(sketch.x);
    const got = side(pictured.get(seen)!.x);
    if (wanted && got && wanted !== got)
      add({
        id: `position:${sketch.id}`,
        kind: 'position',
        outcome: 'flag',
        words: t('position.flag', { name, side: t(`side.${got}`), planned: t(`side.${wanted}`) }),
        ...base,
      });
    else if (wanted && got)
      add({
        id: `position:${sketch.id}`,
        kind: 'position',
        outcome: 'passed',
        words: t('position.passed', { name, side: t(`side.${got}`) }),
        ...base,
      });

    const now = facing(seen.transform, camera);
    const steps = Math.abs(VIEWS.indexOf(now.view) - VIEWS.indexOf(sketch.facing));
    const sketchTowards =
      sketch.facing === 'side'
        ? sketch.flipped
          ? UNFLIPPED_FACES === 'left'
            ? 'right'
            : 'left'
          : UNFLIPPED_FACES
        : null;
    const wrongWay = now.view === 'side' && sketchTowards !== null && now.towards !== sketchTowards;
    if (steps >= 2 || wrongWay) {
      const was =
        now.view === 'back'
          ? t('facing.now.away')
          : now.view === 'front'
            ? t('facing.now.camera')
            : t(`facing.now.${now.towards ?? 'sideways'}`);
      const plan =
        sketch.facing === 'front'
          ? t('facing.planned.camera')
          : sketch.facing === 'back'
            ? t('facing.planned.away')
            : t(`facing.planned.${sketchTowards ?? 'sideways'}`);
      add({
        id: `facing:${sketch.id}`,
        kind: 'facing',
        outcome: 'flag',
        words: t('facing.flag', { name, now: was, planned: plan }),
        ...base,
      });
    } else
      add({
        id: `facing:${sketch.id}`,
        kind: 'facing',
        outcome: 'passed',
        words: t('facing.passed', { name }),
        ...base,
      });
  }

  // The order across the picture, for each pair both on screen.
  const shown = pairs.filter(
    (p): p is Pair & { readonly seen: Seen } => !!p.seen && onScreen(p.seen),
  );
  for (let i = 0; i < shown.length; i++)
    for (let j = i + 1; j < shown.length; j++) {
      const [a, b] = [shown[i]!, shown[j]!];
      const across = pictured.get(a.seen)!.x - pictured.get(b.seen)!.x;
      const planned = a.sketch.x - b.sketch.x;
      if (
        Math.abs(across) > ORDER &&
        Math.abs(planned) > ORDER &&
        Math.sign(across) !== Math.sign(planned)
      ) {
        const [left, right] = planned < 0 ? [a, b] : [b, a];
        add({
          id: `order:${left.sketch.id}:${right.sketch.id}`,
          kind: 'order',
          outcome: 'flag',
          words: t('order.flag', { left: left.seen.name, right: right.seen.name }),
          sketch: left.sketch.id,
        });
      }
    }

  // Characters on screen that the sketch hasn't got. A light can't be seen (S3, 26 Dec).
  for (const c of run.importDrew ? [] : unsketched)
    if (onScreen(c) && !c.light)
      add({
        id: `extra:${c.object}`,
        kind: 'onScreen',
        outcome: 'note',
        words: t('onScreen.extra', { name: c.name }),
      });

  // The shot.
  const first = shown[0];
  if (frame.shot === 'closeUp' && first) {
    const fills = heightOnPicture(first.seen.height, pictured.get(first.seen)!.depth, lens);
    add(
      fills >= CLOSE_UP
        ? {
            id: 'shot',
            kind: 'shot',
            outcome: 'passed',
            words: t('shot.closeUp.passed', { name: first.seen.name }),
            sketch: first.sketch.id,
          }
        : {
            id: 'shot',
            kind: 'shot',
            outcome: 'flag',
            words: t('shot.closeUp.flag', { name: first.seen.name }),
            sketch: first.sketch.id,
          },
    );
  } else if (frame.shot === 'wide' && shown.some((p) => !p.seen.thing)) {
    // By people and animals: a house or a cave's mouth can fill a wide shot (S3, 26 Dec).
    const tooClose = shown.find(
      (p) =>
        !p.seen.thing && heightOnPicture(p.seen.height, pictured.get(p.seen)!.depth, lens) > WIDE,
    );
    add(
      tooClose
        ? {
            id: 'shot',
            kind: 'shot',
            outcome: 'flag',
            words: t('shot.wide.flag', { name: tooClose.seen.name }),
            sketch: tooClose.sketch.id,
          }
        : { id: 'shot', kind: 'shot', outcome: 'passed', words: t('shot.wide.passed') },
    );
  }

  // The lines pinned to the frame.
  run.script.forEach((l, i) => {
    if (l.kind !== 'dialogue' || l.pinnedFrame !== frame.id) return;
    const number = `${run.sceneNumber}.${i + 1}`;
    const base = { id: `line:${l.id}`, kind: 'line' as const, line: l.id };
    const when = run.said.filter((s) => sameWords(s.text, l.text)).map((s) => s.start);
    if (when.some((t) => t >= run.span.start && t < run.span.end))
      add({ ...base, outcome: 'passed', words: t('line.passed', { number }) });
    else if (when.length > 0) {
      const other = run.otherFrames.find((f) =>
        when.some((t) => t >= f.span.start && t < f.span.end),
      );
      add({
        ...base,
        outcome: 'note',
        words: other
          ? t('line.saidIn', { number, frame: other.frameNumber })
          : t('line.saidElsewhere', { number }),
      });
    } else add({ ...base, outcome: 'flag', words: t('line.flag', { number }) });
  });

  // Speak lines spoken in the frame, against the script (spec 06 section 4.1): once a block.
  const pinned = new Set(
    run.script.filter((l) => l.kind === 'dialogue' && l.pinnedFrame === frame.id).map((l) => l.id),
  );
  const spokenHere = new Set<string>();
  for (const s of run.spoken) {
    if (s.start < run.span.start || s.start >= run.span.end) continue;
    const id = `speak:${s.node ?? `${s.object}:${s.line ?? ''}`}`;
    if (spokenHere.has(id)) continue;
    spokenHere.add(id);
    const base = { id, kind: 'line' as const, ...(s.node ? { node: s.node } : {}) };
    const said = (line: LineId, number: string) =>
      // A line pinned to the frame has its own item already.
      pinned.has(line)
        ? null
        : add({
            ...base,
            outcome: 'passed',
            words: t('speak.passed', { name: s.name, number }),
            line,
          });
    if (s.line !== null) {
      const line = run.lines.get(s.line);
      if (!line)
        add({
          ...base,
          outcome: 'note',
          words: t('speak.gone', { name: s.name }),
        });
      else if (sameWords(s.text, line.text)) said(s.line, line.number);
      else
        add({
          ...base,
          outcome: 'flag',
          words: t('speak.changed', { name: s.name, number: line.number }),
          line: s.line,
        });
      continue;
    }
    // Dialogue the script hasn't got is allowed: advice, not a flag.
    const match = run.script.find((l) => l.kind === 'dialogue' && sameWords(l.text, s.text));
    const number = match && run.lines.get(match.id)?.number;
    if (match && number) said(match.id, number);
    else add({ ...base, outcome: 'note', words: t('speak.notInScript', { name: s.name }) });
  }

  // The frame's length.
  const lasts = (run.span.end - run.span.start) / 1_000_000;
  const planned = frame.lengthSeconds;
  const long = lasts > planned * 1.5 + 1;
  const short = lasts < planned * 0.5 - 1;
  add(
    long || short
      ? {
          id: 'length',
          kind: 'length',
          outcome: 'flag',
          words: plural('length.flag', Math.round(lasts), { planned }),
        }
      : {
          id: 'length',
          kind: 'length',
          outcome: 'passed',
          words: plural('length.passed', Math.round(lasts)),
        },
  );

  // Two characters in each other. Saved as a position: with a kind of its own, a StoryStage before
  // this one would drop the frame's whole result when it opens the film.
  const nameFor = (id: string) => run.characters.find((c) => c.object === id)?.name ?? id;
  for (const { a, b, node } of run.overlapping ?? [])
    add({
      id: `${OVERLAP}${a}+${b}`,
      kind: 'position',
      outcome: 'note',
      words: t('overlap.note', { name: nameFor(a), other: nameFor(b) }),
      ...(node ? { node } : {}),
    });

  // Problems while it runs.
  if (
    run.error &&
    (run.stoppedHere ?? (run.error.at >= run.span.start && run.error.at < run.span.end))
  )
    add({
      id: 'problem',
      kind: 'problem',
      outcome: 'flag',
      words: run.error.words,
      ...(run.error.node ? { node: run.error.node } : {}),
    });
  for (const m of run.missing)
    if (m.kind === 'model')
      add({
        id: `missing:${m.object}`,
        kind: 'missing',
        outcome: 'note',
        words: t('missing.note', { name: m.object }),
      });
  for (const [object, joints] of jointsMissing(run.missing))
    add({
      id: `missingJoints:${object}`,
      kind: 'missing',
      outcome: 'note',
      words: plural('missingJoints.note', joints.length, { name: object, joints: names(joints) }),
    });
  // A sound the film hasn't got (decision 0076), and one whose block leaves no part of it to play
  // (11.13): a note where it plays, once for each block.
  const soundNotes = (sounds: readonly SilentSound[], key: 'silentSound' | 'emptySound') => {
    const noted = new Set<string>();
    for (const s of sounds) {
      if (s.start < run.span.start || s.start >= run.span.end) continue;
      const block = s.node ?? `${s.sound}@${s.start}`;
      if (noted.has(block)) continue;
      noted.add(block);
      add({
        id: `${key}:${block}`,
        kind: 'missing',
        outcome: 'note',
        words: t(`${key}.note`),
        ...(s.node ? { node: s.node } : {}),
      });
    }
  };
  soundNotes(run.silent ?? [], 'silentSound');
  soundNotes(run.empty ?? [], 'emptySound');
  for (const { node, words } of run.noItems ?? [])
    add({ id: `noItem:${node}`, kind: 'missing', outcome: 'note', words, node });

  return items.sort((a, b) => ITEM_ORDER.indexOf(a.outcome) - ITEM_ORDER.indexOf(b.outcome));
}

/** Each object's posed joints its model hasn't got (spec 03 section 2.2), in the stage's order. */
function jointsMissing(missing: readonly Missing[]): Map<string, string[]> {
  const byObject = new Map<string, string[]>();
  for (const m of missing)
    if (m.kind === 'joint') {
      const joints = byObject.get(m.object) ?? [];
      if (!joints.includes(m.joint)) joints.push(m.joint);
      byObject.set(m.object, joints);
    }
  return byObject;
}

/** "tailFan", "tailFan and crest", "tailFan, crest and wing". */
const names = (all: readonly string[]) =>
  all.length <= 1 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}`;
