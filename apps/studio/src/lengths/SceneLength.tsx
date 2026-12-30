/**
 * How long a scene is planned to be and how long it is now (decision 0097; `07-ux.md` section
 * 6.4): "Planned 3 s, now 7 s", with a button that makes the plan match. The Storyboard's scene
 * card and the Production stage's side column both show it, in the same words (D, 25 Dec 2026).
 */
import type { Production, SceneId } from '@storystage/production';
import { Button, useThemeStyle } from '@storystage/ui';
import { useRef, useState } from 'react';
import { Tooltip, TooltipTrigger } from 'react-aria-components';
import { sceneNumber } from '../storyboard/edits.ts';
import { FRAME_LENGTH } from '../storyboard/frames.ts';
import { words } from '../strings.ts';
import { lengthsOf, planToNow, type SceneLengths } from './sceneLengths.ts';
import './lengths.css';

/** "7 s", or "1:35" from a minute. */
const short = (seconds: number) =>
  seconds < 60
    ? words.t('storyboard.seconds', { seconds })
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** "7 seconds", "1 minute 35 seconds": as it's heard, and in a sentence. */
const long = (seconds: number) =>
  [
    ...(seconds >= 60 ? [words.plural('lengths.minutes', Math.floor(seconds / 60))] : []),
    ...(seconds < 60 || seconds % 60 > 0 ? [words.plural('lengths.seconds', seconds % 60)] : []),
  ].join(' ');

export interface LengthFiguresProps {
  readonly production: Production;
  readonly scene: SceneId;
  readonly lengths: SceneLengths;
}

/** The two figures. Nothing for a scene with no frames that hasn't played. */
export function LengthFigures({ production: p, scene, lengths }: LengthFiguresProps) {
  const { planned, now } = lengthsOf(lengths, p, scene);
  const n = sceneNumber(p, scene);
  // The same length is said once, unless the scene then goes on, waiting for its viewer.
  const both = planned !== null && now !== null && (now.seconds !== planned || now.waits);
  const say = (of: (seconds: number) => string, kind: 'shown' | 'heard') => {
    const plan = planned === null ? '' : of(planned);
    const at = now === null ? '' : of(now.seconds);
    const values = {
      n,
      planned: plan,
      now: now?.waits ? words.t(`lengths.${kind}.more`, { length: at }) : at,
    };
    if (both) return words.t(`lengths.${kind}.both`, values);
    return words.t(planned === null ? `lengths.${kind}.now` : `lengths.${kind}.planned`, values);
  };
  if (planned === null && now === null) return null;
  return (
    <span className="len-figures">
      <span className="len-shown" aria-hidden="true">
        {say(short, 'shown')}
      </span>
      <span className="len-heard ss-visually-hidden">{say(long, 'heard')}</span>
    </span>
  );
}

export interface SceneLengthProps extends LengthFiguresProps {
  readonly readOnly: boolean;
  /**
   * What the two words mean: a tooltip on the button, and in the panel for a finger, which gets no
   * tooltip. Before "now" is known, the panel says how to see it.
   */
  readonly help: 'shown' | 'tooltip';
  /** One undo step. */
  onPlan(label: string, next: Production): void;
  onAnnounce(text: string): void;
}

/** The figures with the button, or what to do where the frames can't hold the scene. */
export function SceneLength({
  production: p,
  scene,
  lengths,
  readOnly,
  help,
  onPlan,
  onAnnounce,
}: SceneLengthProps) {
  const themeStyle = useThemeStyle();
  const figures = useRef<HTMLSpanElement>(null);
  // What the button did, until the frames change again.
  const [done, setDone] = useState<{ frames: Production['frames']; said: string } | null>(null);
  const { planned, now } = lengthsOf(lengths, p, scene);
  if (planned === null && now === null) return null;
  const n = sceneNumber(p, scene);
  // Planned longer, a scene that waits keeps the rest for its viewer in an exported film (rule 11).
  const differs =
    now !== null &&
    planned !== null &&
    (now.waits ? planned < now.seconds : planned !== now.seconds);
  const plan = differs && !readOnly ? planToNow(p, scene, now) : null;
  const press = () => {
    if (!plan) return;
    // The button goes once the plan matches: the keyboard stays with the figures.
    figures.current?.focus();
    const said =
      plan.changed > 1 ? words.t('lengths.matched', { n, length: long(plan.total) }) : null;
    setDone(said === null ? null : { frames: plan.production.frames, said });
    onPlan(words.t('step.planLength', { n }), plan.production);
    if (said !== null) onAnnounce(said);
  };
  const card = (
    <div className="len">
      <div className="len-row">
        <span ref={figures} tabIndex={-1} className="len-focus">
          <LengthFigures production={p} scene={scene} lengths={lengths} />
        </span>
        {plan && !plan.tooLong && plan.changed > 0 && (
          // A moment's hover, or the keyboard's focus, says what the words mean.
          <TooltipTrigger delay={600}>
            <Button
              variant="secondary"
              aria-label={words.t('lengths.planHeard', {
                n,
                short: short(plan.total),
                length: long(plan.total),
              })}
              onPress={press}
            >
              {words.t('lengths.plan', { length: short(plan.total) })}
            </Button>
            <Tooltip className="ss-root pr-tooltip len-tooltip" style={themeStyle} offset={8}>
              {words.t('lengths.help')}
            </Tooltip>
          </TooltipTrigger>
        )}
      </div>
      {plan?.tooLong && (
        <p className="len-note">
          {words.t('lengths.tooLong', { length: long(now!.seconds), most: FRAME_LENGTH.max })}
        </p>
      )}
      {done && done.frames === p.frames && <p className="len-note">{done.said}</p>}
      {help === 'shown' && (
        // What the words mean is the button's tooltip too, so it's only written for a finger.
        <p className={now ? 'len-help len-touch' : 'len-help'}>
          {words.t(now ? 'lengths.help' : 'lengths.rehearse')}
        </p>
      )}
    </div>
  );
  if (help !== 'shown' || !now) return card;
  // As tall as it was before the run, so the code below doesn't move as the length comes.
  return (
    <div className="len-steady">
      {card}
      <div className="len len-room" aria-hidden="true">
        <span>&nbsp;</span>
        <p className="len-help">{words.t('lengths.rehearse')}</p>
      </div>
    </div>
  );
}
