/**
 * Buttons for the keys a scene uses (`docs/spec/22-games-and-rides.md`, section 5.1), under the
 * picture, for a viewer with no keyboard or who can't use one. Each is its key: held, it does what
 * a held key does, and a key is let go whenever the press can't go on. Nobody has to hold one:
 * "Press again to stop" keeps it down until it's pressed again.
 *
 * The joystick and its two buttons (section 5.2) share the strip. The joystick has to be dragged, so
 * four arrow buttons can take its place.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { Toggle } from './Choice.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './icons.generated.ts';
import { Joystick } from './Joystick.tsx';
import { messages } from './messages.ts';

export interface KeyButton {
  /** The Story API's name for the key. */
  readonly key: string;
  /** What's on the button: "Space", "E", "5". An arrow has its picture instead. */
  readonly label: string;
  /** It goes on doing something for as long as it's held. */
  readonly repeats: boolean;
  /** One of the joystick's two buttons: `label` is its whole name, and it's larger. */
  readonly control?: boolean;
}

/** What the viewer has chosen, kept by the screen for as long as the film is open. */
export interface KeyButtonsChoice {
  readonly shown: boolean;
  readonly stay: boolean;
  /** Arrow buttons in the joystick's place. */
  readonly arrows?: boolean;
}

export interface KeyButtonsProps {
  /** The scene's, in order, the arrows among them. */
  readonly keys: readonly KeyButton[];
  /** Whether a press does anything now: not while the film is paused or over. */
  readonly active: boolean;
  readonly choice: KeyButtonsChoice;
  onChoice(choice: KeyButtonsChoice): void;
  /** The key is pressed, and again for as long as it's held, as a keyboard sends it. */
  onDown(key: string): void;
  onUp(key: string): void;
  /**
   * The scene has a joystick, and this is where it's pushed (`JoystickProps.onPush`). Its arrow
   * buttons are sent as keys, `STEER_KEYS`.
   */
  onPush?: ((across: number, forwards: number) => void) | undefined;
  /**
   * Tells the strip of each key pressed on a real keyboard: one that's kept on goes off. Gives
   * back what stops it.
   */
  onKeyboard(heard: (key: string) => void): () => void;
}

/** A held key repeats after this long, and then this often, as Windows has it to begin with. */
const REPEAT_AFTER_MS = 500;
const REPEAT_MS = 33;
/** A click this soon after a finger or mouse is let go is that press's own. */
const OWN_CLICK_MS = 700;

const ARROWS: Readonly<Record<string, IconName>> = {
  up: 'arrow_upward',
  left: 'arrow_back',
  down: 'arrow_downward',
  right: 'arrow_forward',
};
const ARROW_NAME = {
  up: 'keys.up',
  left: 'keys.left',
  down: 'keys.down',
  right: 'keys.right',
} as const;

/** The joystick's arrow buttons, by the arrow each shows. */
export const STEER_KEYS = {
  up: 'steer.up',
  left: 'steer.left',
  down: 'steer.down',
  right: 'steer.right',
} as const;
const STEER: readonly KeyButton[] = Object.values(STEER_KEYS).map((key) => ({
  key,
  label: '',
  repeats: true,
}));

/** The joystick can't be pushed two ways at once, so one of these takes the other's place. */
const OPPOSITE: Readonly<Record<string, string>> = {
  [STEER_KEYS.up]: STEER_KEYS.down,
  [STEER_KEYS.down]: STEER_KEYS.up,
  [STEER_KEYS.left]: STEER_KEYS.right,
  [STEER_KEYS.right]: STEER_KEYS.left,
};

/** The arrow a button shows, of a key or of the joystick; `null` for any other. */
const arrowOf = (key: string) => {
  const name = key.replace(/^steer\./, '');
  return isArrow(name) ? name : null;
};
const isArrow = (key: string): key is keyof typeof ARROW_NAME => Object.hasOwn(ARROW_NAME, key);
const nameOf = ({ key, label, control }: KeyButton) => {
  const arrow = arrowOf(key);
  if (arrow) return messages.t(ARROW_NAME[arrow]);
  return control ? label : messages.t('keys.key', { key: label });
};

