/** The page the recorder opens: it plays one move on the real stage and gives back its frames. */
import {
  IDENTITY,
  SCENE,
  backstageId,
  objectId,
  type Micros,
  type SceneSetup,
  type StageCommand,
  type StageQuery,
  type Vec3,
} from '@storystage/story-api';
import { createBabylonStage, modelsFromManifest } from '@storystage/stage/babylon';
import type { BackstageManifest } from '@storystage/backstage';
import type { Shot } from '../src/shots.ts';

const manifest = (await (await fetch('/backstage.json')).json()) as BackstageManifest;
const canvas = document.createElement('canvas'); // never on the page, as an export's isn't
/** A marker this far off, in metres, to ask how fast the character walks. */
const FAR = 1000;
const who = objectId('who');

export interface Look {
  readonly character: string;
  readonly pebble: string;
  readonly size: number;
  readonly paper: string;
  /** False to leave the pebbles out, to see where the character itself is. */
  readonly pebbles: boolean;
}
/** Pebbles pass this many to a cycle of the walk, so the last frame leads back to the first. */
const TO_A_CYCLE = 2;
/** How far to each side of the walker they lie, in metres. */
const ROWS = [-0.55, 0.5];

/** Every frame of a shot, one after another: `size` by `size`, red, green, blue, alpha. */
async function record(shot: Shot, look: Look) {
  canvas.width = look.size;
  canvas.height = look.size;
  const stage = await createBabylonStage({
    canvas,
    models: modelsFromManifest(manifest, ''),
    offscreen: true,
    renderer: 'webgl2',
  });
  const person = {
    id: who,
    model: backstageId(look.character),
    class: 'Biped' as const,
    transform: { ...IDENTITY, rotation: shot.facing },
  };
  const setup = (pebbles: SceneSetup['objects']): SceneSetup => ({
    backdrop: {},
    objects: [person, ...pebbles],
    camera: { transform: shot.camera, fieldOfViewDegrees: shot.lens },
    markers: [{ id: 'far', transform: { ...IDENTITY, position: { x: 0, y: 0, z: FAR } } }],
    shadows: false,
  });
  await stage.load(setup([]));
  const pebbles: { id: ReturnType<typeof objectId>; from: Vec3; by: Vec3 }[] = [];
  if (shot.going && look.pebbles) {
    // As fast as the stage itself walks this character this way, so its feet keep to the ground.
    const { way, to, cycle } = shot.going;
    const { value } = stage.answer({
      kind: 'naturalDuration',
      action: { object: who, kind: 'walk', to: objectId('far'), gait: 'walk', way },
      at: 0 as Micros,
    } as unknown as StageQuery);
    const stride = (FAR / (Number(value) / 1_000_000)) * cycle;
    const gone = (stride * shot.length) / (cycle * 1_000_000);
    const by = { x: -to.x * gone, y: 0, z: -to.z * gone };
    const gap = stride / TO_A_CYCLE;
    ROWS.forEach((side, row) => {
      for (let d = -4; d < gone + 4; d += gap) {
        const along = d + (row * gap) / 2;
        pebbles.push({
          id: objectId(`pebble${pebbles.length}`),
          from: { x: to.x * along + to.z * side, y: 0, z: to.z * along - to.x * side },
          by,
        });
      }
    });
    await stage.load(
      setup(
        pebbles.map((p) => ({
          id: p.id,
          model: backstageId(look.pebble),
          class: 'Prop',
          transform: { ...IDENTITY, position: p.from, scale: { x: 1.4, y: 1.4, z: 1.4 } },
        })),
      ),
    );
  }
  const missing = stage.missing();
  if (missing.length > 0) throw new Error(`Missing: ${JSON.stringify(missing)}`);
  let seq = 0;
  const plain = { duration: 0 as Micros, style: 'beginAndEndAbruptly' as const };
  const commands = [
    {
      ...plain,
      seq: seq++,
      start: 0 as Micros,
      object: SCENE,
      kind: 'atmosphere',
      colour: look.paper,
    },
    ...pebbles.map((p) => ({
      ...plain,
      seq: seq++,
      start: 0 as Micros,
      duration: shot.length as Micros,
      object: p.id,
      kind: 'translate',
      by: p.by,
      space: 'scene',
    })),
    ...shot.commands.map((c) => ({ ...plain, seq: seq++, object: who, ...c })),
  ] as unknown as StageCommand[];
  stage.schedule(commands);
  const frames: string[] = [];
  for (const at of shot.times) {
    stage.seek(at as Micros);
    const { data } = await stage.renderFrame();
    let text = '';
    for (let i = 0; i < data.length; i += 0x8000)
      text += String.fromCharCode(...data.subarray(i, i + 0x8000));
    frames.push(btoa(text));
  }
  stage.dispose();
  return frames;
}

const recorder = { record };
export type Recorder = typeof recorder;
Object.assign(window, { recorder });
