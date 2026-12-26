/**
 * The plan of a film (`film.json`), which Claude writes from a Fountain script and the kit turns
 * into a storyboard and, once that's approved, into the finished film.
 *
 * Everyone is placed once, in metres on the scene's floor, and the camera with them. The storyboard's
 * drawings are worked out from that, and the stage is set from it too, so the two can't disagree.
 *
 * The floor, as the audience sees it from the front: `[across, back]`, in metres from the middle of
 * the scene. Across is to the picture's right, back is away from the audience. A turn of 0 faces
 * the audience, 90 the picture's right, -90 its left, and 180 away.
 */
import { readFountain, type FountainScript, type ScriptLine } from '@storystage/production';
import type { ShotType, StoryClass } from '@storystage/story-api';
import { GROUNDS, SKIES, type CatalogueItem } from './catalogue.ts';

export interface PlacePlan {
  readonly at: readonly [across: number, back: number];
  /** Degrees, or the name of whoever or whatever they face, in a frame's places. */
  readonly turn?: number | string;
  /** Metres off the ground. */
  readonly up?: number;
  /** Degrees the whole body leans forward (minus: back), as in flying or falling. For this frame. */
  readonly lean?: number;
  /** Which storyboard drawing to use, for a person: it changes the drawing alone, not the film. */
  readonly pose?: 'walk' | 'point' | 'sit';
}

export interface CastPlan {
  /** The speaker's name in the script, or a name for somebody who never speaks. */
  readonly name: string;
  /** A Backstage id, or the name learners see. */
  /** Everybody but a voice with nobody to see (`unseen`) has one. */
  readonly model?: string;
  /** Heard and never seen: a narrator, a voice on the radio. */
  readonly unseen?: boolean;
  /** Metres; Backstage's own height without it. */
  readonly height?: number;
  readonly paint?: string;
  readonly voice?: VoicePlan;
  /** Others that would do, for the person to choose from: Backstage ids or names. */
  readonly others?: readonly string[];
  readonly why?: string;
  /** Rides on another one all through: worn wings, a hat. It's placed wherever they are. */
  readonly on?: string;
  /** How far above their feet it goes, in metres. Without it, as high as worn wings sit. */
  readonly lift?: number;
}
export interface VoicePlan {
  readonly preset: 'woman' | 'man' | 'girl' | 'boy' | 'small-animal' | 'animal' | 'big-animal';
  readonly base?: string;
  readonly pitch?: number;
  readonly speed?: number;
}

export interface CameraPlan {
  /** How many metres of the scene the picture's width shows, where its subject stands. */
  readonly width?: number;
  /** Degrees round the subject: 0 from the front, positive from the picture's right. */
  readonly round?: number;
  /** Degrees above the subject; negative looks up at it. */
  readonly above?: number;
  /** Aim here in place of the subjects' middle: `[across, back, up]`. */
  readonly aim?: readonly [number, number, number];
}

export interface FramePlan {
  readonly name: string;
  readonly shot: ShotType;
  /** Whom the shot is of: the first is the main one. */
  readonly on: readonly string[];
  readonly camera?: CameraPlan;
  /** Who has moved since the frame before, or is new. Everyone else stays where they were. */
  readonly places?: Readonly<Record<string, PlacePlan>>;
  /** Who is out of the picture from here on. */
  readonly gone?: readonly string[];
  /** There, and hidden at the end of this frame: a fire not lit yet. The drawing leaves it out. */
  readonly hidden?: readonly string[];
  /** The script's lines in this scene, by number, that this frame shows. */
  readonly lines?: readonly number[];
  readonly seconds: number;
  readonly caption: string;
  /** For the review page: what will move, and what will be seen and heard. */
  readonly action?: string;
  readonly cameraMove?: string;
  readonly effects?: string;
  readonly sound?: string;
  /** Shown only after this choice of the viewer's (a `viewer` entry's name). */
  readonly after?: string;
}