/** The keys down now, each repeating until it's let go. */
function useHeld(onDown: (key: string) => void, onUp: (key: string) => void) {
  const send = useRef({ onDown, onUp });
  useEffect(() => {
    send.current = { onDown, onUp };
  });
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const up = useCallback((key: string) => {
    const timer = timers.current.get(key);
    if (timer === undefined) return false;
    clearTimeout(timer);
    timers.current.delete(key);
    send.current.onUp(key);
    return true;
  }, []);
  const down = useCallback((key: string) => {
    if (timers.current.has(key)) return;
    const again = () => {
      timers.current.set(key, setTimeout(again, REPEAT_MS));
      send.current.onDown(key);
    };
    timers.current.set(key, setTimeout(again, REPEAT_AFTER_MS));
    send.current.onDown(key);
  }, []);
  const held = useCallback(() => [...timers.current.keys()], []);
  return { down, up, held };
}

export function KeyButtons(props: KeyButtonsProps) {
  const { active, choice, onChoice, onPush, onKeyboard } = props;
  const steers = onPush !== undefined;
  const keys = steers && choice.arrows ? [...STEER, ...props.keys] : props.keys;
  const { down, up, held } = useHeld(props.onDown, props.onUp);
  /** Those kept on, for how they look; and what a screen reader hears as one goes on or off. */
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState('');
  const explains = useId();

  const letGo = useCallback(
    (which: readonly string[]) => {
      for (const key of which) up(key);
      setOn((was) =>
        which.some((k) => was.has(k)) ? new Set([...was].filter((k) => !which.includes(k))) : was,
      );
    },
    [up],
  );
  const say = (key: KeyButton, isOn: boolean) =>
    setSaid(messages.t(isOn ? 'keys.isOn' : 'keys.isOff', { key: nameOf(key) }));
  /** Lets go of these, and says so of each that was kept on. */
  const stop = useRef((_: readonly string[]) => {});
  useEffect(() => {
    stop.current = (which) => {
      const kept = keys.find((k) => on.has(k.key) && which.includes(k.key));
      letGo(which);
      if (kept) say(kept, false);
    };
  });

  // The film paused or ended, the buttons were hidden, or this scene hasn't the key.
  const usable = active && choice.shown;
  const listed = keys.map((k) => k.key).join();
  useEffect(() => {
    const here = listed.split(',');
    const gone = held().filter((k) => !usable || !here.includes(k));
    if (gone.length > 0) stop.current(gone);
  }, [usable, listed, held]);
  // Leaving the window lets go, and so does a question taking the strip's place.
  useEffect(() => {
    const all = () => stop.current(held());
    window.addEventListener('blur', all);
    return () => {
      window.removeEventListener('blur', all);
      for (const key of held()) up(key);
    };
  }, [held, up]);
  // The same key on a keyboard takes over from one that's kept on.
  useEffect(() =>
    onKeyboard((key) => {
      if (held().includes(key)) stop.current([key]);
    }),
  );

  const button = (k: KeyButton) => (
    <OneKey
      key={k.key}
      name={nameOf(k)}
      place={arrowOf(k.key)}
      control={k.control === true}
      off={!active}
      on={choice.stay && k.repeats ? on.has(k.key) : null}
      onToggle={() => {
        if (on.has(k.key)) letGo([k.key]);
        else {
          const other = OPPOSITE[k.key];
          if (other && on.has(other)) letGo([other]);
          down(k.key);
          setOn((was) => new Set(was).add(k.key));
        }
        say(k, !on.has(k.key));
      }}
      onDown={() => down(k.key)}
      onUp={() => up(k.key)}
    >
      {arrowOf(k.key) ? <Icon name={ARROWS[arrowOf(k.key)!]!} size={24} /> : k.label}
    </OneKey>
  );
  const arrows = keys.filter((k) => isArrow(k.key));
  // Up alone, or no up: no empty row above or below them.
  const oneRow = arrows.length === 1 || !arrows.some((k) => arrowOf(k.key) === 'up');
  const others = keys.filter((k) => arrowOf(k.key) === null);

  return (
    <div role="group" aria-label={messages.t('keys.name')} className="ss-keys">
      {choice.shown && (
        <div className="ss-keys-row">
          {steers &&
            (choice.arrows ? (
              <div role="group" aria-label={messages.t('keys.joystick')} className="ss-keys-arrows">
                {STEER.map(button)}
              </div>
            ) : (
              <Joystick active={active} onPush={onPush} />
            ))}
          {arrows.length > 0 && (
            <div className="ss-keys-arrows" data-one-row={oneRow || undefined}>
              {arrows.map(button)}
            </div>
          )}
          {others.length > 0 && <div className="ss-keys-others">{others.map(button)}</div>}
        </div>
      )}
      <div className="ss-keys-choices">
        {choice.shown && keys.some((k) => k.repeats) && (
          <>
            <Toggle
              isSelected={choice.stay}
              aria-describedby={explains}
              onChange={(stay) => {
                stop.current(held());
                onChoice({ ...choice, stay });
              }}
            >
              {messages.t('keys.stay')}
            </Toggle>
            <span id={explains} hidden>
              {messages.t('keys.stayMeans')}
            </span>
          </>
        )}
        {choice.shown && steers && (
          <Button
            key="arrows"
            variant="quiet"
            onPress={() => {
              stop.current(held());
              onChoice({ ...choice, arrows: !choice.arrows });
            }}
          >
            {messages.t(choice.arrows ? 'keys.useJoystick' : 'keys.useArrows')}
          </Button>
        )}
        {/* One button, so the focus stays on it. */}
        <Button
          key="show"
          variant="quiet"
          onPress={() => onChoice({ ...choice, shown: !choice.shown })}
        >
          {messages.t(choice.shown ? 'keys.hide' : 'keys.show')}
        </Button>
      </div>
      <span role="status" className="ss-visually-hidden">
        {said}
      </span>
    </div>
  );
}

