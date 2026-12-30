import { describe, expect, it, vi } from 'vitest';
import { pretendUpdates } from './testing/index.ts';
import { isUpdateState, tauriUpdates, UPDATE_TEXT_LIMIT, type UpdateState } from './updates.ts';

const IDLE: UpdateState = pretendUpdates().state();
const OFFER = {
  version: '0.3.0',
  kind: 'newer',
  bytes: 615_000_000,
  notes: 'More animals.',
  reason: '',
  afterSmall: false,
} as const;

class FakeChannel {
  static last: FakeChannel;
  onmessage: (message: unknown) => void = () => {};
  constructor() {
    FakeChannel.last = this;
  }
}

describe('updates in the desktop apps', () => {
  it('are null where the native layer has none, or says something else', async () => {
    const refused = async () => {
      throw new Error('Command update_watch not found');
    };
    expect(await tauriUpdates(refused, FakeChannel)).toBeNull();
    expect(await tauriUpdates(async () => ({ phase: 'magic' }), FakeChannel)).toBeNull();
    expect(await tauriUpdates(async () => undefined, FakeChannel)).toBeNull();
  });

  it('give the state at once, then each change, and ignore anything malformed', async () => {
    const updates = (await tauriUpdates(async () => IDLE, FakeChannel))!;
    expect(updates.state()).toEqual(IDLE);
    const listener = vi.fn();
    const stop = updates.subscribe(listener);

    FakeChannel.last.onmessage({ ...IDLE, phase: 'available', offer: OFFER, notice: true });
    expect(updates.state().offer).toEqual(OFFER);
    const before = updates.state();
    FakeChannel.last.onmessage({
      ...IDLE,
      phase: 'available',
      offer: { ...OFFER, version: '../x' },
    });
    expect(updates.state()).toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    FakeChannel.last.onmessage(IDLE);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keep a change that came before the first answer', async () => {
    const checking = { ...IDLE, phase: 'checking' };
    const updates = await tauriUpdates(async () => {
      FakeChannel.last.onmessage(checking);
      return IDLE;
    }, FakeChannel);
    expect(updates!.state()).toEqual(checking);
  });

  it('never send a version, an address or a file', async () => {
    const asked: [string, unknown][] = [];
    const updates = (await tauriUpdates(async (command, args) => {
      asked.push([command, args]);
      return IDLE;
    }, FakeChannel))!;
    asked.length = 0;
    await updates.check();
    await updates.download();
    await updates.cancel();
    await updates.notNow();
    await updates.installNow();
    await updates.installOnClose(true);
    await updates.setAutomatic(false);
    expect(asked).toEqual([
      ['update_check', undefined],
      ['update_download', undefined],
      ['update_cancel', undefined],
      ['update_not_now', undefined],
      ['update_install_now', undefined],
      ['update_install_on_close', { on: true }],
      ['update_automatic', { on: false }],
    ]);
  });

  it('say why something was refused, by its code', async () => {
    let reason: unknown = 'busy';
    const updates = (await tauriUpdates(async (command) => {
      if (command === 'update_watch') return IDLE;
      throw reason;
    }, FakeChannel))!;
    await expect(updates.installNow()).rejects.toMatchObject({ code: 'busy' });
    reason = new Error('something else');
    await expect(updates.installNow()).rejects.toMatchObject({ code: 'internal' });
  });

  it('cut long text, counting an emoji as one character, and never refuse it', async () => {
    const shown = async (notes: string) => {
      const reply = { ...IDLE, phase: 'available', offer: { ...OFFER, notes }, withdrawn: notes };
      const updates = await tauriUpdates(async () => reply, FakeChannel);
      return updates?.state();
    };
    const full = '🦉'.repeat(UPDATE_TEXT_LIMIT);
    expect((await shown(full))?.offer?.notes).toBe(full);
    const state = await shown(`${full}and more`);
    expect(state?.offer?.notes).toBe(full);
    expect(state?.withdrawn).toBe(full);
  });
});

describe('pretend updates', () => {
  it('step through states, note what was asked, and refuse when told to', async () => {
    const updates = pretendUpdates({ automaticLocked: true, automatic: true });
    const listener = vi.fn();
    updates.subscribe(listener);
    updates.set({ phase: 'available', offer: OFFER, notice: true });
    await updates.notNow();
    await updates.setAutomatic(false);
    expect(updates.state()).toMatchObject({ notice: false, automatic: true });
    updates.refuseNext('busy');
    await expect(updates.installNow()).rejects.toMatchObject({ code: 'busy' });
    await updates.installNow();
    expect(updates.asked).toEqual(['notNow', 'setAutomatic false', 'installNow', 'installNow']);
    expect(listener).toHaveBeenCalled();
    expect(isUpdateState(updates.state())).toBe(true);
  });
});
