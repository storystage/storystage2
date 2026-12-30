import { sceneKeys, type Production, type SceneId } from '@storystage/production';
import { browserKey, keyName } from '@storystage/stage';
import { STORY_WORDS } from '@storystage/story-api';
import { KeyButtons, type KeyButton, type KeyButtonsChoice } from '@storystage/ui';
import { words } from '../strings.ts';
import { useMemo, useRef, useState, type RefObject } from 'react';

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

export interface SceneKeyButtonsProps {
  /** What holds the stage's canvas. */
  readonly host: RefObject<HTMLElement | null>;
  readonly production: Production;
  /** The scene on the stage; `null` for none. */
  readonly scene: SceneId | null;
  readonly playing: boolean;
  /** A question has the buttons' place: they come back as they were, with the focus. */
  readonly away: boolean;
}

/**
 * Buttons for the keys the scene uses, in the row under the picture. Each press goes to the picture
 * as a key press does, so that a button is its key. A scene without keys keeps the row's space, in a
 * film where another has them (`filmHasKeys`).
 */
export function SceneKeyButtons({ host, production, scene, playing, away }: SceneKeyButtonsProps) {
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

  /** While a button's own press is on its way, so it isn't taken for a keyboard's. */
  const sending = useRef(false);
  const send = (type: 'keydown' | 'keyup', name: string) => {
    const canvas = host.current?.querySelector('canvas');
    const key = browserKey(name);
    if (!canvas || key === null) return;
    sending.current = true;
    canvas.dispatchEvent(new KeyboardEvent(type, { key }));
    sending.current = false;
  };
  // A keyboard's keys come to the picture, or are passed to it (`useViewerKeys`).
  const onKeyboard = (heard: (key: string) => void) => {
    const picture = host.current;
    const listen = (e: KeyboardEvent) => {
      const name = sending.current ? null : keyName(e.key);
      if (name !== null) heard(name);
    };
    picture?.addEventListener('keydown', listen, true);
    return () => picture?.removeEventListener('keydown', listen, true);
  };

  if (keys.length === 0) return <div className="ss-keys-room" hidden={away} />;
  return (
    <div hidden={away}>
      <KeyButtons
        keys={keys}
        active={playing && !away}
        choice={choice}
        onChoice={(next) => {
          chosen = next;
          setChoice(next);
        }}
        onDown={(key) => send('keydown', key)}
        onUp={(key) => send('keyup', key)}
        onKeyboard={onKeyboard}
      />
    </div>
  );
}
