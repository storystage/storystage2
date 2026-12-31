/**
 * WP0.8 contract: the production and storyboard data. One `.storystage` file holds a whole
 * production: its scenes and their code, the running order, the storyboard, the script and
 * the frames (decision 0011; WP8.1 writes the full format spec, `docs/spec/03-production-format.md`).
 *
 * Owner: S2 until the format spec (8.1) merges, then S4. A change here is a `contract` pull
 * request. Users: the Storyboard (S5), the Production stage, the Screening room and export (S2),
 * the Prompter's storyboard tools (S7), Alice import (S6) and the self-test (S1).
 *
 * **Never stored in a production:** API keys, Prompter conversations, camera images, and
 * microphone audio other than lines the learner chose to record (decision 0005, CLAUDE.md rule 3;
 * spec section 1.1).
 */
import {
  indexProgram,
  type NodeId,
  type Problem,
  type Program,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import {
  IMPORT_LICENCES,
  needsSourcePage,
  SHELF_SOUND_ID,
  webPage,
  type BackstageItem,
  type Facing,
  type Licence,
} from '@storystage/backstage';
import type { CastVoice } from './voices.ts';
import {
  classOfType,
  type ApiClass,
  type BackstageId,
  type Micros,
  type SceneSetup,
  type ShotType,
  type StandIn,
} from '@storystage/story-api';
import { isMarkerField } from './markers.ts';
import { pictureProblems } from './picture.ts';
import { SOUND_LIMITS, SOUND_TYPES } from './sound.ts';
import { isTrackField } from './tracks.ts';

export const FORMAT_VERSION = '1.22.0';

export type SceneId = string & { readonly __sceneId: true };
export type FrameId = string & { readonly __frameId: true };
export type LineId = string & { readonly __lineId: true };
export const sceneId = (s: string) => s as SceneId;
export const frameId = (s: string) => s as FrameId;
export const lineId = (s: string) => s as LineId;

/** Scene, frame and model folder ids become file names in the zip, so nothing else may get through. */
export const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;

/**
 * A path a manifest may name inside its folder: plain parts, no way out. The archive reader
 * refuses the rest of what could go wrong in a name (`docs/spec/15-security.md`, section 3.2).
 */
const isPlainPath = (path: string) =>
  path !== '' &&
  !path.includes('\\') &&
  path.split('/').every((part) => part !== '' && !part.startsWith('.'));

/** Where each part lives inside the `.storystage` zip (WP8.1). */
export const ZIP_LAYOUT = {
  manifest: 'manifest.json',
  program: 'program.json',
  scene: (id: SceneId) => `scenes/${id}.json`,
  storyboard: 'storyboard.json',
  script: 'script.fountain',
  frame: (id: FrameId) => `frames/${id}.json`,
  audio: 'audio/',
  sounds: 'sounds/',
  pictures: 'pictures/',
  model: (folder: string, file: string) => `models/${folder}/${file}`,
} as const;

/**
 * A sound file the learner imported (format 1.9.0, spec 03 section 1.7; decision 0076): kept in
 * `sounds/` as it was picked, never encoded again, with the part of it the film uses.
 */
export interface SoundClip {
  /** Its id, safe as a file name (`SAFE_ID`), such as `sn1`. */
  readonly id: string;
  /** `<id>.mp3`, `<id>.wav` or `<id>.m4a` in `sounds/`, by the type its first bytes show. */
  readonly file: string;
  /** The learner's name for it. */
  readonly label: string;
  /** The whole file's length in seconds, as the device decoded it on import. */
  readonly length: number;
  /** The file's size in bytes, for the production's limit. */
  readonly bytes: number;
  /** The part the film uses, in seconds into the file, set once on import. */
  readonly trim: { readonly start: number; readonly end: number };
  /**
   * Where it came from (format 1.11.0; the owner's choice of 28 Nov 2026): a licence from the
   * imports' short list (`IMPORT_LICENCES`), as a model's import has. "Not sure" and CC BY-NC keep
   * the film in school (`mayDistribute`).
   */
  readonly licence: Licence;
  /** Its credit line, made from the licence by `licensedSound`, never typed freely. */
  readonly credit: string;
  /** Its own page: required for the CC licences, optional for "I made it" and "not sure". */
  readonly source?: { readonly url: string };
}

/**
 * A picture the learner put on a billboard (format 1.21.0, spec 03 section 1.9): our own PNG or JPEG
 * of the one they picked, kept once in `pictures/` however many billboards show it (`picture.ts`).
 */
export interface FilmPicture {
  /** Made from its bytes (`pictureId`), and safe as a file name. */
  readonly id: string;
  /** `<id>.png` or `<id>.jpg` in `pictures/`. */
  readonly file: string;
  /** The learner's name for it, which a screen reader says. It never starts as the file's name. */
  readonly label: string;
  /** Its size in pixels. */
  readonly width: number;
  readonly height: number;
  /** The file's size in bytes. */
  readonly bytes: number;
  /** Where it came from, its credit line and its own page, as an imported sound has them. */
  readonly licence: Licence;
  readonly credit: string;
  readonly source?: { readonly url: string };
}

/**
 * A sound the film plays: an imported clip's `id`, or a sound's Backstage id from the shelf
 * (which has slashes in it, so the two never meet). A shelf sound isn't packed, as a shipped
 * model isn't.
 */
export type SoundRef = string;

/** The three tracks' volumes, each from 0 to 1 (format 1.9.0). The export lowers music under speech. */
export interface SoundMix {
  readonly speech: number;
  readonly music: number;
  readonly effects: number;
}

/**
 * Music placed on a scene's Sound view timeline (format 1.9.0, spec 03 section 2.3). The music
 * track plays one cue at a time: a later cue takes over from an earlier one with a crossfade
 * (`MUSIC_CROSSFADE_SECONDS`), in its scene or, for one that carries on, in a later one.
 */
export interface MusicCue {
  readonly sound: SoundRef;
  /** Seconds from the scene's start. It may be past the scene's end: only a Rehearse run knows. */
  readonly start: number;
  /** The part it plays, in the trimmed clip's own time: 0 is the trim's start. */
  readonly from: number;
  readonly to: number;
  /** Seconds. */
  readonly fadeIn: number;
  readonly fadeOut: number;
  /** Plays `from` to `to` again until the scene ends or another cue takes over. */
  readonly loop: boolean;
  /** From 0 to 1, on top of the music track's. */
  readonly volume: number;
  /**
   * Plays on into the next scenes, over the cuts, until another cue starts (the owner's choice
   * of 21 Nov 2026), crossfading there.
   */
  readonly carriesOn: boolean;
}

/**
 * "Stop here" on one of the Sound view's lines (format 1.21.0, spec 03 section 2.3): it silences
 * what an earlier scene carries on into this one, here and in the scenes after, until another cue
 * starts on that line. A stop with nothing to silence does nothing, and is kept, as moving the
 * scenes back can bring it into use again.
 */
export interface SoundStop {
  /** Seconds from the scene's start, when it's silent. 0 is silent from the scene's start. */
  readonly at: number;
  /** Seconds, ending at `at`. */
  readonly fadeOut: number;
}

/** The Sound view's lines that hold cues: `music`, and `background` sounds (format 1.21.0). */
export const SOUND_LINES = ['music', 'background'] as const;
export type SoundLine = (typeof SOUND_LINES)[number];

/** A class-imported model carried in the file (decision 0049, spec section 1.3). */
export interface PackedModel {
  /** Its folder under `models/`. A Backstage id has slashes in it, so it can't be the name. */
  readonly folder: string;
  /** Its Backstage record, whose file paths are relative to the folder. */
  readonly item: BackstageItem;
}

/** How one scene gives way to the next (WP8.3). */
export interface Transition {
  readonly kind: 'cut' | 'fadeToBlack' | 'crossfade';
  /** Ignored for a cut. */
  readonly duration: Micros;
}

/** One heading in the learners' own credits, and the names under it (format 1.16.0). */
export interface CreditSection {
  /** In the learners' words: "Voices". It may be empty while they type. */
  readonly heading: string;
  /** In their order. An empty one is a line still being typed. */
  readonly names: readonly string[];
}

/** What the learners add to the film's end credits, above and below StoryStage's own lines. */
export interface FilmOwnCredits {
  readonly above: readonly CreditSection[];
  readonly below: readonly CreditSection[];
}

/** To watch, or one that waits for its viewer (section 1.8; decision 0097). Format 1.19.0. */
export const FILM_KINDS = ['linear', 'interactive'] as const;
export type FilmKind = (typeof FILM_KINDS)[number];

/** `manifest.json`. */
export interface ProductionManifest {
  readonly format: 'storystage';
  readonly formatVersion: string;
  readonly createdWith: { readonly app: 'StoryStage'; readonly version: string };
  readonly title: string;
  /** Where it came from. An imported Alice world can relax the storyboard rule (WP9.3, 10.8). */
  readonly origin: 'storystage' | 'alice';
  /**
   * The learner's choice. A new film is linear. Interactive blocks do nothing in a linear film, and
   * are kept (`playedProgram`). Format 1.19.0.
   */
  readonly filmKind: FilmKind;
  /** The order scenes play in, and how each one ends. Every scene is in it exactly once. */
  readonly runningOrder: readonly { readonly scene: SceneId; readonly transition: Transition }[];
  /** Learner-recorded audio in `audio/` (narration, lines), by file name. */
  readonly audio: readonly {
    readonly file: string;
    readonly scene: SceneId | null;
    readonly label: string;
  }[];
  /** Every class-imported model the production uses. Shipped models are never here. */
  readonly models: readonly PackedModel[];
  /**
   * The headings and names the learners add to the film's end credits (WP11.8). Optional. Their own
   * words, in a film they'll share (spec section 1.1). The lines StoryStage must show aren't here:
   * they're worked out from the film each time. Format 1.16.0; before it, `credits` held names
   * alone, and a build that knows only that one skips this.
   */
  readonly ownCredits?: FilmOwnCredits;
  /**
   * Each character's speak-line voice, by the name of its set-up objects (their field name, as
   * written), so every object of that name in any scene speaks with it (spec 06 section 4.3,
   * `voices.ts`). Optional. Format 1.4.0. A voice that doesn't fit is dropped when the file opens.
   */
  readonly voices?: Readonly<Record<string, CastVoice>>;
  /** Sound files the learner imported, in `sounds/`. Optional. Format 1.9.0. */
  readonly sounds?: readonly SoundClip[];
  /** The pictures on its billboards, in `pictures/`. Optional. Format 1.21.0. */
  readonly pictures?: readonly FilmPicture[];
  /** The tracks' volumes; `SOUND_MIX_DEFAULT` when there's none. Optional. Format 1.9.0. */
  readonly mix?: SoundMix;
}

/** Arc templates (WP10.2): free, 3-part, 5-part, or a curriculum template by id (WP16). */
export type ArcTemplate = 'free' | 'threePart' | 'fivePart' | { readonly curriculum: string };

/** A scene's card on the storyboard (WP10.3). */
export interface SceneCard {
  readonly id: SceneId;
  /** Place and time, as a script heading: "Forest, night". */
  readonly heading: string;
  readonly cast: readonly (BackstageId | StandIn)[];
  /** Which part of the arc it belongs to, by the template's part name. */
  readonly arcPart: string | null;
  /**
   * Notes for retakes, written in the Screening room (WP11.2) and shown there again. Optional; the
   * learner's own words, up to a caption's length. Format 1.1.0.
   */
  readonly retakeNotes?: string;
}

/** `storyboard.json`. */
export interface Storyboard {
  readonly logline: string;
  readonly synopsis: string;
  readonly arc: { readonly template: ArcTemplate; readonly parts: readonly string[] };
  readonly cards: readonly SceneCard[];
}

/** A script line under a scene heading (WP10.4). Stored as `script.fountain`. */
export interface ScriptLine {
  readonly id: LineId;
  readonly scene: SceneId;
  readonly kind: 'action' | 'dialogue';
  /** For dialogue: the character's name as written in the script. */
  readonly character: string | null;
  readonly text: string;
  /** The frame this line is pinned to, if any. */
  readonly pinnedFrame: FrameId | null;
}

/** A sketch placed on a frame (WP10.6). Positions are fractions of the frame, from the top left. */
export interface PlacedSketch {
  readonly id: string;
  readonly item: BackstageId | StandIn;
  readonly facing: Facing;
  readonly pose: string | null;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly flipped: boolean;
  readonly layer: number;
}

/** `frames/<id>.json`: one storyboard frame (WP10.6) and its links to code (WP10.8). */
export interface Frame {
  readonly id: FrameId;
  readonly scene: SceneId;
  /** Position within the scene, from 0. */
  readonly order: number;
  readonly caption: string;
  readonly shot: ShotType;
  readonly lengthSeconds: number;
  readonly sketches: readonly PlacedSketch[];
  /** The blocks this frame is linked to. */
  readonly links: readonly NodeId[];
  /**
   * The frame's latest automatic check against the storyboard (spec 08 section 9.6, S2's
   * `@storystage/check`), with the flags the learner kept. Format 1.3.0. Only a cached result:
   * one that doesn't fit its shape is dropped when the file opens, never refused.
   */
  readonly check?: FrameCheck;
  /**
   * The plan the learner agreed with the Prompter for this frame (spec 04 section 6.7): as the
   * Prompter proposed it and as the learner built it, so a teacher can see what was changed.
   * Format 1.6.0. Kept with the frame, never in the program; a record, so later edits to the
   * blocks leave it as it was. One that doesn't fit its shape is dropped when the file opens.
   */
  readonly plan?: FramePlan;
}

/**
 * The kinds of plan step (spec 04 section 6.2; `repeat`, section 6.8 and format 1.8.0; `if`,
 * `otherwise`, `variable` and `set`, section 6.13 and format 1.21.0). These are the kinds a frame
 * can keep. The Prompter has its own list of the ones Claude is offered.
 */
export const PLAN_STEP_KINDS = [
  'do',
  'add',
  'change',
  'when',
  'stage',
  'repeat',
  'if',
  'otherwise',
  'variable',
  'set',
] as const;
export type PlanStepKind = (typeof PLAN_STEP_KINDS)[number];

/** The kinds that hold the steps right after them, as their blocks hold blocks. */
export const HOLDING_STEP_KINDS: readonly PlanStepKind[] = ['repeat', 'if', 'otherwise'];

/**
 * One step of a plan (spec 04 section 6.2, S7's): its 12 plain fields (`holds`, format 1.8.0).
 * The Prompter's own type is this one, or the same shape: the format keeps it, so it lives here.
 */
export interface PlanStep {
  /** The step in plain words. */
  readonly words: string;
  readonly kind: PlanStepKind;
  /** An object's name, or `scene` for `stage`. */
  readonly actor: string;
  /** A Story API procedure, a Backstage id, a property, an event kind or a scene id, by kind. */
  readonly action: string;
  /** The object or marker it acts on, or `""`. */
  readonly target: string;
  readonly details: readonly { readonly name: string; readonly value: string }[];
  /** A script line id, or `""`. */
  readonly line: string;
  /** A placed sketch id, or `""`. */
  readonly sketch: string;
  /** Runs at the same time as the step before it. */
  readonly together: boolean;
  /** Times to run; 1 for once. For a `repeat` step, how many times the steps it holds run, from 2. */
  readonly repeat: number;
  /**
   * For a step that holds others (`HOLDING_STEP_KINDS`), how many of the steps right after it are
   * inside it, from 1, as a count or an "if" block holds the blocks under it; 0 on every other
   * step (`repeat`, format 1.8.0; `if` and `otherwise`, 1.21.0).
   */
  readonly holds: number;
  /** One sentence. */
  readonly why: string;
}

/** A frame's agreed plan (format 1.6.0; `done`, 1.7.0). */
export interface FramePlan {
  /**
   * When the learner pressed Build these steps, or in Plan only when code first ticked a step
   * off: an ISO 8601 time, in UTC.
   */
  readonly agreedAt: string;
  /** The steps as the Prompter proposed them. */
  readonly shown: readonly PlanStep[];
  /** The steps as the learner agreed and built them. */
  readonly agreed: readonly PlanStep[];
  /**
   * Plan only (format 1.7.0, spec 04 section 6.6): the steps code has ticked off because what the
   * learner built matches them, by number from 1, ascending, each once, none past `agreed`. It
   * follows the code, so an undone block takes its tick back, and may be empty. Present, even
   * empty, it marks a plan the learner built themselves; a plan the Prompter built has none.
   */
  readonly done?: readonly number[];
}

/** What a check compares (spec 08 section 9.4). */
export const CHECK_KINDS = [
  'onScreen',
  'offCamera',
  'position',
  'order',
  'facing',
  'shot',
  'line',
  'length',
  'problem',
  'missing',
] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

/** A note is never a flag (spec 08 section 9.4). */
export const CHECK_OUTCOMES = ['passed', 'flag', 'note'] as const;
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];

