import { describe, expect, it } from 'vitest';
import { tauriClosing, type CloseAnswer } from './closing.ts';

class FakeChannel {
  static last: FakeChannel;
  onmessage: (message: unknown) => void = () => {};
  constructor() {
    FakeChannel.last = this;
  }
}

function app(refuse = false) {
  const answers: unknown[] = [];
  let watched = 0;
  const closing = tauriClosing(async (command, args) => {
    if (refuse) throw new Error('not_here');
    if (command === 'close_watch') watched++;
    if (command === 'close_answer') answers.push(args);
    return undefined;
  }, FakeChannel);
  const close = async (message: unknown = 'closing') => {
    FakeChannel.last.onmessage(message);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { closing, answers, close, watched: () => watched };
}

describe('closing the window in the desktop apps', () => {
  it('waits for the studio, and passes on its answer', async () => {
    const { closing, answers, close } = app();
    let finish: (answer: CloseAnswer) => void = () => {};
    closing.onClose(() => new Promise((resolve) => (finish = resolve)));
    await close();
    expect(answers).toEqual([]);
    finish('close');
    await new Promise((r) => setTimeout(r, 0));
    expect(answers).toEqual([{ answer: 'close' }]);
  });

  it('stays open when saving goes wrong', async () => {
    const { closing, answers, close } = app();
    closing.onClose(async () => {
      throw new Error('the disk is full');
    });
    await close();
    expect(answers).toEqual([{ answer: 'stay' }]);
  });

  it('asks the latest handler only, over one channel, and lets go when stopped', async () => {
    const { closing, answers, close, watched } = app();
    const stopFirst = closing.onClose(async () => 'stay');
    const stopSecond = closing.onClose(async () => 'close');
    stopFirst();
    await close();
    expect(answers).toEqual([{ answer: 'close' }]);
    expect(watched()).toBe(1);
    stopSecond();
    await close();
    expect(answers).toEqual([{ answer: 'close' }, { answer: 'close' }]);
  });

  it('ignores anything else on the channel, and an app that can’t hold a close', async () => {
    const { closing, answers, close } = app();
    closing.onClose(async () => 'close');
    await close({ type: 'closing' });
    expect(answers).toEqual([]);
    const older = app(true);
    expect(() => older.closing.onClose(async () => 'close')).not.toThrow();
    await older.close();
  });
});
