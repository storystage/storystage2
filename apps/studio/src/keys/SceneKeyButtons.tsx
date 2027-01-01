import {
  controlKeys,
  hasControls,
  sceneControls,
  sceneKeys,
  type Production,
  type SceneId,
} from '@storystage/production';
import type { ViewerControl } from '@storystage/playback';
import { browserKey, keyName } from '@storystage/stage';
import { STORY_WORDS } from '@storystage/story-api';
import { KeyButtons, STEER_KEYS, type KeyButton, type KeyButtonsChoice } from '@storystage/ui';
import { words } from '../strings.ts';
import { sendFromButton } from '../viewerKeys.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { watchPads } from './gamepad.ts';
import { pressing } from './pressing.ts';
import { pushOf, steering } from './steering.ts';

/**
 * What the viewer chose, for as long as StoryStage is open: somebody who can't hold a key down
 * doesn't choose it again for each scene or film (spec 22, section 5.1).
 */
let chosen: KeyButtonsChoice | null = null;

/** They show at once where touch is the main way to point; elsewhere, once they're asked for. */
const first = (): KeyButtonsChoice => ({
  shown: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  stay: false,
});

/** "Space", "Enter", "W", "5": short, for a button. */
function labelOf(key: string): string {
  if (key === 'space') return words.t('keys.space');
  const word = (STORY_WORDS as Readonly<Record<string, string>>)[`value.Key.${key}`] ?? key;
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
}

/** The joystick's two buttons, in the strip. */
const controlKey = (button: 1 | 2) => `button.${button}`;
const buttonOf = (key: string): 1 | 2 | null =>
  key === controlKey(1) ? 1 : key === controlKey(2) ? 2 : null;
/** Its arrow buttons, by the way each pushes. */
const WAY = new Map<string, string>(Object.entries(STEER_KEYS).map(([way, key]) => [key, way]));

export interface SceneKeyButtonsProps {
  /** What holds the stage's canvas. */
  readonly host: RefObject<HTMLElement | null>;
  readonly production: Production;
  /** The scene on the stage; `null` for none. */
  readonly scene: SceneId | null;
  readonly playing: boolean;
  /** A question has the buttons' place: they come back as they were, with the focus. */
  readonly away: boolean;
  /** What the joystick and its two buttons do, from the screen, a keyboard or a gamepad. */
  onControl(event: ViewerControl): void;
  /** Pauses the film, as the gamepad that was playing it has gone. */
  onPause(): void;
}

/**
 * Buttons for the keys the scene uses, in the row under the picture. Each press goes to the picture
 * as a key press does, so that a button is its key. The joystick and its two buttons share the row;
 * a keyboard and a gamepad work them too, whether the row is shown or not (spec 22, section 5.2). A
 * scene without any keeps the row's space, in a film where another has them (`filmHasKeys`).
 */
