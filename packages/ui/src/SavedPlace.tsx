/**
 * Where somebody had got to in a film they play (`docs/spec/22-games-and-rides.md`, section 3): the
 * questions "carry on or start again?" and "start again from the beginning?", which cover the picture
 * while nothing plays, and the line under the player that says a place has been saved. The studio and
 * the Player both use them.
 *
 * Neither answer is pushed: the two buttons look the same, and neither has the focus. Nothing about
 * the saved place shows before it's answered, as it may be somebody else's.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button } from './Button.tsx';
import { messages } from './messages.ts';

/** A browser may clear what it keeps, and anybody who uses it can see it, so its words say so. */
export type PlaceKeptIn = 'device' | 'browser';

interface CoverProps {
  readonly words: string;
  /** Escape does this: what leaves everything as it is. */
  onLeave(): void;
  /** Above the words. */
  readonly back?: ReactNode;
  readonly children: ReactNode;
}

function Cover({ words, onLeave, back, children }: CoverProps) {
  const cover = useRef<HTMLDivElement>(null);
  const asked = useRef<HTMLParagraphElement>(null);
  const label = useId();
  // Where the focus came from. Kept from the first time, as React's StrictMode runs effects twice.
  const came = useRef<Element | null>(null);

  // On the words, so they're read out and a key held for the game answers nothing.
  useLayoutEffect(() => {
    const here = cover.current!;
    const before = (came.current ??= document.activeElement);
    asked.current!.focus({ preventScroll: true });
    // All of it, with its way out, in a window that's scrolled past the picture's top.
    here.scrollIntoView?.({ block: 'nearest' });
    return () => {
      if (!here.contains(document.activeElement)) return;
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onLeave();
  };
  return (
    <div
      ref={cover}
      role="group"
      aria-labelledby={label}
      className="ss-place-cover"
      onKeyDown={onKeyDown}
    >
      {back}
      <p ref={asked} id={label} tabIndex={-1} className="ss-place-words">
        {words}
      </p>
      <div className="ss-place-choices">{children}</div>
    </div>
  );
}

export interface CarryOnQuestionProps {
  readonly keptIn: PlaceKeptIn;
  onCarryOn(): void;
  onStartAgain(): void;
  /** Leaves without choosing: nothing plays, and nothing is cleared. */
  onBack(): void;
}

/** A film with a saved place is opened to play. */
export function CarryOnQuestion({ keptIn, onCarryOn, onStartAgain, onBack }: CarryOnQuestionProps) {
  return (
    <Cover
      words={messages.t(keptIn === 'browser' ? 'place.askBrowser' : 'place.askDevice')}
      onLeave={onBack}
      back={
        <div className="ss-place-back">
          <Button variant="quiet" icon="arrow_back" onPress={onBack}>
            {messages.t('place.back')}
          </Button>
        </div>
      }
    >
      <Button variant="secondary" onPress={onCarryOn}>
        {messages.t('place.carryOn')}
      </Button>
      <Button variant="secondary" onPress={onStartAgain}>
        {messages.t('place.startAgain')}
      </Button>
    </Cover>
  );
}

export interface StartAgainQuestionProps {
  /** A place is saved, so starting again clears it. */
  readonly saved: boolean;
  onStartAgain(): void;
  onKeepPlaying(): void;
}

/** "Start again", pressed as the film plays. */
export function StartAgainQuestion({
  saved,
  onStartAgain,
  onKeepPlaying,
}: StartAgainQuestionProps) {
  return (
    <Cover words={messages.t(saved ? 'place.sureSaved' : 'place.sure')} onLeave={onKeepPlaying}>
      <Button variant="secondary" onPress={onStartAgain}>
        {messages.t('place.startAgain')}
      </Button>
      <Button variant="secondary" onPress={onKeepPlaying}>
        {messages.t('place.keepPlaying')}
      </Button>
    </Cover>
  );
}

/** What the line under the player can say. */
export type PlaceNews =
  | 'saved'
  | 'changed'
  /** The school turned saving off. */
  | 'off'
  /** It's off, and the school didn't say so: its settings can't be read. */
  | 'offForNow'
  /** One may be there, and couldn't be read as the film started. This play leaves it alone. */
  | 'notOpened'
  | 'notSaved'
  | 'notKept';

export interface PlaceLineProps {
  readonly news: PlaceNews | null;
  readonly keptIn: PlaceKeptIn;
  onOk(): void;
  /** For `notKept`: saves the film to My films, which has somewhere for a place. */
  onKeep?(): void;
}

/**
 * It comes under everything else, so no button moves or is covered, and the film plays on. The focus
 * stays in the game. Keep it there with `news` null, so that a screen reader hears it when it comes.
 */
export function PlaceLine({ news, keptIn, onOk, onKeep }: PlaceLineProps) {
  const words =
    news === null
      ? null
      : news === 'saved'
        ? messages.t(keptIn === 'browser' ? 'place.savedBrowser' : 'place.savedDevice')
        : messages.t(`place.${news}`);
  const line = useRef<HTMLDivElement>(null);
  // It's below the picture and its buttons, so in a small window it would come out of sight.
  useEffect(() => {
    if (news !== null) line.current!.scrollIntoView?.({ block: 'nearest' });
  }, [news]);
  return (
    <div ref={line} className="ss-place-line">
      <span role="status">{words}</span>
      {words !== null && (
        <div className="ss-place-answers">
          {news === 'notKept' && onKeep && (
            <Button variant="secondary" onPress={onKeep}>
              {messages.t('place.keepFilm')}
            </Button>
          )}
          <Button variant="secondary" onPress={onOk}>
            {messages.t(news === 'notKept' ? 'place.notNow' : 'place.ok')}
          </Button>
        </div>
      )}
    </div>
  );
}
