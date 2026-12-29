/**
 * What an earlier scene carries on into this one, under the timeline (`07-ux.md` section 7.7;
 * workplan 11.13), one for each line: its name, Go to scene 1, and **Stop here**, which silences it
 * at the playhead. Once stopped, Stops at, Fade out and Remove. The stop's mark on the timeline
 * drags. And a stop that does nothing now, said with why and a way to remove it: it's kept, as
 * moving scenes can bring it into use again.
 */
import type { SoundLine, SoundStop } from '@storystage/production';
import type { HeardMusic } from '@storystage/sound';
import { Button } from '@storystage/ui';
import { words } from '../strings.ts';
import { Seconds } from './CueControls.tsx';
import { LATEST_START, tenth } from './music.ts';
import { secondsWords } from './TrimDialog.tsx';
import './sound.css';

export interface CarriedSoundProps {
  readonly line: SoundLine;
  readonly heard: HeardMusic;
  /** The latest the stop can be (`latestStop`). */
  readonly latest: number;
  /** The carried sound's name, or "Missing sound". */
  readonly name: string;
  /** The number of the scene it's carried on from. */
  readonly from: number;
  readonly readOnly: boolean;
  /** Stop here: at the playhead. */
  readonly onStop: () => void;
  readonly onChange: (patch: Partial<SoundStop>, label: string, key: string) => void;
  readonly onSeal: () => void;
  readonly onRemove: () => void;
  readonly onGoToScene?: (() => void) | undefined;
}

export function CarriedSound(props: CarriedSoundProps) {
  const { line, heard, latest, name, from, readOnly, onChange, onSeal, onRemove } = props;
  const { carried, idleStop } = heard;
  const stop = carried?.stop ?? null;
  const at = stop ? Math.min(stop.at, latest) : 0;
  // At 0 it fades out in the scene before, which can be as long as it likes.
  const longest = at > 0 ? tenth(at) : LATEST_START;
  return (
    <>
      {carried && (
        <div className="sd-carried" data-line={line}>
          <p>{words.t('sound.cue.carried', { name, n: String(from) })}</p>
          {props.onGoToScene && (
            <Button variant="secondary" icon="arrow_forward" onPress={props.onGoToScene}>
              {words.t('sound.cue.goToScene', { n: String(from) })}
            </Button>
          )}
          {!stop && !readOnly && (
            <Button
              variant="secondary"
              icon="stop"
              aria-label={words.t('sound.stopHere.named', { name })}
              onPress={props.onStop}
            >
              {words.t('sound.stopHere')}
            </Button>
          )}
          {stop && (
            <>
              <Seconds
                label={words.t('sound.stopHere.at')}
                value={at}
                min={0}
                max={latest}
                isDisabled={readOnly}
                onChange={(t) => {
                  if (t !== tenth(at)) onChange({ at: t }, stopLabel('at', name, t), 'stop:at');
                }}
                onSeal={onSeal}
              />
              <Seconds
                label={words.t('sound.cue.fadeOut')}
                value={Math.min(stop.fadeOut, longest)}
                min={0}
                max={longest}
                isDisabled={readOnly}
                onChange={(t) => {
                  if (t !== tenth(Math.min(stop.fadeOut, longest)))
                    onChange({ fadeOut: t }, stopLabel('fadeOut', name, t), 'stop:fadeOut');
                }}
                onSeal={onSeal}
              />
              {!readOnly && (
                <Button
                  variant="secondary"
                  icon="delete"
                  aria-label={words.t('sound.stopHere.removeNamed', { name })}
                  onPress={onRemove}
                >
                  {words.t('sound.stopHere.remove')}
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {idleStop && (
        <div className="sd-carried" data-line={line} data-idle>
          <p>
            {words.t(`sound.stopHere.${line}.${idleStop.why}`, {
              time: secondsWords(tenth(idleStop.stop.at)),
            })}
          </p>
          {!readOnly && (
            <Button
              variant="secondary"
              icon="delete"
              aria-label={words.t(`sound.stopHere.${line}.removeIdle`)}
              onPress={onRemove}
            >
              {words.t('sound.stopHere.remove')}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** A change to a stop, named for its step. */
export const stopLabel = (what: keyof SoundStop, name: string, seconds: number) =>
  what === 'at'
    ? words.t('sound.step.stopHere', { name, time: secondsWords(seconds) })
    : words.t('sound.step.fadeOut', { name, time: secondsWords(seconds) });