export function SceneKeyButtons(props: SceneKeyButtonsProps) {
  const { host, production, scene, playing, away } = props;
  const [choice, setChoice] = useState(() => chosen ?? first());
  const keys = useMemo<readonly KeyButton[]>(() => {
    if (scene === null) return [];
    const { arrows, others, repeats } = sceneKeys(production, scene);
    return [...arrows, ...others].map((key) => ({
      key,
      label: labelOf(key),
      repeats: repeats.has(key),
    }));
  }, [production, scene]);
  const controls = useMemo(() => {
    const its = scene === null ? null : sceneControls(production, scene);
    if (scene === null || !its || !hasControls(its)) return null;
    const buttons = its.buttons.map((b): KeyButton => ({
      key: controlKey(b.button),
      label: b.words ?? words.t('keys.button', { n: b.button }),
      repeats: b.repeats,
      control: true,
    }));
    const free = controlKeys(production, scene);
    // Only what the scene has: a key for a joystick that isn't there does nothing.
    const has = new Set(its.buttons.map((b) => b.button));
    return {
      joystick: its.joystick,
      buttons,
      steer: its.joystick ? free.steer : new Map<string, string>(),
      press: new Map([...free.buttons].filter(([, b]) => has.has(b))),
    };
  }, [production, scene]);

  const active = playing && !away;
  // One push and one press of each button, from everything that can make them.
  const [film] = useState(() => {
    let to: (event: ViewerControl) => void = () => {};
    const send = (event: ViewerControl) => to(event);
    return {
      /** Where it all goes: this render's `onControl`. */
      sendTo(next: (event: ViewerControl) => void) {
        to = next;
      },
      steer: steering((push) => send({ kind: 'steer', ...push })),
      press: pressing((kind, button) => send({ kind, button })),
      /** The ways pushed with the arrow buttons, and the controls' keys down on a keyboard. */
      arrows: new Set<string>(),
      typed: new Set<string>(),
    };
  });
  const now = useRef({ ...props, active, controls });
  useEffect(() => {
    now.current = { ...props, active, controls };
    film.sendTo(props.onControl);
  });
  const letGo = useCallback(() => {
    film.arrows.clear();
    film.typed.clear();
    film.steer.letGo();
    film.press.letGo();
  }, [film]);
  // Nothing stays down as the film stops or a question comes.
  useEffect(() => {
    if (!active) return;
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [active, letGo]);
  /** What the keys down on a keyboard come to, for this scene's controls. */
  const type = useCallback(
    (its: NonNullable<typeof controls>) => {
      const typed = [...film.typed];
      film.steer.push('keyboard', pushOf(new Set(typed.flatMap((k) => its.steer.get(k) ?? []))));
      for (const button of [1, 2] as const)
        film.press.set(
          'keyboard',
          button,
          typed.some((k) => its.press.get(k) === button),
        );
    },
    [film],
  );
  // The page isn't told of a key let go while the browser's own menu is open. An on-screen button
  // that's kept on, and a gamepad, are as they were.
  useEffect(() => {
    if (!active) return;
    const menu = (e: MouseEvent) => {
      const { controls: its } = now.current;
      if (e.defaultPrevented || !its) return;
      film.typed.clear();
      type(its);
    };
    window.addEventListener('contextmenu', menu);
    return () => window.removeEventListener('contextmenu', menu);
  }, [active, film, type]);
  // What's held goes on into the next scene, as nothing more comes from a finger that's kept still,
  // and an event there for letting go mustn't run while nobody has. What the scene hasn't got is
  // let go.
  useEffect(() => {
    const { controls: its } = now.current;
    if (!its) return letGo();
    for (const key of film.typed)
      if (!its.steer.has(key) && !its.press.has(key)) film.typed.delete(key);
    if (!its.joystick) film.steer.letGo();
    film.press.letGo((button) => its.buttons.some((b) => b.key === controlKey(button)));
    type(its);
  }, [scene, film, letGo, type]);

  /** While a button's own press is on its way, so it isn't taken for a keyboard's. */
  const sending = useRef(false);
  const send = (type: 'keydown' | 'keyup', name: string) => {
    const canvas = host.current?.querySelector('canvas');
    const key = browserKey(name);
    if (!canvas || key === null) return;
    sending.current = true;
    sendFromButton(canvas, type, key);
    sending.current = false;
  };
  const pressed = (key: string, down: boolean) => {
    const way = WAY.get(key);
    const button = buttonOf(key);
    if (way !== undefined) {
      if (down) film.arrows.add(way);
      else film.arrows.delete(way);
      film.steer.push('arrows', pushOf(film.arrows));
    } else if (button !== null) film.press.set('screen', button, down);
    else send(down ? 'keydown' : 'keyup', key);
  };

  // A keyboard's keys come to the picture, or are passed to it (`useViewerKeys`).
  useEffect(() => {
    const picture = host.current;
    const listen = (e: KeyboardEvent) => {
      const { controls: its, active: playable } = now.current;
      const key = sending.current ? null : keyName(e.key);
      if (key === null || !its || (!its.steer.has(key) && !its.press.has(key))) return;
      if (e.type === 'keyup') film.typed.delete(key);
      else if (!playable || e.ctrlKey || e.altKey || e.metaKey) return;
      else film.typed.add(key);
      type(its);
    };
    picture?.addEventListener('keydown', listen, true);
    picture?.addEventListener('keyup', listen, true);
    return () => {
      picture?.removeEventListener('keydown', listen, true);
      picture?.removeEventListener('keyup', listen, true);
    };
  }, [host, film, type]);
  /** One that's kept on in the strip goes off as its key is pressed on a keyboard. */
  const onKeyboard = (heard: (key: string) => void) => {
    const picture = host.current;
    const listen = (e: KeyboardEvent) => {
      const name = sending.current ? null : keyName(e.key);
      if (name === null) return;
      heard(name);
      const way = controls?.steer.get(name);
      const button = controls?.press.get(name);
      if (way !== undefined) heard(STEER_KEYS[way as keyof typeof STEER_KEYS]);
      if (button !== undefined) heard(controlKey(button));
    };
    picture?.addEventListener('keydown', listen, true);
    return () => picture?.removeEventListener('keydown', listen, true);
  };

  // A gamepad, in a film with a scene that it can work.
  const forPads = useMemo(
    () =>
      production.manifest.runningOrder.some((r) => hasControls(sceneControls(production, r.scene))),
    [production],
  );
  const [pad, setPad] = useState<'ready' | 'lost' | 'unknown' | null>(null);
  useEffect(() => {
    if (!forPads) return;
    return watchPads({
      onReady: () => setPad('ready'),
      onUnknown: (there) => setPad((was) => (there ? 'unknown' : was === 'unknown' ? null : was)),
      onLost: () => {
        const stops = now.current.playing;
        setPad(stops ? 'lost' : null);
        if (stops) now.current.onPause();
      },
      onState: ({ push, button1, button2 }) => {
        const { active: playable, controls: its } = now.current;
        if (!playable || !its) return;
        if (its.joystick) film.steer.push('gamepad', push);
        const has = (button: 1 | 2) => its.buttons.some((b) => b.key === controlKey(button));
        film.press.set('gamepad', 1, button1 && has(1));
        film.press.set('gamepad', 2, button2 && has(2));
      },
    });
  }, [forPads, film]);
  // Playing again, it isn't paused any more.
  const [wasPlaying, setWasPlaying] = useState(playing);
  if (playing !== wasPlaying) {
    setWasPlaying(playing);
    if (playing && pad === 'lost') setPad(null);
  }

  /** What's said of a gamepad, under the picture. For one that won't work, what's there to use. */
  const padNews = () => {
    if (pad === null) return null;
    if (pad !== 'unknown') return words.t(pad === 'ready' ? 'keys.padReady' : 'keys.padLost');
    if (!controls) return null;
    if (!choice.shown) return words.t('keys.padUnknown.hidden');
    const joystick = controls.joystick && !choice.arrows;
    return words.t(joystick ? 'keys.padUnknown.joystick' : 'keys.padUnknown.buttons');
  };

  const strip = [...(controls?.buttons ?? []), ...keys];
  return (
    <>
      {strip.length === 0 && !controls?.joystick ? (
        <div className="ss-keys-room" hidden={away} />
      ) : (
        <div hidden={away}>
          <KeyButtons
            keys={strip}
            active={active}
            choice={choice}
            onChoice={(next) => {
              chosen = next;
              setChoice(next);
            }}
            onDown={(key) => pressed(key, true)}
            onUp={(key) => pressed(key, false)}
            onPush={
              controls?.joystick
                ? (across, forwards) => film.steer.push('joystick', { across, forwards })
                : undefined
            }
            onKeyboard={onKeyboard}
          />
        </div>
      )}
      {/* Under everything, so no button moves; and always there, so a screen reader hears it. */}
      {forPads && (
        <p role="status" className="ss-keys-news">
          {padNews()}
        </p>
      )}
    </>
  );
}