/** One line of a frame's checklist (spec 08 sections 9.5 and 9.6). */
export interface CheckItem {
  /** Stable across runs, such as `onScreen:owl` or `line:<lineId>`; unique in the frame. */
  readonly id: string;
  readonly kind: CheckKind;
  readonly outcome: CheckOutcome;
  /**
   * In plain words, for the checklist. From a file, so untrusted: drawn as plain text, and never
   * given to the Prompter as instructions.
   */
  readonly words: string;
  /** The block, sketch or script line the item is about. A stale result may name one since gone. */
  readonly node?: NodeId;
  readonly sketch?: string;
  readonly line?: LineId;
}

/** A frame's saved check (spec 08 section 9.6). */
export interface FrameCheck {
  /**
   * A hash of what the result depends on, made by `@storystage/check`. When it no longer
   * matches, the result is stale: it still shows, but the frame isn't Checked.
   */
  readonly basis: string;
  readonly items: readonly CheckItem[];
  /** The `id`s of the flags the learner chose to keep. */
  readonly kept: readonly string[];
}

/** `scenes/<id>.json`: how a scene starts, and the method that runs it (WP8.2). */
export interface Scene {
  readonly id: SceneId;
  readonly setup: SceneSetup;
  /** The scene's script method in `program.json`. */
  readonly method: NodeId;
  /** Music on the scene's Sound view timeline, by start. Optional. Format 1.9.0. */
  readonly music?: readonly MusicCue[];
  /** Where music carried on from an earlier scene stops. Optional. Format 1.21.0. */
  readonly musicStop?: SoundStop;
  /**
   * Background sounds, such as rain, on their own line of the timeline, by start: one at a time,
   * beside the music, each as a music cue but on the effects track. Optional. Format 1.21.0.
   */
  readonly background?: readonly MusicCue[];
  /** Where a background sound carried on from an earlier scene stops. Optional. Format 1.21.0. */
  readonly backgroundStop?: SoundStop;
}

