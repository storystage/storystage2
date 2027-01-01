/**
 * A scene's settings (`07-ux.md` section 7.2): **Shadows in this scene**, on unless turned off
 * (spec 21 section 3, WP26.3), and, only while its ground is the Room, **See into the Room from
 * outside** (the owner's ask, 31 Dec 2026). Each change is one undo step, and the scene view shows
 * it at once.
 */
import type { SceneId } from '@storystage/production';
import { isRoom } from '@storystage/stage';
import { Toggle } from '@storystage/ui';
import { useId } from 'react';
import { sceneNumber } from '../storyboard/edits.ts';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { withRoomOpen, withShadows } from './setup.ts';

export function SceneSettings({ studio, scene }: { studio: Studio; scene: SceneId }) {
  const about = useId();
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
      {isRoom(setup.backdrop) && (
        <div>
          <Toggle
            isSelected={setup.backdrop.roomOpen === true}
            isDisabled={studio.readOnly !== null}
            onChange={(open) =>
              studio.commit(
                words.t(open ? 'production.roomOpen.onStep' : 'production.roomOpen.offStep', { n }),
                withRoomOpen(studio.production, scene, open),
              )
            }
            aria-describedby={about}
          >
            {words.t('production.roomOpen')}
          </Toggle>
          <p id={about} className="pr-objects-note">
            {words.t('production.roomOpen.help')}
          </p>
        </div>
      )}
    </div>
  );
}
