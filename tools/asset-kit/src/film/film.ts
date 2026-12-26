/**
 * The film file at both stages: the storyboard (script, cast, frames, and the stage set for each
 * scene's first frame, with no code), and the finished film with its code, made with the
 * production's own steps, so a file made here is one the studio could have made.
 */
import {
  idMinter,
  indexProgram,
  newProgram,
  type FieldDecl,
  type NodeId,
  type TypeDecl,
} from '@storystage/ast';
import {
  FORMAT_VERSION,
  addObject,
  addScene,
  applyProgramEdits,
  checkReferences,
  frameId,
  hasInteractiveBlocks,
  isInteractive,
  lineId,
  voiceNames,
  withSceneMusic,
  type CastVoice,
  type Frame,
  type MusicCue,
  type Production,
  type SceneId,
  type SoundMix,
} from '@storystage/production';
import {
  listener,
  seeded,
  valueOf,
  type Code,
  type Context,
  type ListenerSpec,
  type Value,
} from '@storystage/starters/build';
import {
  backstageId,
  type LightChange,
  type ObjectId,
  type SceneObjectSetup,
  type StoryClass,
  type Transform,
} from '@storystage/story-api';
import { draw, transformOf, type DrawnFrame } from './layout.ts';
import {
  objectName,
  type CastPlan,
  type PlannedFilm,
  type PlannedScene,
  type VoicePlan,
} from './plan.ts';

export interface StagedObject {
  readonly name: string;
  readonly model: string;
  readonly class: StoryClass;
  readonly transform: Transform;
  readonly opacity?: number;
  readonly paint?: string;
  readonly vehicle?: string;
  readonly light?: LightChange;
}
export type VariableSpec = {
  readonly name: string;
  readonly type: 'Number' | 'WholeNumber' | 'Text' | 'Boolean';
  readonly value: Value;
};
/** What the Production stage gives a scene, beyond what the storyboard has. */
export interface SceneCode {
  readonly objects: readonly StagedObject[];
  readonly camera: Transform;
  readonly variables: readonly VariableSpec[];
  readonly start: readonly Code[];
  readonly listeners: readonly ListenerSpec[];
  readonly music: readonly MusicCue[];
  /** For each choice with frames of its own: the scene's code, then those frames. */
  readonly paths: ReadonlyMap<string, readonly Code[]>;
}

const ARCS = {
  free: [],
  threePart: ['beginning', 'middle', 'end'],
  fivePart: ['setup', 'conflict', 'challenge', 'climax', 'resolution'],
} as const;

/** A frame's id in the file, from its name: 1.2 is `f1-2`. */
export const frameOf = (name: string) => frameId(`f${name.replace('.', '-')}`);
/** The words an object is added under, which the studio turns back into `name`. */
const spaced = (name: string) => name.replace(/([A-Z])/g, ' $1');

/** The voices each preset starts from, a different one for each of its speakers in turn. */
const SHAPES: Readonly<
  Record<VoicePlan['preset'], { bases: readonly string[]; pitch: number; speed: number }>
> = {
  woman: { bases: ['bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily'], pitch: 1, speed: 1 },
  man: { bases: ['bm_george', 'bm_lewis', 'bm_daniel', 'bm_fable'], pitch: 1, speed: 1 },
  girl: { bases: ['bf_lily', 'bf_isabella', 'bf_emma', 'bf_alice'], pitch: 1.22, speed: 1.05 },
  boy: { bases: ['bf_alice', 'bf_emma', 'bf_lily', 'bf_isabella'], pitch: 1.12, speed: 1.05 },
  'small-animal': {
    bases: ['bf_isabella', 'bf_lily', 'bf_emma', 'bf_alice'],
    pitch: 1.45,
    speed: 1.1,
  },
  animal: { bases: ['bm_fable', 'bm_daniel', 'bm_lewis', 'bm_george'], pitch: 1.15, speed: 1 },
  'big-animal': {
    bases: ['bm_george', 'bm_daniel', 'bm_lewis', 'bm_fable'],
    pitch: 0.8,
    speed: 0.9,
  },
};
export function voicesOf(
  cast: readonly CastPlan[],
  heard: ReadonlySet<string>,
): Record<string, CastVoice> {
  const used = new Map<string, number>();
  const voices: Record<string, CastVoice> = {};
  for (const c of cast) {
    const name = objectName(c.name);
    if (!c.voice || !heard.has(name)) continue;
    const shape = SHAPES[c.voice.preset];
    if (!shape)
      throw new Error(
        `${c.name}'s voice "${c.voice.preset}" isn't one of ${Object.keys(SHAPES).join(', ')}.`,
      );
    const n = used.get(c.voice.preset) ?? 0;
    used.set(c.voice.preset, n + 1);
    const pitch = c.voice.pitch ?? shape.pitch;
    voices[name] = {
      preset: c.voice.preset,
      base: c.voice.base ?? shape.bases[n % shape.bases.length]!,
      pitch,
      formant: pitch,
      speed: c.voice.speed ?? shape.speed,
      accent: 'british',
    };
  }
  return voices;
}

