import { Button } from '@storystage/ui';
import { inTauri } from '../startHost.ts';
import { words } from '../strings.ts';
import type { ShownPicture } from './useShownStage.ts';
import './lost-picture.css';

/**
 * Over the picture once a device's graphics have gone: what happened, and the button that shows it
 * again. Its words are in a live region that's always there, so they're read out once and the focus
 * stays where it was (D's words, 30 Dec 2026).
 */
export function LostPicture({
  picture,
  place,
}: {
  readonly picture: ShownPicture;
  readonly place: 'scene' | 'film';
}) {
  const { trouble, back, note, again } = picture;
  const up = trouble !== null && trouble.kind !== 'never';
  let said: string[] = [];
  if (trouble?.kind === 'lost')
    said = [words.t('picture.lost'), ...(trouble.playing ? [words.t('picture.lost.playing')] : [])];
  else if (trouble?.kind === 'still')
    said = [
      words.t('picture.still'),
      words.t(trouble.saved ? 'picture.still.saved' : 'picture.still.notSaved'),
      words.t(inTauri() ? 'picture.still.app' : 'picture.still.browser'),
    ];
  else if (back)
    said = [
      words.t('picture.back'),
      ...(back.played
        ? [words.t(place === 'film' ? 'picture.back.play' : 'picture.back.rehearse')]
        : []),
    ];
  return (
    <div ref={note} className={up ? 'ss-lost' : undefined}>
      <div className={up ? 'ss-lost-note' : undefined}>
        <div role="status" className={up ? undefined : 'ss-visually-hidden'}>
          {said.join(' ')}
        </div>
        {up && (
          <Button variant="primary" icon="replay" onPress={again}>
            {words.t(place === 'film' ? 'picture.again.film' : 'picture.again.scene')}
          </Button>
        )}
      </div>
    </div>
  );
}