/** One key's button. `on`: whether it's kept on, or null for one that works while it's held. */
function OneKey(p: {
  children: ReactNode;
  name: string;
  place: string | null;
  control: boolean;
  off: boolean;
  on: boolean | null;
  onToggle(): void;
  onDown(): void;
  onUp(): void;
}) {
  // The press's own click comes after it's let go, and mustn't count as another.
  const letGo = useRef(-Infinity);
  /** Held on the keyboard with Enter or Space. */
  const typed = useRef(false);
  const holds = p.on === null && !p.off;
  const up = () => {
    typed.current = false;
    if (p.on === null) p.onUp();
  };
  return (
    <button
      type="button"
      className="ss-key"
      data-place={p.place ?? undefined}
      data-control={p.control || undefined}
      data-on={p.on || undefined}
      aria-label={p.name}
      title={p.place ? p.name : undefined}
      aria-pressed={p.on ?? undefined}
      aria-disabled={p.off || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0 || !holds) return;
        // A finger's press belongs to what it began on, the arrow's picture say, wherever it goes;
        // this lets it leave.
        const began = e.target as Element;
        if (began.hasPointerCapture?.(e.pointerId)) began.releasePointerCapture(e.pointerId);
        p.onDown();
      }}
      onPointerUp={(e) => {
        letGo.current = e.timeStamp;
        up();
      }}
      onPointerLeave={up}
      onPointerCancel={up}
      onBlur={up}
      // A long press with a finger is a hold, not a request for a menu.
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (p.on !== null || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        if (e.repeat || !holds) return;
        typed.current = true;
        p.onDown();
      }}
      onKeyUp={(e) => {
        if (p.on !== null || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        if (typed.current) up();
      }}
      // Kept on or off; or a screen reader pressing it, which is a short press.
      onClick={(e) => {
        if (p.off) return;
        if (p.on !== null) return p.onToggle();
        if (e.detail > 0 && e.timeStamp - letGo.current < OWN_CLICK_MS) return;
        p.onDown();
        p.onUp();
      }}
    >
      {p.children}
    </button>
  );
}
