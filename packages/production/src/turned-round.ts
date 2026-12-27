/**
 * Films made before a joint's own axes were put right on models that face away (issue 1441). On
 * those, forwards and backwards, and rolling left and right, went the wrong way. The stage now has
 * them right, so an older film's joints are changed as it opens to look the same (the owner's
 * choice, 27 Dec 2026): the blocks' words (S6's part), and the saved poses here.
 */
import { isTurnedRound } from '@storystage/backstage';
import type { JointName, Quat, SceneObjectSetup } from '@storystage/story-api';
import { ZIP_LAYOUT, type PackedModel, type Scene } from './types.ts';

/** Whether an object's model is one of them. */
export type TurnedRound = (model: SceneObjectSetup['model']) => boolean;

/**
 * Every character of these makers that was in Backstage by format 1.20.0 is one: 95 avatars and
 * 189 of Alice's. No other shipped model is. `bending-shipped.test.ts` in the asset
 * kit checks this against the files.
 */
const SHIPPED = /^(osa\/Biped|alice\/(Biped|Flyer|Quadruped|Slitherer|Swimmer))\//;

/** A binary glTF's JSON, or null if it isn't one. A film's files come from anywhere. */
function glbJson(bytes: Uint8Array): unknown {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) return null;
  const end = 20 + view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || end > bytes.length) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, end)));
  } catch {
    return null;
  }
}

/**
 * Which of a film's models were turned round: Backstage's by their ids, and the film's own by their
 * files. Each file is read once, however many objects share it.
 */
export function turnedRoundIn(
  packed: readonly PackedModel[],
  file: (path: string) => Uint8Array | undefined,
): TurnedRound {
  const own = new Set(
    packed
      .filter(({ folder, item }) => {
        const bytes = file(ZIP_LAYOUT.model(folder, item.files.model));
        return bytes !== undefined && isTurnedRound(glbJson(bytes));
      })
      .map(({ item }) => item.id as string),
  );
  return (model) => typeof model === 'string' && (own.has(model) || SHIPPED.test(model));
}

/** A joint's turn that looks the same once its axes have been turned round. */
const otherWay = ({ x, y, z, w }: Quat): Quat => ({ x: -x || 0, y, z: -z || 0, w });

/** The scenes, with each saved pose of a model that was turned round looking as it did. */
export function posesTheOtherWay(
  scenes: readonly Scene[],
  turnedRound: TurnedRound,
): readonly Scene[] {
  const posed = (o: SceneObjectSetup) => o.joints !== undefined && turnedRound(o.model);
  return scenes.map((scene) =>
    scene.setup.objects.some(posed)
      ? {
          ...scene,
          setup: {
            ...scene.setup,
            objects: scene.setup.objects.map((o) =>
              posed(o)
                ? {
                    ...o,
                    joints: Object.fromEntries(
                      Object.entries(o.joints!).map(([j, q]) => [j as JointName, otherWay(q)]),
                    ),
                  }
                : o,
            ),
          },
        }
      : scene,
  );
}
