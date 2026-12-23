/**
 * A scene's settings (`07-ux.md` section 7.2): **Shadows in this scene**, on unless turned off
 * (spec 21 section 3, WP26.3). Each change is one undo step, and the scene view shows it at once,
 * since the stage builds the scene again when its shadows change.
 */
import type { SceneId } from '@storystage/production';
import { Toggle } from '@storystage/ui';
import { sceneNumber } from '../storyboard/edits.ts';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { withShadows } from './setup.ts';

export function SceneSettings({ studio, scene }: { studio: Studio; scene: SceneId }) {
  const setup = studio.production.scenes.find((s) => s.id === scene)?.setup;
  if (!setup) return null;
  const n = sceneNumber(studio.production, scene);
  return (
    <div className="pr-scene-settings">
      <Toggle
        isSelected={setup.shadows !== false}
        isDisabled={studio.readOnly !== null}
        onChange={(on) =>
          studio.commit(
            words.t(on ? 'production.shadows.onStep' : 'production.shadows.offStep', { n }),
            withShadows(studio.production, scene, on),
          )
        }
      >
        {words.t('production.shadows')}
      </Toggle>
    </div>
  );
}
