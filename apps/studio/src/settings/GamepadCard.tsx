/**
 * Settings › Self-test: whether a gamepad reaches StoryStage on this device (spec 22, section 5.2).
 * A card of its own, as the self-test must pass with no gamepad there (S8). It shows what's pressed
 * as it's pressed, and keeps a list to copy. The gamepad's name says something about the device, so
 * it's on the screen only: never in the list, and never in a problem report.
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@storystage/ui';
import { isKnown, readPad } from '../keys/gamepad.ts';
import { words } from '../strings.ts';

/** What has been heard since the card opened, in one kind of window. */
interface Heard {
  readonly buttons: Set<number>;
  readonly ways: Set<'left' | 'right' | 'forwards' | 'backwards'>;
}
interface Now {
  /** It's still there: what was heard stays to copy once it has gone. */
  readonly here: boolean;
  readonly name: string;
  readonly known: boolean;
  /** The numbers of the buttons down, and where the left stick is. */
  readonly down: string;
  readonly stick: string;
  readonly full: boolean;
  readonly list: string;
}

/** Pushed at least this far, the stick has gone that way. */
const FAR = 0.5;
const nothing = (): Heard => ({ buttons: new Set(), ways: new Set() });

function note(heard: Heard, pad: Gamepad): void {
  pad.buttons.forEach((b, i) => b.pressed && heard.buttons.add(i));
  const [x = 0, y = 0] = pad.axes;
  if (x < -FAR) heard.ways.add('left');
  if (x > FAR) heard.ways.add('right');
  if (y < -FAR) heard.ways.add('forwards');
  if (y > FAR) heard.ways.add('backwards');
}
/** In English and not translated: it's for whoever reads the test, as the self-test's report is. */
function lines(where: string, { buttons, ways }: Heard): string[] {
  const all = [...buttons].sort((a, b) => a - b).join(', ');
  return [
    `${where}, buttons heard: ${all || 'none'}`,
    `${where}, left stick heard: ${[...ways].join(', ') || 'none'}`,
  ];
}
const yes = (is: boolean) => (is ? 'yes' : 'no');

export function GamepadCard() {
  const card = useRef<HTMLElement>(null);
  const [now, setNow] = useState<Now | null>(null);

  useEffect(() => {
    const heard = { window: nothing(), full: nothing() };
    let frame = 0;
    let last = '';
    const look = () => {
      frame = requestAnimationFrame(look);
      // The one in use, or else the first.
      const pads = (navigator.getGamepads?.() ?? []).filter((p) => p !== null);
      const pad = pads.find((p) => p.buttons.some((b) => b.pressed)) ?? pads[0];
      if (!pad) {
        if (last === '') return;
        last = '';
        setNow((was) => was && { ...was, here: false });
        return;
      }
      const full = document.fullscreenElement !== null;
      note(full ? heard.full : heard.window, pad);
      const { push } = readPad(pad);
      const focus = document.hasFocus();
      const next: Now = {
        here: true,
        name: pad.id,
        known: isKnown(pad),
        down: pad.buttons.flatMap((b, i) => (b.pressed ? [i] : [])).join(', '),
        stick: `${push.across.toFixed(1)}, ${push.forwards.toFixed(1)}`,
        full,
        list: [
          `Standard layout: ${yes(isKnown(pad))}`,
          `Page has the focus: ${yes(focus)}`,
          ...lines('In the window', heard.window),
          ...lines('In full screen', heard.full),
        ].join('\n'),
      };
      const said = JSON.stringify(next);
      if (said === last) return;
      last = said;
      setNow(next);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="st-page">
      <section ref={card} className="st-card st-selftest" aria-labelledby="st-gamepad-title">
        <h2 id="st-gamepad-title" className="st-card-title">
          {words.t('gamepad.title')}
        </h2>
        <p className="st-note">{words.t('gamepad.help')}</p>
        {/* Said once, as it's found: what's pressed changes too fast to be read out. */}
        <p role="status">
          {words.t(!now ? 'gamepad.none' : now.here ? 'gamepad.found' : 'gamepad.gone')}
        </p>
        {now && (
          <>
            <dl className="st-gamepad">
              <dt>{words.t('gamepad.name')}</dt>
              <dd>{now.name}</dd>
              <dt>{words.t('gamepad.down')}</dt>
              <dd>{now.down || words.t('gamepad.noButton')}</dd>
              <dt>{words.t('gamepad.stick')}</dt>
              <dd>{now.stick}</dd>
            </dl>
            {!now.known && <p>{words.t('gamepad.unknown')}</p>}
            {document.fullscreenEnabled && (
              <Button
                variant="secondary"
                onPress={() =>
                  void (
                    document.fullscreenElement
                      ? document.exitFullscreen()
                      : card.current!.requestFullscreen()
                  ).catch(() => undefined)
                }
              >
                {words.t(now.full ? 'gamepad.leaveFullScreen' : 'gamepad.fullScreen')}
              </Button>
            )}
            <p className="st-note">{words.t('gamepad.copy')}</p>
            <pre className="st-selftest-report" aria-label={words.t('gamepad.list')} tabIndex={0}>
              {now.list}
            </pre>
          </>
        )}
      </section>
    </div>
  );
}