export interface ViewerPlan {
  readonly name: string;
  /** In plain words, for the page: "Clicks the door". */
  readonly does: string;
  readonly event:
    | { readonly click: readonly string[] }
    | { readonly key: string }
    | { readonly arrow: 'left' | 'right' | 'up' | 'down' };
  /**
   * `choice`: the scene waits for it, and only the first one made counts. `extra`: something small
   * that can happen at any time, and the story carries on.
   */
  readonly kind: 'choice' | 'extra';
  /** For a choice: the scene it leads to, after any frames of its own (`after`). */
  readonly goes?: string;
  /** Who thought of it, so the writer can see which choices aren't in the script. */
  readonly from: 'script' | 'suggested';
}

export interface ScenePlan {
  readonly name: string;
  readonly part?: string;
  /** Names from the tool's `backdrops` list. No ground is space. */
  readonly ground?: string;
  readonly sky: string;
  readonly light?: string;
  readonly fog?: number;
  /** What stays where it is: `{ "tree": { "model": …, "at": [3, 4] } }`. */
  readonly set?: Readonly<Record<string, SetPlan>>;
  readonly frames: readonly FramePlan[];
  readonly viewer?: readonly ViewerPlan[];
  /** In an interactive film: the scene after this one, or `"end"` for an ending. */
  readonly next?: string;
}
export interface SetPlan extends PlacePlan {
  readonly model: string;
  readonly height?: number;
  readonly paint?: string;
}

export interface FilmPlan {
  readonly title: string;
  readonly kind: 'linear' | 'interactive';
  readonly logline: string;
  readonly synopsis: string;
  readonly arc?: 'threePart' | 'fivePart' | 'free';
  /** The Fountain file, beside this one. */
  readonly script: string;
  readonly cast: readonly CastPlan[];
  readonly scenes: readonly ScenePlan[];
}

/** Metres on the floor, and which way it faces. */
export interface Place {
  readonly across: number;
  readonly back: number;
  readonly up: number;
  readonly turn: number;
  readonly lean?: number;
  readonly pose: string | null;
}

/** Something in a scene, with everything known about it. */
export interface Thing {
  readonly name: string;
  readonly item: CatalogueItem;
  readonly height: number;
  readonly scale: number;
  readonly role: 'cast' | 'set';
  readonly paint?: string;
  readonly on?: string;
  readonly lift?: number;
}
export interface PlannedFrame {
  readonly plan: FramePlan;
  /** Everyone in the picture's reach, by name. */
  readonly places: ReadonlyMap<string, Place>;
}
export interface PlannedScene {
  readonly plan: ScenePlan;
  readonly heading: string;
  readonly lines: readonly ScriptLine[];
  readonly things: ReadonlyMap<string, Thing>;
  readonly frames: readonly PlannedFrame[];
  /** Who is heard in it and never seen. */
  readonly unseen: readonly string[];
}
export interface PlannedFilm {
  readonly plan: FilmPlan;
  readonly scenes: readonly PlannedScene[];
}

/** The speaker's name as the studio names an object: "Old Tom" is `oldTom`. */
export const objectName = (name: string): string =>
  // Already as the film's code has it.
  /^[a-z][a-z0-9]*[A-Z][a-zA-Z0-9]*$/.test(name)
    ? name
    : name
        .normalize('NFKD')
        .replace(/[^\p{L}\p{N} ]/gu, '')
        .trim()
        .toLowerCase()
        .replace(/ +(\p{L}|\p{N})/gu, (_, c: string) => c.toUpperCase());

/** The people, animals and vehicles whose way of standing the storyboard and the check go by. */
export const LIVING: readonly StoryClass[] = [
  'Biped',
  'Quadruped',
  'Flyer',
  'Swimmer',
  'Slitherer',
];

/** Where wings are worn, as a share of the wearer's height. */
const WORN = 0.6;

/** Notes a writer leaves for an interactive film: `[[Viewer: clicks the door]]`. */
const VIEWER_NOTE = /\[\[\s*viewer\s*:\s*([^\]]+?)\s*\]\]/gi;