/** A whole production in memory, as read from or written to a `.storystage` file. */
export interface Production {
  readonly manifest: ProductionManifest;
  readonly program: Program;
  readonly scenes: readonly Scene[];
  readonly storyboard: Storyboard;
  readonly script: readonly ScriptLine[];
  readonly frames: readonly Frame[];
}

/** Each scene's script method, the type holding it and the problems with it (spec section 2). */
function checkSceneTypes(p: Production, problems: string[]): void {
  const index = indexProgram(p.program);
  const types = new Map(p.program.types.map((t) => [t.id, t]));
  const owners = new Map<string, SceneId>();
  for (const scene of p.scenes) {
    const at = index.get(scene.method);
    if (!at || at.node.kind !== 'method') {
      problems.push(`Scene ${scene.id}'s method ${scene.method} doesn't exist.`);
      continue;
    }
    const type = index.get(at.parent!)!.node as TypeDecl;
    if (type.extends.kind !== 'story' || type.extends.name !== 'Scene') {
      problems.push(`Scene ${scene.id}'s method isn't in a type extending Scene.`);
      continue;
    }
    const owner = owners.get(type.id);
    if (owner) problems.push(`Scenes ${owner} and ${scene.id} share a type.`);
    owners.set(type.id, scene.id);
    checkObjects(scene, type, types, problems);
  }
}

