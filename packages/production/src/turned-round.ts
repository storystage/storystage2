/**
 * Films made before a joint's own axes were put right on models that face away (issue 1441). On
 * those, forwards and backwards, and rolling left and right, went the wrong way. The stage now has
 * them right, so an older film's joints are changed as it opens to look the same (the owner's
 * choice, 27 Dec 2026): the blocks' words (S6's part), and the saved poses here.
 */
import { isTurnedRound } from '@storystage/backstage';
import type { JointName, Quat, SceneObjectSetup } from '@storystage/story-api';
import { ZIP_LAYOUT, type PackedModel, type Scene } from './types.ts';

/** Whether an object's model is one of them; null if it can't be told. */
export type TurnedRound = (model: SceneObjectSetup['model']) => boolean | null;

/** Something that may look different from before in an older film. For the opening message. */
export interface LeftAsItWas {
  /** The scene's id, and the name of the object in it. */
  readonly scene: string;
  readonly object: string;
  /**
   * - `unknownModel`: a pose or a joint's turn was left, as nobody can tell which way the model
   *   faces: its file isn't there, or can't be read.
   * - `twoKinds`: one block turns joints of models that were turned round and of others.
   * - `workedOut`: which way a joint turns is worked out as the film plays.
   * - `jointPoints`: a joint of a model that was turned round points at something.
   * - `aimedAtJoint`: something goes to, faces or reaches for one of its joints.
   * - `placedAtAngle`: it's put beside something that it stands at an angle to.
   */
  readonly why:
    'unknownModel' | 'twoKinds' | 'workedOut' | 'jointPoints' | 'aimedAtJoint' | 'placedAtAngle';
}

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
 * files, each read once, when it's first asked about: most films never ask, and files can be big. It can't be told for one of a class's own that the film doesn't carry, or
 * whose file can't be read.
 */
export function turnedRoundIn(
  packed: readonly PackedModel[],
  file: (path: string) => Uint8Array | undefined,
): TurnedRound {
  const own = new Map(packed.map((p) => [p.item.id as string, p]));
  const told = new Map<string, boolean | null>();
  const tell = ({ folder, item }: PackedModel): boolean | null => {
    const bytes = file(ZIP_LAYOUT.model(folder, item.files.model));
    const json = bytes ? glbJson(bytes) : null;
    return json === null ? null : isTurnedRound(json);
  };
  return (model) => {
    if (typeof model !== 'string') return false;
    const mine = own.get(model);
    if (mine) {
      if (!told.has(model)) told.set(model, tell(mine));
      return told.get(model)!;
    }
    return model.startsWith('class/') ? null : SHIPPED.test(model);
  };
}

/** A joint's turn that looks the same once its axes have been turned round. */
const otherWay = ({ x, y, z, w }: Quat): Quat => ({ x: -x || 0, y, z: -z || 0, w });

/**
 * The scenes, with each saved pose of a model that was turned round looking as it did, and whose
 * poses had to be left.
 */
export function posesTheOtherWay(
  scenes: readonly Scene[],
  turnedRound: TurnedRound,
): { readonly scenes: readonly Scene[]; readonly left: readonly LeftAsItWas[] } {
  const left: LeftAsItWas[] = [];
  const changed = scenes.map((scene) => {
    let any = false;
    const objects = scene.setup.objects.map((o) => {
      const posed = Object.entries(o.joints ?? {});
      if (posed.length === 0) return o;
      const turned = turnedRound(o.model);
      if (turned === null) left.push({ scene: scene.id, object: o.id, why: 'unknownModel' });
      if (!turned) return o;
      any = true;
      return {
        ...o,
        joints: Object.fromEntries(posed.map(([j, q]) => [j as JointName, otherWay(q)])),
      };
    });
    return any ? { ...scene, setup: { ...scene.setup, objects } } : scene;
  });
  return { scenes: changed, left };
}