/** The script, and the viewer's notes taken out of it, with the scene each was in (from 0). */
export function readScript(text: string): {
  script: FountainScript | null;
  problem?: string;
  notes: { scene: number; words: string }[];
} {
  const notes: { scene: number; words: string }[] = [];
  let scene = -1;
  let blank = true;
  const kept: string[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (blank && /^\s*(?:(?:INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]|\.(?!\.))/i.test(line)) scene++;
    let had = false;
    const rest = line.replace(VIEWER_NOTE, (_, words: string) => {
      had = true;
      notes.push({ scene: Math.max(0, scene), words });
      return '';
    });
    // A line that was only the note goes, so it leaves no gap in a speech.
    if (had && !rest.trim()) continue;
    kept.push(had ? rest.trimEnd() : line);
    blank = !line.trim();
  }
  let scenes = 0;
  let lines = 0;
  const read = readFountain(kept.join('\n'), {
    scene: () => `s${++scenes}` as never,
    line: () => `l${++lines}` as never,
  });
  return read.ok
    ? { script: read.script, notes }
    : { script: null, problem: `${read.problem.code} (${read.problem.limit})`, notes };
}

const isPair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const isList = (v: unknown): boolean => Array.isArray(v);
const SHOTS = ['wide', 'medium', 'closeUp', 'overTheShoulder', 'follow', 'twoShot'];

