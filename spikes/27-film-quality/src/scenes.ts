/** The scenes the study times: today's stage, loaded as StoryStage loads it. */
import { createBabylonStage, type BabylonStage, type ModelSource } from '@storystage/stage/babylon';
import { BACKDROP_TEMPLATES } from '@storystage/stage';
import { backstageId, CAMERA, IDENTITY, micros, objectId } from '@storystage/story-api';
import chosen from './models.json';

export interface Shape {
  node: string;
  index: number;
  weight: number;
}
interface Chosen {
  path: string;
  joints: string[] | 'prop-only';
  mouth?: Shape[];
  blink?: Shape[];
}
export const MODELS = chosen as unknown as Record<string, Chosen>;

const BASE = new URLSearchParams(location.search).get('models') ?? './backstage/';
const ids = (kind: string) => Object.keys(MODELS).filter((id) => id.startsWith(kind));
const PEOPLE = ids('makehuman').slice(0, 5);
/** From the palest skin to the darkest. */
export const SKINS = ['p14', 'p19', 'p29', 'p22', 'p16', 'p17'].map((p) => `makehuman/Biped/${p}`);
const THINGS = ids('polyhaven');
export const TALKERS = [...ids('alice/Biped'), ...ids('osa')];
const FOUR = [
  'alice/Biped/alice-carnegie-mellon',
  'alice/Biped/witch',
  'osa/Biped/agnes',
  'osa/Biped/kyle',
];
const MOUNTAIN = 'alice/Prop/ice-mountain-default';
const FIRS = ['default', 'flipped'].map((n) => `alice/Prop/fir-tree-mountain-${n}-daylight`);
/** S4's ten, as they stood in a real film: across, away, height in metres, turn in degrees. */
const S4_TEN = [
  [-52, 62, 15, 160],
  [-22, 74, 20, 200],
  [10, 66, 14, 175],
  [38, 76, 22, 190],
  [66, 64, 16, 150],
  [-58, -60, 16, 10],
  [-28, -70, 20, -20],
  [2, -62, 13, 15],
  [30, -72, 21, 0],
  [60, -62, 15, 25],
] as const;
const FIR_TALL = 7.111;

export type SceneName =
  'yard' | 'crowd' | 'talkers' | 'four' | 'close' | 'hills' | 'firs' | 'plain' | 'skins';
export interface SceneOptions {
  lamps?: number;
  blur?: boolean;
  backdrop?: string;
  shadows?: boolean;
  /** Which way people look, in turns: 0.5 is at the camera. */
  facing?: number;
}

type Placed = {
  id: string;
  model: unknown;
  class: string;
  x: number;
  y?: number;
  z: number;
  turn?: number;
  scale?: number;
};
const LAMP = 'study/Light/lamp';

