/**
 * What a film asks its viewer (`docs/spec/22-games-and-rides.md`, section 7): one box for all the
 * questions, under the picture, in the Screening room, in Rehearse and in the Player. The film waits
 * until it's answered, so there's no way past it but an answer; Stop is the player's.
 *
 * Give it the question's `id` as its key, so that each question is a new box.
 */
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Button } from './Button.tsx';
import { messages } from './messages.ts';
import { TextField } from './TextField.tsx';

export type QuestionAnswer = boolean | string | number;

export interface QuestionBoxProps {
  readonly kind: 'yesOrNo' | 'words' | 'number' | 'wholeNumber' | 'choice';
  /** The maker's words. */
  readonly message: string;
  /** For `choice`: each a button, in the maker's order. */
  readonly choices: readonly string[];
  onAnswer(answer: QuestionAnswer): void;
}

/** Longer than any answer a film can use, and short enough that nothing stalls. */
const MOST = 200;

const isEditable = (el: Element | null) =>
  el !== null &&
  (el.matches('input:not([type="checkbox"], [type="radio"]), textarea, select') ||
    (el as HTMLElement).isContentEditable === true);

/**
 * A number as people type one: digits, one sign and one decimal mark, or `null`. A comma is the
 * decimal mark ("2,5") unless it can only be in thousands: "1,000", and never "0,125".
 */
function numberIn(typed: string): number | null {
  const text = typed.trim().replace('−', '-');
  const digits = /^[-+]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(text)
    ? text.replaceAll(',', '')
    : text.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}

/** What's typed as an answer, or why it won't do. */
function read(
  kind: QuestionBoxProps['kind'],
  typed: string,
): { readonly answer: string | number } | { readonly problem: string } {
  if (kind === 'words') return { answer: typed };
  if (typed.trim() === '') return { problem: messages.t('question.nothing') };
  const n = numberIn(typed);
  if (n === null) return { problem: messages.t('question.notNumber') };
  if (kind === 'wholeNumber' && !Number.isSafeInteger(n))
    return { problem: messages.t('question.notWhole') };
  return { answer: n };
}

export function QuestionBox({ kind, message, choices, onAnswer }: QuestionBoxProps) {
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef<HTMLParagraphElement>(null);
  /** Where the focus was as the box came. */
  const came = useRef<Element | null>(null);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const why = useId();
  const typing = kind === 'words' || kind === 'number' || kind === 'wholeNumber';

  /**
   * The focus starts on the question, so it's read out, and a key held for the game (Space, to
   * jump) can't answer it. It goes back where it was once the box closes. Somebody typing
   * elsewhere, as in the code beside Rehearse, isn't pulled away.
   */
  useLayoutEffect(() => {
    const here = box.current!;
    // Kept from the first time: React's StrictMode runs this twice, and by then it's in the box.
    const before = (came.current ??= document.activeElement);
    if (!isEditable(before)) {
      asked.current!.focus({ preventScroll: true });
      here.scrollIntoView?.({ block: 'nearest' });
    }
    return () => {
      if (!here.contains(document.activeElement)) return;
      if (!(before instanceof HTMLElement)) return;
      const back = () => {
        if (before.isConnected) before.focus({ preventScroll: true });
      };
      back();
      // Once more when everything is drawn: what it was on may have been put away for the box.
      queueMicrotask(() => {
        if (document.activeElement === document.body) back();
      });
    };
  }, []);

  /** A new key on the question starts the answer, so nobody has to find the box first. */
  const startTyping = (e: KeyboardEvent) => {
    if (!typing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ([...e.key].length === 1 && e.key !== ' ') box.current!.querySelector('input')!.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = read(kind, typed);
    if ('answer' in result) return onAnswer(result.answer);
    setProblem(result.problem);
    box.current!.querySelector('input')!.focus();
  };

  return (
    <div ref={box} role="group" aria-label={messages.t('question.name')} className="ss-question">
      <p ref={asked} tabIndex={-1} className="ss-question-words" onKeyDown={startTyping}>
        {message}
      </p>
      {typing ? (
        <form className="ss-question-typed" onSubmit={submit} noValidate>
          <TextField
            label={messages.t('question.yours')}
            hideLabel
            value={typed}
            maxLength={MOST}
            autoComplete="off"
            inputMode={kind === 'words' ? 'text' : kind === 'number' ? 'decimal' : 'numeric'}
            isInvalid={problem !== null}
            {...(problem === null ? {} : { 'aria-describedby': why })}
            onChange={(v) => {
              setTyped(v);
              setProblem(null);
            }}
          />
          <Button type="submit" variant="primary">
            {messages.t('question.answer')}
          </Button>
          {/* Always there, so a screen reader hears it when it comes. */}
          <p id={why} role="alert" className="ss-question-problem">
            {problem}
          </p>
        </form>
      ) : (
        <div className="ss-question-choices">
          {kind === 'yesOrNo'
            ? ([true, false] as const).map((yes) => (
                <Button key={String(yes)} variant="secondary" onPress={() => onAnswer(yes)}>
                  {messages.t(yes ? 'question.yes' : 'question.no')}
                </Button>
              ))
            : choices.map((choice, i) => (
                <Button
                  key={choice}
                  variant="secondary"
                  aria-label={messages.t('question.choice', {
                    choice,
                    n: i + 1,
                    total: choices.length,
                  })}
                  onPress={() => onAnswer(choice)}
                >
                  {choice}
                </Button>
              ))}
        </div>
      )}
    </div>
  );
}
