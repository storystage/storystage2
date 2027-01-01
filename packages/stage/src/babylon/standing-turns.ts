/**
 * `@storystage/stage/standing`: how a person's model stands here, for the Alice import. It brings
 * the whole stage with it, so load it only when it's needed.
 */
import { jointsOf, skeletonOf } from '@storystage/backstage';
import {
  IDENTITY,
  backstageId,
  jointName,
  micros,
  objectId,
  type JointName,
  type Quat,
  type StoryClass,
} from '@storystage/story-api';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const WHO = objectId('who');
const MODEL = backstageId('standing/Biped/who');

/**
 * Each joint's turn from how a model stands when a scene starts back to how it rests, in the axes
 * `SceneObjectSetup.joints` has. A set-up's turn goes on top of how somebody stands, and Alice's on
 * top of how the model rests, so an imported pose is this and then Alice's turn.
 *
 * A joint that isn't there has no turn. Null for a file that can't be read, and for an animal or
 * anyone else that the stage doesn't make stand: they start from how they rest.
 *
 * It's how people stand on the day of the import. An imported film keeps the turns, so if standing
 * ever changes (`humanoid/stand.ts`), the poses in films already imported change by as much.
 */
export async function standingTurns(
  file: Uint8Array,
  cls: StoryClass,
): Promise<ReadonlyMap<JointName, Quat> | null> {
  const skeleton = skeletonOf(cls);
  if (!skeleton) return null;
  const joints = jointsOf(skeleton).map(({ id }) => jointName(id));
  const engine = headlessEngine();
  const stage = new BabylonStage(engine, {
    models: { find: (id) => (id === MODEL ? { url: '', bytes: file, joints } : null) },
  });
  try {
    await stage.load({
      backdrop: {},
      objects: [{ id: WHO, model: MODEL, class: cls, transform: IDENTITY }],
      camera: { transform: IDENTITY },
      markers: [],
    });
    stage.seek(micros(0));
    return stage.turnsToRest(WHO);
  } finally {
    stage.dispose();
    engine.dispose();
  }
}
