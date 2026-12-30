/**
 * Add a track (spec 24, section 1): a finished shape to change, so nobody has to draw a railway
 * point by point, with rails or as a hidden line. It lands with its nearest side where somebody
 * is looking.
 */
import { newTrack, type TrackLine, type TrackShape } from '@storystage/stage';
import type { TrackSetup } from '@storystage/story-api';
import { Button, Dialog, NeutralNote, RadioCards, Toggle } from '@storystage/ui';
import { useId, useState, type ReactNode } from 'react';
import { words } from '../strings.ts';
import { noRoomFor, type LookingAt } from './tracks.ts';

/** Each shape as seen from above, in the order they're offered. */
const SHAPES: readonly (readonly [TrackShape, ReactNode])[] = [
  ['straight', <path key="s" d="M4 14h40" />],
  ['circle', <circle key="c" cx="24" cy="14" r="11" />],
  ['oval', <ellipse key="o" cx="24" cy="14" rx="20" ry="11" />],
  ['eight', <path key="e" d="M24 14C30 4 44 2 44 14S30 24 24 14 4 2 4 14s14 10 20 0z" />],
];

export function AddTrackDialog({
  tracks,
  looking,
  onAdd,
  onClose,
}: {
  /** The scene's tracks now. */
  tracks: readonly TrackSetup[];
  looking: LookingAt;
  onAdd: (line: TrackLine, rails: boolean) => void;
  onClose: () => void;
}) {
  const [shape, setShape] = useState<TrackShape>('circle');
  const [rails, setRails] = useState(true);
  const about = useId();
  const line = newTrack(shape, looking.at, { rails, facing: looking.facing });
  const full = noRoomFor(tracks, line);
  return (
    <Dialog
      isOpen
      onOpenChange={(o) => !o && onClose()}
      title={words.t('production.track.add')}
      width={520}
    >
      <form
        className="pr-new-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!full) onAdd(line, rails);
        }}
      >
        <RadioCards
          label={words.t('production.track.shape')}
          options={SHAPES.map(([value, picture]) => ({
            value,
            label: words.t(`production.track.shape.${value}`),
            picture: (
              <svg className="pr-track-shape" viewBox="0 0 48 28" width="48" height="28">
                {picture}
              </svg>
            ),
          }))}
          value={shape}
          onChange={setShape}
        />
        <div>
          <Toggle isSelected={rails} onChange={setRails} aria-describedby={about}>
            {words.t('production.track.withRails')}
          </Toggle>
          <p id={about} className="pr-objects-note">
            {words.t(rails ? 'production.track.railsOn' : 'production.track.railsOff')}
          </p>
        </div>
        {full && <NeutralNote>{words.t(`production.track.full.${full}`)}</NeutralNote>}
        <div className="sb-dialog-actions">
          <Button variant="primary" type="submit" isDisabled={full !== null}>
            {words.t('production.track.addIt')}
          </Button>
          <Button variant="secondary" onPress={onClose}>
            {words.t('production.cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
