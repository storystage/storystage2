/**
 * The score a film shows its viewer (`docs/spec/22-games-and-rides.md`, section 2.1): the maker's
 * words and each value, at the picture's top right. Put it inside the picture's own box. Nothing in
 * it can be pressed, so a click there is still one on the picture.
 */
import { useEffect, useRef, useState } from 'react';
import { messages } from './messages.ts';

/** The most values a picture has room for. The maker is told where they switch one on. */
export const SCORE_LIMIT = 4;

/** How long a change waits to be read out, for the ones just after it, and between two (ms). */
const SETTLE = 1_000;
const BETWEEN = 4_000;

/** The most letters of a value in words. */
const WORDS = 20;

export interface ScoreValue {
  readonly id: string;
  /** The maker's words for it. */
  readonly words: string;
  readonly value: number | string | boolean;
}

/** "Coins: 3", "Has the key: yes", or "Time: 2.33". */
export function scoreLine({ words, value }: ScoreValue): string {
  let said: string;
  if (typeof value === 'boolean') said = messages.t(value ? 'score.yes' : 'score.no');
  // Never "-0", which a small minus number would round to.
  else if (typeof value === 'number') said = String(Math.round(value * 100) / 100 || 0);
  else {
    const letters = [...value];
    said = letters.length > WORDS ? `${letters.slice(0, WORDS).join('').trimEnd()}…` : value;
  }
  return messages.t('score.line', { words, value: said });
}

export function Score({ shown }: { readonly shown: readonly ScoreValue[] }) {
  const lines = shown
    .slice(0, SCORE_LIMIT)
    .map((v) => ({ id: v.id, words: v.words, line: scoreLine(v) }));
  return (
    <>
      {lines.length > 0 && (
        <div className="ss-score">
          {lines.map(({ id, words, line }) => (
            // Where there isn't room, the words are cut short, and the value never is.
            <span key={id}>
              <span className="ss-score-words">{words}</span>
              <span className="ss-score-value">{line.slice(words.length)}</span>
            </span>
          ))}
        </div>
      )}
      <Said lines={lines} />
    </>
  );
}

/**
 * What changed, for a screen reader, without interrupting. A clock changes all the time, and a film
 * running ahead to its place goes through many values at once, so only the latest is read, and not
 * more than once every few seconds.
 */
function Said({ lines }: { readonly lines: readonly { id: string; line: string }[] }) {
  const [said, setSaid] = useState('');
  const now = useRef(lines);
  const read = useRef(new Map<string, string>());
  const last = useRef(-BETWEEN);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const all = lines.map((l) => l.line).join('\n');
  useEffect(() => {
    now.current = lines;
    const changed = () => now.current.filter((l) => read.current.get(l.id) !== l.line);
    if (timer.current !== null || changed().length === 0) return;
    const wait = Math.max(SETTLE, last.current + BETWEEN - performance.now());
    timer.current = setTimeout(() => {
      timer.current = null;
      const latest = changed();
      read.current = new Map(now.current.map((l) => [l.id, l.line]));
      if (latest.length === 0) return;
      last.current = performance.now();
      setSaid(latest.map((l) => l.line).join('. '));
    }, wait);
    // The lines are made again each time the picture is drawn: their words say when they've changed.
  }, [all]);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    },
    [],
  );
  return (
    <span role="status" className="ss-visually-hidden">
      {said}
    </span>
  );
}