/** The plan read against its script and Backstage, or everything that's wrong with it. */
export function planFilm(
  plan: FilmPlan,
  script: FountainScript,
  find: (model: string) => CatalogueItem | string,
): { film: PlannedFilm | null; problems: string[] } {
  const problems: string[] = [];
  const wrong = (where: string, what: string) => problems.push(`${where}: ${what}`);
  if (!plan.title?.trim()) wrong('The film', 'needs a title.');
  if (plan.kind !== 'linear' && plan.kind !== 'interactive')
    wrong('The film', '"kind" is linear or interactive.');
  for (const k of ['logline', 'synopsis'] as const)
    if (!plan[k]?.trim())
      wrong('The film', `needs a ${k}, in the writer's words or agreed with them.`);
  if ((plan.logline?.length ?? 0) > 200) wrong('The logline', 'is over 200 characters.');
  if ((plan.synopsis?.length ?? 0) > 1000) wrong('The synopsis', 'is over 1,000 characters.');
  if (!isList(plan.cast) || !isList(plan.scenes))
    return { film: null, problems: [...problems, 'The film: needs "cast" and "scenes" lists.'] };
  if (plan.scenes.length !== script.scenes.length)
    wrong(
      'The film',
      `the script has ${script.scenes.length} scenes, and the plan has ${plan.scenes.length}. They go in the same order.`,
    );

  const thing = (
    where: string,
    name: string,
    o: { model?: string; height?: number; paint?: string; on?: string; lift?: number },
    role: Thing['role'],
  ): Thing | null => {
    const item = find(String(o.model ?? ''));
    if (typeof item === 'string') {
      wrong(where, item);
      return null;
    }
    if (o.height !== undefined && !(o.height > 0 && o.height < 200)) {
      wrong(where, 'its height should be in metres.');
      return null;
    }
    const height = o.height ?? item.size.height;
    return {
      name,
      item,
      height,
      scale: item.size.height ? height / item.size.height : 1,
      role,
      ...(o.paint ? { paint: o.paint } : {}),
      ...(o.on ? { on: objectName(o.on) } : {}),
      ...(o.lift !== undefined ? { lift: o.lift } : {}),
    };
  };

  const cast = new Map<string, Thing>();
  const unseen = new Set<string>();
  for (const c of plan.cast) {
    const name = objectName(c.name ?? '');
    if (!/^\p{L}/u.test(name)) {
      wrong('The cast', `"${c.name}" needs a name that starts with a letter.`);
      continue;
    }
    if (cast.has(name)) wrong('The cast', `${c.name} is there twice.`);
    if (c.unseen) {
      if (c.model) wrong(`${c.name}`, 'is unseen, so has no model.');
      if (!c.voice) wrong(`${c.name}`, 'is only heard, so needs a voice.');
      unseen.add(name);
      continue;
    }
    const made = thing(`${c.name}`, name, c, 'cast');
    if (made) cast.set(name, made);
  }
  for (const c of cast.values())
    if (c.on && !cast.has(c.on)) wrong(c.name, `rides on ${c.on}, who isn't in the cast.`);
  const speakers = new Set(script.lines.flatMap((l) => (l.character ? [l.character] : [])));
  for (const s of speakers)
    if (!cast.has(objectName(s)) && !unseen.has(objectName(s)))
      wrong(
        'The cast',
        `${s} speaks in the script and has no model. For a voice nobody sees, such as a narrator, give it "unseen": true.`,
      );

  const names = new Set<string>();
  const sceneNames = new Set(plan.scenes.map((s) => s.name));
  const scenes = plan.scenes.map((scene, n): PlannedScene => {
    const where = `Scene ${n + 1} (${scene.name})`;
    if (!/^[a-z][a-zA-Z0-9]{0,20}$/.test(scene.name ?? ''))
      wrong(where, 'its name should be one short word in lower case.');
    if (scene.ground !== undefined && !GROUNDS.includes(scene.ground))
      wrong(where, `there's no ground "${scene.ground}". The grounds are ${GROUNDS.join(', ')}.`);
    for (const k of ['sky', 'light'] as const)
      if ((k === 'sky' || scene.light !== undefined) && !SKIES.includes(scene[k] ?? ''))
        wrong(where, `there's no ${k} "${scene[k] ?? ''}". They are ${SKIES.join(', ')}.`);
    if (scene.fog !== undefined && !(scene.fog >= 0 && scene.fog <= 1))
      wrong(where, 'its fog is from 0 to 1.');
    const id = script.scenes[n]?.id;
    const lines = script.lines.filter((l) => l.scene === id);
    const things = new Map<string, Thing>();
    const places = new Map<string, Place>();
    const read = (at: string, p: PlacePlan, was?: Place): Place | null => {
      if (!isPair(p.at)) {
        wrong(at, 'needs "at": [metres across, metres back].');
        return null;
      }
      return {
        across: p.at[0],
        back: p.at[1],
        up: p.up ?? 0,
        turn: (typeof p.turn === 'number' ? p.turn : undefined) ?? was?.turn ?? 0,
        ...(p.lean ? { lean: p.lean } : {}),
        pose: p.pose ?? null,
      };
    };
    for (const [key, s] of Object.entries(scene.set ?? {})) {
      const name = objectName(key);
      if (cast.has(name)) wrong(where, `${key} is in the set and in the cast.`);
      const made = thing(`${where}, ${key}`, name, s, 'set');
      const at = read(`${where}, ${key}`, s);
      if (made && at) {
        things.set(name, made);
        places.set(name, at);
      }
    }
    if (!scene.frames?.length) wrong(where, 'needs at least one frame.');
    const viewer = new Map((scene.viewer ?? []).map((v) => [v.name, v]));
    if (viewer.size && plan.kind === 'linear')
      wrong(where, 'has choices for the viewer, so the film\'s "kind" must be interactive.');
    const shown = new Set<number>();
    // Each choice's frames go on from the end of the scene's own, not from another choice's.
    let main: Map<string, Place> | null = null;
    let after: string | undefined;
    const frames = (scene.frames ?? []).map((f): PlannedFrame => {
      const at = `Frame ${f.name}`;
      if (!/^\d+\.\d+[a-z]?$/.test(f.name ?? ''))
        wrong(at, 'its name should be like 1.2, or 1.2b.');
      if (names.has(f.name)) wrong(at, 'is there twice.');
      names.add(f.name);
      if (!SHOTS.includes(f.shot)) wrong(at, `its shot should be one of ${SHOTS.join(', ')}.`);
      if (!(f.seconds >= 1 && f.seconds <= 30)) wrong(at, 'should last from 1 to 30 seconds.');
      if (!f.caption?.trim()) wrong(at, 'needs a caption.');
      else if (f.caption.length > 200) wrong(at, 'its caption is over 200 characters.');
      if (f.after !== after) {
        if (f.after === undefined) wrong(at, "comes after a choice's frames, so say which choice.");
        else if (!viewer.has(f.after)) wrong(at, `there's no choice called ${f.after}.`);
        main ??= new Map(places);
        for (const k of places.keys()) if (!main.has(k)) places.delete(k);
        for (const [k, p] of main) places.set(k, p);
        after = f.after;
      }
      for (const [key, p] of Object.entries(f.places ?? {})) {
        const name = objectName(key);
        const who = cast.get(name) ?? things.get(name);
        if (!who) {
          wrong(at, `places ${key}, who isn't in the cast or the set.`);
          continue;
        }
        things.set(name, who);
        const place = read(`${at}, ${key}`, p, places.get(name));
        if (place) places.set(name, place);
      }
      // Facing somebody waits until everybody in the frame has their place.
      for (const [key, p] of Object.entries(f.places ?? {})) {
        if (typeof p.turn !== 'string') continue;
        const [name, to] = [objectName(key), places.get(objectName(p.turn))];
        const from = places.get(name);
        if (!to) wrong(at, `${key} turns to ${p.turn}, who isn't placed.`);
        else if (from)
          places.set(name, {
            ...from,
            turn: Math.round(
              (Math.atan2(to.across - from.across, from.back - to.back) * 180) / Math.PI,
            ),
          });
      }
      for (const g of f.gone ?? []) places.delete(objectName(g));
      for (const h of f.hidden ?? []) {
        const name = objectName(h);
        if (!cast.has(name) && !things.has(name))
          wrong(at, `hides ${h}, who isn't in the cast or the set.`);
        else if ((f.on ?? []).some((o) => objectName(o) === name))
          wrong(at, `is a shot of ${h}, who is hidden in it.`);
      }
      // Somebody's wings and hat go where they go.
      for (const c of cast.values()) {
        if (!c.on) continue;
        const wearer = places.get(c.on);
        if (wearer) {
          things.set(c.name, c);
          const lift = c.lift ?? WORN * cast.get(c.on)!.height;
          const [lean, way] = [((wearer.lean ?? 0) * Math.PI) / 180, (wearer.turn * Math.PI) / 180];
          const ahead = lift * Math.sin(lean);
          places.set(c.name, {
            ...wearer,
            across: wearer.across + ahead * Math.sin(way),
            back: wearer.back - ahead * Math.cos(way),
            up: wearer.up + lift * Math.cos(lean),
            pose: null,
          });
        } else places.delete(c.name);
      }
      for (const o of f.on ?? [])
        if (!places.has(objectName(o))) wrong(at, `is a shot of ${o}, who isn't placed yet.`);
      if (!f.on?.length && !f.camera?.aim) wrong(at, 'needs "on": whom the shot is of.');
      for (const l of f.lines ?? []) {
        const line = lines[l - 1];
        if (!line) wrong(at, `the scene has no line ${l}. It has ${lines.length}.`);
        else if (shown.has(l)) wrong(at, `line ${l} is on another frame already.`);
        else if (
          line.character &&
          !places.has(objectName(line.character)) &&
          !unseen.has(objectName(line.character))
        )
          wrong(at, `${line.character} says line ${l}, and isn't in the scene yet.`);
        shown.add(l);
      }
      return { plan: f, places: new Map(places) };
    });
    lines.forEach((l, i) => {
      if (l.kind === 'dialogue' && !shown.has(i + 1))
        wrong(where, `line ${i + 1} (${l.character}: "${l.text.slice(0, 40)}") is on no frame.`);
    });
    checkViewer(scene, where, things, wrong, sceneNames);
    return {
      plan: scene,
      heading: script.scenes[n]?.heading ?? scene.name,
      lines,
      things,
      frames,
      unseen: [...unseen].filter((u) =>
        lines.some((l) => l.character && objectName(l.character) === u),
      ),
    };
  });
  if (plan.kind === 'interactive') checkPaths(plan, wrong);
  return { film: problems.length ? null : { plan, scenes }, problems };
}