const row = (
  models: string[],
  n: number,
  apart: number,
  z: number,
  cls = 'Biped',
  name = 'p',
): Placed[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${name}${i}`,
    model: backstageId(models[i % models.length]!),
    class: cls,
    x: ((i % 10) - (Math.min(n, 10) - 1) / 2) * apart,
    z: z + Math.floor(i / 10) * 1.6,
    turn: 0.5,
  }));

/** Five people among ten of Poly Haven's things, beside the corner of a wall. */
const yard = (): Placed[] => [
  ...row(PEOPLE, 5, 1.1, 0),
  ...THINGS.map((id, i) => ({
    id: `t${i}`,
    model: backstageId(id),
    class: 'Prop',
    ...(
      [
        [-3.5, 1.1],
        [2.5, -1.3],
        [-0.9, -1.3],
        [1.7, 1.2],
        [-6.5, 4],
        [2.1, 0.9],
        [-1.9, -1.5],
        [0.6, -1.5],
        [-2.9, 0.3],
        [2.6, 1.2],
      ] as const
    ).map(([x, z]) => ({ x, z }))[i]!,
    turn: 0.4 + i * 0.07,
  })),
  {
    id: 'wall',
    model: { standIn: 'wall', size: { x: 7, y: 2.6, z: 0.2 } },
    class: 'Prop',
    x: 0,
    z: 1.9,
  },
  {
    id: 'side',
    model: { standIn: 'side wall', size: { x: 0.2, y: 2.6, z: 3 } },
    class: 'Prop',
    x: 3,
    z: 0.5,
  },
];

/** Six people with their heads side by side, whatever their height. */
const TALL = [1.431, 1.701, 1.676, 1.884, 1.408, 1.774];
const skins = (): Placed[] => row(SKINS, 6, 0.37, 0).map((p, i) => ({ ...p, y: 1.6 - TALL[i]! }));

const SCENES: Record<
  SceneName,
  { camera: [number, number, number]; tilt?: number; things: () => Placed[] }
> = {
  yard: { camera: [0, 1.7, -6.8], tilt: 0.06, things: yard },
  close: { camera: [-1.6, 1.15, -3.6], tilt: 0.12, things: yard },
  crowd: { camera: [0, 2, -8], things: () => row(PEOPLE, 10, 1.2, 0) },
  talkers: { camera: [0, 2.1, -7.5], tilt: 0.06, things: () => row(TALKERS, 20, 1.05, 0) },
  four: { camera: [0, 1.3, -4.4], things: () => row(FOUR, 4, 0.95, 0) },
  skins: { camera: [0, 1.47, -2.5], things: skins },
  plain: { camera: [0, 1.7, -6.2], things: () => row(PEOPLE, 3, 1.2, 0) },
  firs: {
    camera: [0, 1.7, -6.2],
    things: () => [
      ...row(PEOPLE, 3, 1.2, 0),
      ...S4_TEN.map(([x, z, tall, turn], i) => ({
        id: `m${i}`,
        model: backstageId(FIRS[i % 2]!),
        class: 'Prop',
        x,
        y: -1,
        z,
        scale: tall / FIR_TALL,
        turn: turn / 360,
      })),
    ],
  },
  hills: {
    camera: [0, 1.7, -6.2],
    things: () => [
      ...row(PEOPLE, 3, 1.2, 0),
      ...Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10 - 0.45) * 1.6;
        return {
          id: `m${i}`,
          model: backstageId(MOUNTAIN),
          class: 'Prop',
          x: Math.sin(a) * 170,
          z: Math.cos(a) * 170,
          scale: 4 + (i % 3),
          turn: i * 0.13,
        };
      }),
    ],
  },
};

const turned = (turns: number) => ({
  x: 0,
  y: Math.sin(turns * Math.PI),
  z: 0,
  w: Math.cos(turns * Math.PI),
});

export async function openScene(
  name: SceneName,
  canvas: HTMLCanvasElement,
  renderer: 'webgpu' | 'webgl2',
  quality: 'low' | 'standard',
  offscreen: boolean,
  { lamps = 0, blur = false, backdrop = 'grass', shadows = true, facing }: SceneOptions = {},
): Promise<BabylonStage> {
  const models: ModelSource = {
    find: (id) => {
      if (id === LAMP)
        return {
          url: '',
          joints: 'prop-only',
          light: { kind: 'point', colour: '#ffd9a0', brightness: 1, reach: 6 },
        } as never;
      const m = MODELS[id];
      return m ? ({ url: BASE + m.path, joints: m.joints } as never) : null;
    },
  };
  const stage = await createBabylonStage({ canvas, models, renderer, quality, offscreen });
  const { camera, tilt = 0, things } = SCENES[name];
  const placed = [
    ...things(),
    ...Array.from({ length: lamps }, (_, i) => ({
      id: `lamp${i}`,
      model: backstageId(LAMP),
      class: 'Prop',
      x: [0, -3, 3][i]!,
      y: 2.4,
      z: -1.4,
    })),
  ] as Placed[];
  await stage.load({
    backdrop:
      backdrop === 'lake'
        ? {
            ground: backstageId('storystage/Ground/water'),
            sky: backstageId('storystage/Sky/clearDay'),
            lighting: backstageId('storystage/Lighting/grass'),
            fog: 0.12,
          }
        : backdrop === 'night'
          ? {
              ground: backstageId('storystage/Ground/grass'),
              sky: backstageId('storystage/Sky/swamp'),
              lighting: backstageId('storystage/Lighting/night'),
              fog: 0.05,
            }
          : BACKDROP_TEMPLATES.find((t) => t.id === backdrop)!.backdrop,
    objects: placed.map((p) => ({
      id: objectId(p.id),
      model: p.model,
      class: p.class,
      transform: {
        ...IDENTITY,
        position: { x: p.x, y: p.y ?? 0, z: p.z },
        rotation: turned(p.class === 'Biped' && facing !== undefined ? facing : (p.turn ?? 0)),
        scale: { x: p.scale ?? 1, y: p.scale ?? 1, z: p.scale ?? 1 },
      },
    })),
    camera: {
      transform: {
        ...IDENTITY,
        position: { x: camera[0], y: camera[1], z: camera[2] },
        rotation: { x: Math.sin(tilt / 2), y: 0, z: 0, w: Math.cos(tilt / 2) },
      },
    },
    markers: [],
    shadows,
  } as never);
  const missing = stage.missing();
  if (missing.length) throw new Error(`missing: ${JSON.stringify(missing)}`);
  stage.schedule([
    ...(blur
      ? [
          {
            seq: 1,
            start: micros(0),
            duration: micros(0),
            style: 'beginAndEndGently',
            object: CAMERA,
            kind: 'focus',
            target: objectId('p2'),
            blur: 1,
          },
        ]
      : []),
  ] as never);
  stage.seek(micros(1));
  return stage;
}