/**
 * The story type a field's type comes down from: its own, or for a learner's class (`Penguin
 * extends Animal`, decision 0074) the one its `extends` reach, by node id. With it, the Story API
 * class that type is (`classOfType`): `TextModel` is the `Text` class, and `Text` is words, no
 * class (spec 02, section 1, rule 3). Null when a type it names is missing or the chain goes
 * round, which the program's own check reports; undefined for a list, which no set-up object is.
 */
export function storyAncestor(
  ref: TypeRef,
  types: ReadonlyMap<NodeId, TypeDecl>,
): { readonly type: string; readonly class: ApiClass | null } | null | undefined {
  const seen = new Set<NodeId>();
  let at: TypeRef = ref;
  while (at.kind === 'user') {
    const type = types.get(at.type);
    if (!type || seen.has(at.type)) return null;
    seen.add(at.type);
    at = type.extends;
  }
  return at.kind === 'story' ? { type: at.name, class: classOfType(at.name) } : undefined;
}

/**
 * The scene's objects and its fields with no value of their own have to match, but for its camera
 * and its markers. So do its tracks (format 1.21.0). A marker's field (format 1.20.0) has to have its marker. A marker may have no
 * field: then no block can name it, so nothing is wrong.
 */
function checkObjects(
  scene: Scene,
  type: TypeDecl,
  types: ReadonlyMap<NodeId, TypeDecl>,
  problems: string[],
): void {
  const fields = new Map(
    type.fields.filter((f) => f.initial === null && f.name !== 'camera').map((f) => [f.name, f]),
  );
  for (const object of scene.setup.objects) {
    const field = fields.get(object.id);
    if (!field) {
      problems.push(`Scene ${scene.id} sets up ${object.id}, which has no field.`);
      continue;
    }
    fields.delete(object.id);
    // A field of a learner's class is checked by the story class it comes down from (S6, 0074).
    const ancestor = storyAncestor(field.type, types);
    if (ancestor === null)
      problems.push(
        `Scene ${scene.id}: ${object.id}'s type in code doesn't come down from a Story API class.`,
      );
    else if (ancestor !== undefined && ancestor.class !== object.class)
      problems.push(
        // 3D text is `TextModel` in code: a field of words can't be it (format 1.10.0).
        ancestor.type === 'Text' && object.class === 'Text'
          ? `Scene ${scene.id}: ${object.id} is 3D text in the set-up, but words in code: 3D text is TextModel, and Text is words.`
          : `Scene ${scene.id}: ${object.id} is a ${object.class} in the set-up and a ${ancestor.type} in code.`,
      );
  }
  const markers = new Set<string>();
  for (const { id } of scene.setup.markers) {
    if (markers.has(id)) problems.push(`Scene ${scene.id} has two markers called ${id}.`);
    markers.add(id);
  }
  const tracks = new Set<string>();
  for (const { id } of scene.setup.tracks ?? []) {
    if (tracks.has(id)) problems.push(`Scene ${scene.id} has two tracks called ${id}.`);
    tracks.add(id);
    const field = fields.get(id);
    if (!field || !isTrackField(field))
      problems.push(`Scene ${scene.id} sets up the track ${id}, which has no field.`);
  }
  for (const [name, field] of fields) {
    if (isTrackField(field)) {
      if (!tracks.has(name))
        problems.push(`Scene ${scene.id} has a track ${name} in code, but not in its set-up.`);
    } else if (!isMarkerField(field))
      problems.push(`Scene ${scene.id} has a field ${name}, but no object in its set-up.`);
    else if (!markers.has(name))
      problems.push(`Scene ${scene.id} has a marker ${name} in code, but not in its set-up.`);
  }
}