function checkViewer(
  scene: ScenePlan,
  where: string,
  things: ReadonlyMap<string, Thing>,
  wrong: (where: string, what: string) => void,
  scenes: ReadonlySet<string>,
) {
  const used = new Map<string, string>();
  for (const v of scene.viewer ?? []) {
    const at = `${where}, the choice ${v.name}`;
    if (!/^[a-z][a-zA-Z0-9]{0,20}$/.test(v.name ?? ''))
      wrong(at, 'needs one short word as its name.');
    if (!v.does?.trim()) wrong(at, 'needs "does", in plain words for the page.');
    if (v.kind !== 'choice' && v.kind !== 'extra') wrong(at, '"kind" is choice or extra.');
    if (v.from !== 'script' && v.from !== 'suggested') wrong(at, '"from" is script or suggested.');
    const own = scene.frames.some((f) => f.after === v.name);
    if (v.kind === 'extra' && (v.goes || own))
      wrong(at, "is an extra, so it can't lead anywhere. Make it a choice.");
    if (v.goes && !scenes.has(v.goes)) wrong(at, `there's no scene ${v.goes}.`);
    const e = v.event ?? {};
    const keys =
      'click' in e
        ? e.click.map((o) => `clicking ${objectName(o)}`)
        : 'key' in e
          ? [`the key ${e.key}`]
          : 'arrow' in e
            ? [`the ${e.arrow} arrow`]
            : [];
    if (!keys.length) wrong(at, 'needs "event": click, key or arrow.');
    if ('click' in e)
      for (const o of e.click)
        if (!things.has(objectName(o))) wrong(at, `${o} isn't in this scene to click.`);
    for (const k of keys) {
      if (used.has(k)) wrong(at, `${k} is ${used.get(k)}'s already.`);
      used.set(k, v.name);
    }
  }
}

