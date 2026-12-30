/**
 * What only a marker has in Objects in this scene (`07-ux.md` section 7.2; workplan 7.21; words by
 * D): Put on the ground, as Add a marker puts it at the view's height and tilt, and Rename. Each is
 * one undo step. Blocks that go to a renamed marker follow it.
 */
import type { SceneId } from '@storystage/production';
import type { Transform } from '@storystage/story-api';
import { Button } from '@storystage/ui';
import { useState } from 'react';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { groundedPlace } from './markers.ts';
import { RenameButton } from './RenameButton.tsx';
import { withMarker } from './setup.ts';

export function MarkerButtons({
  studio,
  scene,
  name,
  transform,
  onRenamed,
  onAnnounce,
}: {
  studio: Studio;
  scene: SceneId;
  name: string;
  transform: Transform;
  /** Its new name, to keep it chosen. */
  onRenamed: (name: string) => void;
  onAnnounce: (words: string) => void;
}) {
  // Said on screen too, as nothing else shows that the button was heard.
  const [already, setAlready] = useState<Transform | null>(null);

  const toGround = () => {
    const to = groundedPlace(transform);
    if (!to) return setAlready(transform);
    studio.commit(
      words.t('production.objects.toGroundStep', { name }),
      withMarker(studio.production, scene, name, to),
    );
    onAnnounce(words.t('production.objects.toGroundDone', { name }));
  };

  return (
    <>
      <div className="pr-marker-ground">
        <Button variant="quiet" icon="arrow_downward" onPress={toGround}>
          {words.t('production.objects.toGround')}
        </Button>
        <span role="status" className="pr-objects-note">
          {already === transform ? words.t('production.objects.onGround', { name }) : ''}
        </span>
      </div>
      <RenameButton
        studio={studio}
        scene={scene}
        kind="marker"
        name={name}
        onOpen={() => setAlready(null)}
        onRenamed={onRenamed}
        onAnnounce={onAnnounce}
      />
    </>
  );
}