/**
 * Checks that every reference inside a production points at something that exists: scenes in
 * the running order, cards, frames, script lines and pins, and between scenes and the program
 * (spec section 2). Links to blocks aren't checked: a removed block may come back on undo. Part
 * of import hardening (WP8.4). Returns developer-facing problems; an empty list means the
 * references are sound.
 */
export function checkReferences(p: Production): string[] {
  const problems: string[] = [];
  const scenes = new Set(p.scenes.map((s) => s.id));
  const cards = new Set(p.storyboard.cards.map((c) => c.id));
  const frames = new Set(p.frames.map((f) => f.id));
  const dup = (kind: string, ids: readonly string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`Two ${kind} have the id ${id}.`);
      seen.add(id);
    }
  };
  dup(
    'scenes',
    p.scenes.map((s) => s.id),
  );
  dup(
    'frames',
    p.frames.map((f) => f.id),
  );
  dup(
    'script lines',
    p.script.map((l) => l.id),
  );
  for (const s of scenes)
    if (!SAFE_ID.test(s)) problems.push(`Scene id ${s} is not safe as a file name.`);
  for (const f of frames)
    if (!SAFE_ID.test(f)) problems.push(`Frame id ${f} is not safe as a file name.`);
  for (const { scene } of p.manifest.runningOrder)
    if (!scenes.has(scene))
      problems.push(`The running order lists scene ${scene}, which doesn't exist.`);
  for (const s of scenes) {
    const times = p.manifest.runningOrder.filter((r) => r.scene === s).length;
    if (times === 0) problems.push(`Scene ${s} is not in the running order.`);
    if (times > 1) problems.push(`Scene ${s} is in the running order twice.`);
  }
  checkSceneTypes(p, problems);
  for (const s of scenes) if (!cards.has(s)) problems.push(`Scene ${s} has no storyboard card.`);
  for (const c of cards) if (!scenes.has(c)) problems.push(`Card ${c} has no scene.`);
  const places = new Map<string, FrameId>();
  for (const f of p.frames) {
    if (!scenes.has(f.scene))
      problems.push(`Frame ${f.id} belongs to scene ${f.scene}, which doesn't exist.`);
    const place = `${f.scene} ${f.order}`;
    const other = places.get(place);
    if (other)
      problems.push(
        `Frames ${other} and ${f.id} are both at place ${f.order} in scene ${f.scene}.`,
      );
    places.set(place, f.id);
  }
  for (const l of p.script) {
    if (!scenes.has(l.scene))
      problems.push(`Line ${l.id} is under scene ${l.scene}, which doesn't exist.`);
    if (l.pinnedFrame !== null && !frames.has(l.pinnedFrame))
      problems.push(`Line ${l.id} is pinned to frame ${l.pinnedFrame}, which doesn't exist.`);
  }
  for (const a of p.manifest.audio)
    if (a.file.includes('/') || a.file.includes('\\') || a.file.startsWith('.'))
      problems.push(`Audio file name ${a.file} must be a plain name inside audio/.`);
  checkModels(p.manifest.models, problems);
  checkSounds(p, problems);
  problems.push(...pictureProblems(p, importProblem));
  return problems;
}

