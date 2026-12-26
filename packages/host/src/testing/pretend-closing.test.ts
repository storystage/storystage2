import { expect, it } from 'vitest';
import type { CloseAnswer } from '../closing.ts';
import { pretendClosing } from './pretend-closing.ts';

it('asks once while the studio answers, and closes only on close', async () => {
  const closing = pretendClosing();
  let asked = 0;
  let finish: (answer: CloseAnswer) => void = () => {};
  closing.onClose(() => {
    asked++;
    return new Promise((resolve) => (finish = resolve));
  });
  const first = closing.press();
  expect(await closing.press()).toBeNull();
  finish('stay');
  expect(await first).toBe('stay');
  expect(asked).toBe(1);
  expect(closing.closed()).toBe(false);
  await closing.closeNow();
  expect(closing.closed()).toBe(true);
});

it('stays open when the studio’s answer throws', async () => {
  const closing = pretendClosing();
  closing.onClose(() => Promise.reject(new Error('no room')));
  expect(await closing.press()).toBe('stay');
  expect(closing.closed()).toBe(false);
});
