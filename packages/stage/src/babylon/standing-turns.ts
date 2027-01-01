/**
 * `@storystage/stage/standing`: how a person's model stands here, and how its joints'
 * axes differ from Alice's, for the Alice import. It brings the whole stage with it, so load it only
 * when it's needed.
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
import type { AliceTurn } from '../alice-joints.ts';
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
export function standingTurns(
  file: Uint8Array,
  cls: StoryClass,
): Promise<ReadonlyMap<JointName, Quat> | null> {
  return askedOf(file, cls, (stage) => stage.turnsToRest(WHO));
}

/**
 * Each joint's turn from the axes `SceneObjectSetup.joints` has to those Alice would have there
 * (`alice-joints.ts`), for a turn that Alice saved of somebody who has one of our models. What `q`
 * is in Alice's axes, within the joint above, is `above · q · own⁻¹` in the model's, where `above`
 * and `own` are the two joints' turns here.
 *
 * A joint Alice's people don't have isn't there. Null for a file that can't be read, for anyone who
 * isn't a person, and for a model that goes by Alice's axes already: its turns are as Alice's are.
 */
export function turnsToAlices(
  file: Uint8Array,
  cls: StoryClass,
): Promise<ReadonlyMap<JointName, Quat> | null> {
  return askedOf(file, cls, (stage) => stage.turnsToAlices(WHO));
}

/**
 * A pose Alice saved of somebody who has one of our models, as `SceneObjectSetup.joints` has it
 * (`posedAsAlice`). Null for a file that can't be read, and as `turnsToAlices` is.
 */
export function poseFromAlice(
  file: Uint8Array,
  cls: StoryClass,
  saved: ReadonlyMap<JointName, AliceTurn>,
): Promise<ReadonlyMap<JointName, Quat> | null> {
  return askedOf(file, cls, (stage) => stage.posedAsAlice(WHO, saved));
}

/** What a stage with nothing but this model on it says of it. */
async function askedOf<T>(
  file: Uint8Array,
  cls: StoryClass,
  ask: (stage: BabylonStage) => T,
): Promise<T | null> {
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
      objects: [{ id: WHO, model: MODEL, class: cls, transform: IDENTITY, jointAxes: 'alice' }],
      camera: { transform: IDENTITY },
      markers: [],
    });
    stage.seek(micros(0));
    return ask(stage);
  } finally {
    stage.dispose();
    engine.dispose();
  }
}
