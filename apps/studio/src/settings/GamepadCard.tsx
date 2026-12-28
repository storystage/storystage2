/**
 * Settings › Gamepad check: whether a gamepad reaches StoryStage on this device (spec 22, section
 * 5.2). A card of its own, as the self-test must pass with no gamepad there (S8). It shows what's
 * pressed as it's pressed, and keeps a list to copy, which is there from the start: a device where
 * nothing is found is the one we most need to hear about. The gamepad's name says something about
 * the device, so it's on the screen only: never in the list, and never in a problem report.
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@storystage/ui';
import { isKnown, readPad } from '../keys/gamepad.ts';
import { words } from '../strings.ts';

/** What has been pressed since the card opened, in one kind of window. */
interface Pressed {
  readonly buttons: Set<number>;
  readonly ways: Set<'left' | 'right' | 'forwards' | 'backwards'>;
}
/** The gamepad in use. */
interface Pad {
  readonly name: string;
  readonly known: boolean;
  /** The numbers of the buttons down, and where the left stick is. */
  readonly down: string;
  readonly stick: string;
}
interface Now {
  readonly pad: Pad | null;
  readonly full: boolean;
  readonly list: string;
}

/** Pushed at least this far, the stick has gone that way. */
const FAR = 0.5;
const nothing = (): Pressed => ({ buttons: new Set(), ways: new Set() });

function note(pressed: Pressed, pad: Gamepad): void {
  pad.buttons.forEach((b, i) => b.pressed && pressed.buttons.add(i));
  const [x = 0, y = 0] = pad.axes;
  if (x < -FAR) pressed.ways.add('left');
  if (x > FAR) pressed.ways.add('right');
  if (y < -FAR) pressed.ways.add('forwards');
  if (y > FAR) pressed.ways.add('backwards');
}
function lines(where: string, { buttons, ways }: Pressed): string[] {
  const all = [...buttons].sort((a, b) => a - b).join(', ');
  return [
    `${where}, buttons pressed: ${all || 'none'}`,
    `${where}, left stick pushed: ${[...ways].join(', ') || 'none'}`,
  ];
}
const yes = (is: boolean) => (is ? 'yes' : 'no');

/** The gamepads there now, or `null` where the page may not ask. */
function gamepads(): readonly Gamepad[] | null {
  try {
    return [...navigator.getGamepads()].filter((p) => p !== null);
  } catch {
    return null;
  }
}

/** Looks at the gamepads, and gives what the card shows. It remembers what has been pressed. */
function looker(): () => Now {
  const pressed = { window: nothing(), full: nothing() };
  let found: 'yes' | 'yes, and it has gone' | 'no' = 'no';
  let known = 'not known';
  return () => {
    const pads = gamepads();
    // The one in use, or else the first.
    const pad = pads?.find((p) => p.buttons.some((b) => b.pressed)) ?? pads?.[0] ?? null;
    const full = document.fullscreenElement !== null;
    if (pad) {
      note(full ? pressed.full : pressed.window, pad);
      found = 'yes';
      known = yes(isKnown(pad));
    } else if (found === 'yes') found = 'yes, and it has gone';
    const push = pad && readPad(pad).push;
    return {
      pad: pad && {
        name: pad.id,
        known: isKnown(pad),
        down: pad.buttons.flatMap((b, i) => (b.pressed ? [i] : [])).join(', '),
        stick: `${push!.across.toFixed(1)}, ${push!.forwards.toFixed(1)}`,
      },
      full,
      // In English and not translated: it's for whoever reads the test, as the self-test's report is.
      list: [
        `Gamepad found: ${found}`,
        `Page may ask for gamepads: ${yes(pads !== null)}`,
        `Standard layout: ${known}`,
        `Page has the focus: ${yes(document.hasFocus())}`,
        ...lines('In the window', pressed.window),
        ...lines('In full screen', pressed.full),
      ].join('\n'),
    };
  };
}

export function GamepadCard() {
  const card = useRef<HTMLElement>(null);
  const [look] = useState(looker);
  const [now, setNow] = useState(look);
  /** One has been found since the card opened. */
  const [met, setMet] = useState(now.pad !== null);

  useEffect(() => {
    let last = '';
    let frame = 0;
    const next = () => {
      frame = requestAnimationFrame(next);
      const seen = look();
      const said = JSON.stringify(seen);
      if (said === last) return;
      last = said;
      setNow(seen);
      if (seen.pad) setMet(true);
    };
    next();
    return () => cancelAnimationFrame(frame);
  }, [look]);

  const { pad } = now;
  return (
    <div className="st-page">
      <section ref={card} className="st-card st-selftest" aria-labelledby="st-gamepad-title">
        <h2 id="st-gamepad-title" className="st-card-title">
          {words.t('gamepad.title')}
        </h2>
        <p className="st-note">{words.t('gamepad.help')}</p>
        {/* Only this is read out as it changes: what's pressed changes too fast. */}
        <p role="status">
          {words.t(pad ? 'gamepad.found' : met ? 'gamepad.gone' : 'gamepad.none')}
        </p>
        {pad && (
          <dl className="st-gamepad">
            <dt>{words.t('gamepad.name')}</dt>
            <dd>{pad.name}</dd>
            <dt>{words.t('gamepad.down')}</dt>
            <dd>{pad.down || words.t('gamepad.noButton')}</dd>
            <dt>{words.t('gamepad.stick')}</dt>
            <dd>{pad.stick}</dd>
          </dl>
        )}
        {pad && !pad.known && <p>{words.t('gamepad.unknown')}</p>}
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
      </section>
    </div>
  );
}
