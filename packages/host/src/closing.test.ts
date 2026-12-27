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
  let turns = 0;
  const close = async (message: unknown = ++turns) => {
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
    expect(answers).toEqual([{ turn: 1, answer: 'close' }]);
  });

  it('says which close it answers, so a slow save can’t answer a later one', async () => {
    const { closing, answers, close } = app();
    const finish: ((answer: CloseAnswer) => void)[] = [];
    closing.onClose(() => new Promise((resolve) => finish.push(resolve)));
    await close();
    await close();
    finish[1]?.('stay');
    await new Promise((r) => setTimeout(r, 0));
    finish[0]?.('close');
    await new Promise((r) => setTimeout(r, 0));
    expect(answers).toEqual([
      { turn: 2, answer: 'stay' },
      { turn: 1, answer: 'close' },
    ]);
  });

  it('stays open when saving goes wrong', async () => {
    const { closing, answers, close } = app();
    closing.onClose(async () => {
      throw new Error('the disk is full');
    });
    await close();
    expect(answers).toEqual([{ turn: 1, answer: 'stay' }]);
  });

  it('asks the latest handler only, over one channel, and lets go when stopped', async () => {
    const { closing, answers, close, watched } = app();
    const stopFirst = closing.onClose(async () => 'stay');
    const stopSecond = closing.onClose(async () => 'close');
    stopFirst();
    await close();
    expect(answers).toEqual([{ turn: 1, answer: 'close' }]);
    expect(watched()).toBe(1);
    stopSecond();
    await close();
    expect(answers).toEqual([
      { turn: 1, answer: 'close' },
      { turn: 2, answer: 'close' },
    ]);
  });

  it('ignores anything else on the channel, and an app that can’t hold a close', async () => {
    const { closing, answers, close } = app();
    closing.onClose(async () => 'close');
    for (const message of ['closing', { turn: 1 }, 0, 1.5, null]) await close(message);
    expect(answers).toEqual([]);
    const older = app(true);
    expect(() => older.closing.onClose(async () => 'close')).not.toThrow();
    await older.close();
  });
});