/** Every scene can be reached, and every path comes to an end. */
function checkPaths(plan: FilmPlan, wrong: (where: string, what: string) => void) {
  const names = plan.scenes.map((s) => s.name);
  const leads = new Map<string, Set<string>>();
  const ends = new Set<string>();
  plan.scenes.forEach((s, i) => {
    const where = `Scene ${i + 1} (${s.name})`;
    const choices = (s.viewer ?? []).filter((v) => v.kind === 'choice');
    const last = i === plan.scenes.length - 1;
    const to = new Set<string>();
    if (s.next && s.next !== 'end' && !names.includes(s.next))
      wrong(where, `there's no scene ${s.next} to go to next.`);
    if (choices.length && s.next && s.next !== 'end')
      wrong(where, 'waits for a choice, so each choice says where it goes, not the scene.');
    for (const v of choices)
      if (v.goes) to.add(v.goes);
      else wrong(`${where}, the choice ${v.name}`, 'needs "goes": the scene it leads to.');
    if (s.next === 'end') {
      ends.add(s.name);
      // The film plays its scenes in order, so an ending would run on into the next one.
      if (!last && !choices.length)
        wrong(
          where,
          'is an ending with scenes after it, so it has to wait there: give it a choice such as "Clicks to play again".',
        );
    } else if (!choices.length) {
      if (s.next) to.add(s.next);
      else if (last) ends.add(s.name);
      else to.add(names[i + 1]!);
    }
    leads.set(s.name, to);
  });
  const seen = new Set<string>();
  const go = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const to of leads.get(name) ?? []) go(to);
  };
  if (names[0]) go(names[0]);
  for (const n of names) if (!seen.has(n)) wrong(`Scene ${n}`, 'no path leads to it.');
  if (!ends.size) wrong('The film', 'has no ending: give its last scenes "next": "end".');
  // Back from the endings: a scene that can't get to one traps its viewer.
  const out = new Set(ends);
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, to] of leads)
      if (!out.has(name) && [...to].some((t) => out.has(t))) {
        out.add(name);
        grew = true;
      }
  }
  for (const n of names) if (!out.has(n)) wrong(`Scene ${n}`, 'no path from it reaches an ending.');
  if (!plan.scenes.some((s) => s.viewer?.length))
    wrong('The film', 'is interactive, and gives its viewer nothing to do.');
}