/** The longest credit line a sound can have: its name, a maker and the licence. */
export const SOUND_CREDIT_MAX = 400;

/** What's wrong with where a sound or a picture came from: an import's licence, credit and page. */
function importProblem(c: Pick<SoundClip, 'licence' | 'credit' | 'source'>): string | null {
  if (!IMPORT_LICENCES.includes(c.licence)) return "'s licence should be one an import may have.";
  if (c.credit.trim() === '' || c.credit.length > SOUND_CREDIT_MAX)
    return ` should have a credit line of up to ${SOUND_CREDIT_MAX} characters.`;
  if (c.source !== undefined)
    return webPage(c.source.url) === null ? "'s page should be a web address." : null;
  return needsSourcePage(c.licence) ? "'s licence needs the page it came from." : null;
}

/**
 * Imported sounds and scene music (format 1.9.0): safe ids, one of each, a file named by its id
 * and type, a trim within the file, the limits, and every cue's sound and part within its clip.
 * A shelf sound's id is only checked for its form: the shelf judges whether it has it, and one it
 * lacks plays as silence, as a missing model shows as a stand-in.
 */
function checkSounds(p: Production, problems: string[]): void {
  const clips = new Map<string, SoundClip>();
  const sounds = p.manifest.sounds ?? [];
  if (sounds.length > SOUND_LIMITS.clips)
    problems.push(`The film has more than ${SOUND_LIMITS.clips} imported sounds.`);
  let total = 0;
  for (const clip of sounds) {
    if (!SAFE_ID.test(clip.id)) problems.push(`Sound id ${clip.id} is not safe as a file name.`);
    if (clips.has(clip.id)) problems.push(`Two sounds have the id ${clip.id}.`);
    clips.set(clip.id, clip);
    if (!Object.keys(SOUND_TYPES).some((type) => clip.file === `${clip.id}.${type}`))
      problems.push(`Sound ${clip.id}'s file should be ${clip.id}.mp3, .wav or .m4a.`);
    if (!(clip.length > 0 && clip.length <= SOUND_LIMITS.seconds))
      problems.push(`Sound ${clip.id} should be up to ${SOUND_LIMITS.seconds} seconds long.`);
    if (!(clip.trim.start >= 0 && clip.trim.start < clip.trim.end && clip.trim.end <= clip.length))
      problems.push(`Sound ${clip.id}'s trim should be a part of the file.`);
    if (!(Number.isInteger(clip.bytes) && clip.bytes > 0 && clip.bytes <= SOUND_LIMITS.fileBytes))
      problems.push(`Sound ${clip.id} should be up to ${SOUND_LIMITS.fileBytes} bytes.`);
    // Where it came from (format 1.11.0).
    const licence = importProblem(clip);
    if (licence) problems.push(`Sound ${clip.id}${licence}`);
    total += clip.bytes;
  }
  if (total > SOUND_LIMITS.totalBytes)
    problems.push(`The film's imported sounds come to more than ${SOUND_LIMITS.totalBytes} bytes.`);
  for (const scene of p.scenes)
    for (const line of SOUND_LINES) {
      const cues = scene[line] ?? [];
      if (cues.length > SOUND_LIMITS.cues)
        problems.push(`Scene ${scene.id} has more than ${SOUND_LIMITS.cues} ${line} cues.`);
      cues.forEach((cue, i) => {
        const at = `Scene ${scene.id}'s ${line} cue ${i + 1}`;
        const clip = clips.get(cue.sound);
        if (!clip && !SHELF_SOUND_ID.test(cue.sound))
          problems.push(`${at} plays ${cue.sound}, which isn't an imported sound or a shelf id.`);
        const span = clip ? clip.trim.end - clip.trim.start : Infinity;
        if (!(cue.from >= 0 && cue.from < cue.to && cue.to <= span))
          problems.push(`${at} should play a part of its sound, within its trim.`);
      });
    }
}