const typeOf = (p: Production, scene: SceneId): TypeDecl => {
  const index = indexProgram(p.program);
  const method = p.scenes.find((s) => s.id === scene)!.method;
  return index.get(index.get(method)!.parent!)!.node as TypeDecl;
};

/** Those on stage in the storyboard's film: everything in the scene's first frame. */
export const staged = (scene: PlannedScene): StagedObject[] =>
  [...scene.things.values()].flatMap((t) => {
    const place = scene.frames[0]?.places.get(t.name);
    return place
      ? [
          {
            name: t.name,
            model: t.item.id,
            class: t.item.class,
            transform: transformOf(t, place),
            ...(t.paint ? { paint: t.paint } : {}),
            ...(t.on ? { vehicle: t.on } : {}),
          },
        ]
      : [];
  });

export interface FilmMade {
  readonly production: Production;
  readonly drawn: ReadonlyMap<string, DrawnFrame>;
  /** Each scene's id in the file, by its name in the plan. */
  readonly scenes: ReadonlyMap<string, SceneId>;
}

/**
 * The film: the storyboard alone, or with each scene's code. `seconds` gives a frame's real length,
 * once the film has been played.
 */
export function makeFilm(
  film: PlannedFilm,
  code?: { readonly scenes: ReadonlyMap<string, SceneCode>; readonly mix?: SoundMix },
  seconds: ReadonlyMap<string, number> = new Map(),
): FilmMade {
  const { plan } = film;
  const random = seeded(27_12);
  let p: Production = {
    manifest: {
      format: 'storystage',
      formatVersion: FORMAT_VERSION,
      createdWith: { app: 'StoryStage', version: '0.0.0' },
      title: plan.title,
      origin: 'storystage',
      filmKind: plan.kind,
      runningOrder: [],
      audio: [],
      models: [],
      ...(code?.mix ? { mix: code.mix } : {}),
    },
    program: { ...newProgram(random), types: [] },
    scenes: [],
    storyboard: {
      logline: plan.logline,
      synopsis: plan.synopsis,
      arc: { template: plan.arc ?? 'free', parts: ARCS[plan.arc ?? 'free'] },
      cards: [],
    },
    script: [],
    frames: [],
  };
  const ids = new Map<string, SceneId>();
  const drawn = new Map<string, DrawnFrame>();
  for (const scene of film.scenes) {
    const added = addScene(p, { heading: scene.heading, label: 'Add scene' }, random);
    if (!added.ok)
      throw new Error(`Scene ${scene.plan.name} can't be added: ${added.refusal.code}.`);
    p = added.step.production;
    const id = p.scenes.at(-1)!.id;
    ids.set(scene.plan.name, id);
    for (const f of scene.frames) drawn.set(f.plan.name, draw(scene, f));
    const own = code?.scenes.get(scene.plan.name);
    const objects = own?.objects ?? staged(scene);
    // The three placed lights that shine are the first ones.
    const order = [...objects].sort((a, b) => +(b.class === 'Light') - +(a.class === 'Light'));
    for (const o of order) {
      const made = addObject(
        p,
        id,
        {
          model: backstageId(o.model),
          class: o.class,
          name: spaced(o.name),
          transform: o.transform,
        },
        `Add ${o.name}`,
        random,
      );
      if (!made.ok)
        throw new Error(`${o.name} can't be added to ${scene.plan.name}: ${made.refusal.code}.`);
      p = made.step.production;
      const got = p.scenes.find((s) => s.id === id)!.setup.objects.at(-1)!.id as string;
      if (got !== o.name)
        throw new Error(`${o.name} in ${scene.plan.name} became ${got}: choose another name.`);
    }
    const byName = new Map(objects.map((o) => [o.name, o]));
    const { ground, sky, light, fog } = scene.plan;
    p = {
      ...p,
      scenes: p.scenes.map((s) =>
        s.id !== id
          ? s
          : {
              ...s,
              setup: {
                ...s.setup,
                backdrop: {
                  ...(ground ? { ground: backstageId(`storystage/Ground/${ground}`) } : {}),
                  sky: backstageId(`storystage/Sky/${sky}`),
                  lighting: backstageId(`storystage/Lighting/${light ?? sky}`),
                  fog: fog ?? 0,
                },
                camera: { transform: own?.camera ?? drawn.get(scene.frames[0]!.plan.name)!.camera },
                objects: s.setup.objects.map((e): SceneObjectSetup => {
                  const o = byName.get(e.id)!;
                  return {
                    ...e,
                    ...(o.opacity !== undefined ? { opacity: o.opacity } : {}),
                    ...(o.paint ? { paint: o.paint } : {}),
                    ...(o.vehicle ? { vehicle: o.vehicle as ObjectId } : {}),
                    ...(o.light ? { light: o.light } : {}),
                  };
                }),
              },
            },
      ),
    };
  }
  p = {
    ...p,
    storyboard: {
      ...p.storyboard,
      cards: p.storyboard.cards.map((card) => {
        const scene = film.scenes.find((s) => ids.get(s.plan.name) === card.id)!;
        const cast = [...scene.things.values()]
          .filter((t) => t.role === 'cast')
          .map((t) => backstageId(t.item.id));
        return { ...card, cast: [...new Set(cast)], arcPart: scene.plan.part ?? null };
      }),
    },
  };

  const links = new Map<string, NodeId[]>();
  for (const scene of film.scenes) {
    const own = code?.scenes.get(scene.plan.name);
    if (!own) continue;
    const id = ids.get(scene.plan.name)!;
    const context = (): Context => ({
      program: p.program,
      type: typeOf(p, id),
      mint: idMinter(p.program, random),
      scenes: ids,
      links,
      scope: new Map(),
    });
    const edit = (edits: Parameters<typeof applyProgramEdits>[1], what: string) => {
      const applied = applyProgramEdits(p, edits);
      if ('code' in applied)
        throw new Error(`Scene ${scene.plan.name}, ${what}: ${JSON.stringify(applied)}`);
      p = { ...p, program: applied.program };
    };
    for (const v of own.variables) {
      const c = context();
      const node: FieldDecl = {
        id: c.mint(),
        kind: 'field',
        name: v.name,
        type: { kind: 'story', name: v.type },
        initial: valueOf(c, v.value, v.type, v.name),
      };
      edit(
        [
          {
            kind: 'declare',
            label: 'Variable',
            parent: c.type.id,
            index: c.type.fields.length,
            node,
          },
        ],
        v.name,
      );
    }
    const c = context();
    const method = p.scenes.find((s) => s.id === id)!.method;
    edit(
      own.start.map((k, index) => ({
        kind: 'insert',
        label: 'Film',
        parent: method,
        slot: 'body',
        index,
        node: k(c),
      })),
      'its code',
    );
    for (const l of own.listeners) {
      const at = context();
      const node = listener(l)(at);
      edit(
        [
          {
            kind: 'declare',
            label: 'Film',
            parent: at.type.id,
            index: at.type.listeners.length,
            node,
          },
        ],
        l.event,
      );
    }
  }

  const pinned = new Map<string, string>();
  const frames = film.scenes.flatMap((scene) =>
    scene.frames.map((f, order): Frame => {
      for (const n of f.plan.lines ?? []) pinned.set(scene.lines[n - 1]!.id, f.plan.name);
      return {
        id: frameOf(f.plan.name),
        scene: ids.get(scene.plan.name)!,
        order,
        caption: f.plan.caption,
        shot: f.plan.shot,
        lengthSeconds: seconds.get(f.plan.name) ?? f.plan.seconds,
        sketches: drawn.get(f.plan.name)!.sketches,
        links: links.get(f.plan.name) ?? [],
      };
    }),
  );
  const script = film.scenes.flatMap((scene) =>
    scene.lines.map((l) => ({
      ...l,
      id: lineId(l.id),
      scene: ids.get(scene.plan.name)!,
      pinnedFrame: pinned.has(l.id) ? frameOf(pinned.get(l.id)!) : null,
    })),
  );
  p = { ...p, frames, script };
  for (const scene of film.scenes) {
    const music = code?.scenes.get(scene.plan.name)?.music ?? [];
    if (music.length) p = withSceneMusic(p, ids.get(scene.plan.name)!, music);
  }
  const voices = voicesOf(plan.cast, voiceNames(p));
  if (Object.keys(voices).length) p = { ...p, manifest: { ...p.manifest, voices } };
  if (!isInteractive(p) && hasInteractiveBlocks(p.program))
    throw new Error('The film waits for its viewer, so its "kind" must be interactive.');
  const problems = checkReferences(p);
  if (problems.length) throw new Error(problems.join(' '));
  return { production: p, drawn, scenes: ids };
}
