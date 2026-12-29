import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuestionBox, type QuestionBoxProps } from './QuestionBox.tsx';

// The box for what a film asks its viewer (spec 22 section 7).

afterEach(cleanup);

function ask(over: Partial<QuestionBoxProps>) {
  const onAnswer = vi.fn();
  const view = render(
    <>
      <button>Pause</button>
      <input aria-label="Code" />
    </>,
  );
  const show = () =>
    view.rerender(
      <>
        <button>Pause</button>
        <input aria-label="Code" />
        <QuestionBox
          kind="words"
          message="What is the magic word?"
          choices={[]}
          {...over}
          onAnswer={onAnswer}
        />
      </>,
    );
  const close = () =>
    view.rerender(
      <>
        <button>Pause</button>
        <input aria-label="Code" />
      </>,
    );
  return { onAnswer, show, close };
}
const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Your answer' });
const heading = () => screen.getByText('What is the magic word?');

describe('QuestionBox', () => {
  it('starts on the question, so a key held for the game doesn’t answer', async () => {
    const { onAnswer, show } = ask({ kind: 'yesOrNo' });
    show();
    expect(screen.getByRole('group', { name: 'Question' })).toBeTruthy();
    expect(document.activeElement).toBe(heading());
    await userEvent.keyboard(' {Enter}');
    expect(onAnswer).not.toHaveBeenCalled();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onAnswer.mock.calls).toEqual([[false]]);
  });

  it('answers yes with true, and draws both alike', async () => {
    const { onAnswer, show } = ask({ kind: 'yesOrNo' });
    show();
    const [yes, no] = ['Yes', 'No'].map((name) => screen.getByRole('button', { name }));
    expect(yes!.dataset.variant).toBe(no!.dataset.variant);
    await userEvent.click(yes!);
    expect(onAnswer.mock.calls).toEqual([[true]]);
  });

  it('gives a choice’s words, and says where each one is in the list', async () => {
    const { onAnswer, show } = ask({
      kind: 'choice',
      choices: ['the left door', 'the right door'],
    });
    show();
    const right = screen.getByRole('button', { name: 'the right door, 2 of 2' });
    expect(right.textContent).toBe('the right door');
    await userEvent.click(right);
    expect(onAnswer.mock.calls).toEqual([['the right door']]);
  });

  it('takes words as they’re typed, with Enter, and starts from the question itself', async () => {
    const { onAnswer, show } = ask({});
    show();
    await userEvent.keyboard('open sesame{Enter}');
    expect(field().value).toBe('open sesame');
    expect(onAnswer.mock.calls).toEqual([['open sesame']]);
  });

  it('takes no words as an answer in words, as the runtime does', async () => {
    const { onAnswer, show } = ask({});
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Answer' }));
    expect(onAnswer.mock.calls).toEqual([['']]);
  });

  it.each([
    ['number', '', 'Type your answer first.'],
    ['number', 'lots', 'That isn’t a number. Type digits, like 2 or 0.5.'],
    ['wholeNumber', '2.5', 'That needs a whole number, like 3.'],
    ['wholeNumber', '2,5', 'That needs a whole number, like 3.'],
    ['number', '0x10', 'That isn’t a number. Type digits, like 2 or 0.5.'],
    ['number', '1e3', 'That isn’t a number. Type digits, like 2 or 0.5.'],
    ['number', '1,00,000', 'That isn’t a number. Type digits, like 2 or 0.5.'],
    ['number', '1.2.3', 'That isn’t a number. Type digits, like 2 or 0.5.'],
    ['number', '--2', 'That isn’t a number. Type digits, like 2 or 0.5.'],
    ['number', '-', 'That isn’t a number. Type digits, like 2 or 0.5.'],
  ] as const)('says why %s “%s” won’t do, and keeps what was typed', async (kind, typed, why) => {
    const { onAnswer, show } = ask({ kind });
    show();
    if (typed) await userEvent.type(field(), typed);
    await userEvent.click(screen.getByRole('button', { name: 'Answer' }));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(why);
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe(typed);
    expect(field().getAttribute('aria-invalid')).toBe('true');
    await userEvent.clear(field());
    await userEvent.type(field(), '7');
    expect(screen.getByRole('alert').textContent).toBe('');
    await userEvent.keyboard('{Enter}');
    expect(onAnswer.mock.calls).toEqual([[7]]);
  });

  // S2's review: "1,000" was taken as 1.
  it.each([
    ['number', ' 0,5 ', 0.5],
    ['number', '2,50', 2.5],
    ['number', '0,125', 0.125],
    ['number', '1,000', 1000],
    ['number', '-1,234.5', -1234.5],
    ['number', '.5', 0.5],
    ['number', '5.', 5],
    ['number', '+3', 3],
    ['number', '−3', -3],
    ['wholeNumber', '1,000', 1000],
    ['wholeNumber', '12,345,678', 12345678],
    ['wholeNumber', '007', 7],
  ] as const)('reads %s “%s” as %d', async (kind, typed, answer) => {
    const { onAnswer, show } = ask({ kind });
    show();
    await userEvent.type(field(), `${typed}{Enter}`);
    expect(onAnswer.mock.calls).toEqual([[answer]]);
  });

  it('gives the focus back when it closes', async () => {
    const { show, close } = ask({});
    const pause = screen.getByRole('button', { name: 'Pause' });
    pause.focus();
    show();
    await userEvent.type(field(), 'x');
    close();
    expect(document.activeElement).toBe(pause);
  });

  it('leaves somebody typing elsewhere where they are, before and after', async () => {
    const { show, close } = ask({});
    const code = screen.getByRole('textbox', { name: 'Code' });
    code.focus();
    show();
    expect(document.activeElement).toBe(code);
    close();
    expect(document.activeElement).toBe(code);
  });

  it('starts on the question from a tick box, as nobody types in one', () => {
    render(<input type="checkbox" aria-label="Big steps" />);
    screen.getByRole('checkbox').focus();
    const { show } = ask({});
    show();
    expect(document.activeElement).toBe(heading());
  });
});