/** Packed models: safe folders, one of each, imported only, files inside their folder. */
function checkModels(models: readonly PackedModel[], problems: string[]): void {
  const folders = new Set<string>();
  const items = new Set<string>();
  for (const { folder, item } of models) {
    if (!SAFE_ID.test(folder)) problems.push(`Model folder ${folder} is not safe as a file name.`);
    if (folders.has(folder)) problems.push(`Two models use the folder ${folder}.`);
    folders.add(folder);
    if (items.has(item.id)) problems.push(`Model ${item.id} is in the file twice.`);
    items.add(item.id);
    if (item.origin !== 'imported')
      problems.push(`Model ${item.id} is shipped with StoryStage, so it shouldn't be in the file.`);
    const files = [item.files.model, item.files.thumbnail, ...item.sketches.map((s) => s.file)];
    for (const file of files)
      if (!isPlainPath(file))
        problems.push(`Model ${item.id} names a file outside its folder: ${file}.`);
  }
}

/**
 * The `check` for an `EditSession`: an edit can't remove a scene's script method. Deleting a
 * scene is the production's own step (WP8.2, spec section 2.1).
 */
export function sceneMethodCheck(scenes: readonly Scene[]): (program: Program) => Problem[] {
  return (program) => {
    const index = indexProgram(program);
    return scenes
      .filter((scene) => !index.has(scene.method))
      .map((scene) => ({
        code: 'outside',
        message: `Scene ${scene.id}'s script method is gone.`,
        node: scene.method,
        reason: 'Every scene needs its first method, so this one has to stay.',
      }));
  };
}
