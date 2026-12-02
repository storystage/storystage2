import {
  browserHost,
  SpeechModelError,
  type HostInterface,
  type SpeechModelInfo,
  type SpeechModelName,
  type SpeechModels,
} from '@storystage/host';
import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { speechModelSetting } from './speechModelSetting.ts';
import { DICTATION_OPTIONS, TalkToTypeCard, talkToTypeSetting } from './talkToType.tsx';

// Settings › Talk to type's more accurate model (spec 06 sections 1.3, 1.4 and 1.10; the owner's
// choice of 2 Dec 2026 for 14.1): offered, downloaded only when asked, kept, and removed.

const MB = 1_000_000;

function fakeModels(downloaded = false) {
  let ready = downloaded;
  let finish: (() => void) | null = null;
  let fail: ((e: Error) => void) | null = null;
  let progress: ((received: number, total: number) => void) | undefined;
  const models: SpeechModels = {
    list: vi.fn(async (): Promise<readonly SpeechModelInfo[]> => [
      { name: 'tiny.en-q5_1', bytes: 32 * MB, bundled: true, ready: true },
      { name: 'tiny.en', bytes: 78 * MB, bundled: false, ready },
    ]),
    load: vi.fn(async () => new ArrayBuffer(0)),
    download: vi.fn(
      (_name: SpeechModelName, onProgress?: (r: number, t: number) => void, signal?: AbortSignal) =>
        new Promise<void>((resolve, reject) => {
          progress = onProgress;
          finish = () => {
            ready = true;
            resolve();
          };
          fail = reject;
          signal?.addEventListener('abort', () => reject(new SpeechModelError('cancelled')));
        }),
    ),
    remove: vi.fn(async () => {
      ready = false;
    }),
  };
  return {
    models,
    progress: (r: number) => progress?.(r, 78 * MB),
    finish: () => finish?.(),
    fail: (code: SpeechModelError['code']) => fail?.(new SpeechModelError(code)),
  };
}

function open(models: SpeechModels) {
  const host: HostInterface = { ...browserHost, speech: models };
  render(
    <ThemeRoot>
      <TalkToTypeCard host={host} />
    </ThemeRoot>,
  );
  return screen.getByRole('region', { name: 'Talk to type' });
}

const accurate = (card: HTMLElement) =>
  within(card).getByRole('radio', { name: /More accurate, uses more memory/ });

describe('Talk to type’s more accurate model', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('crossOriginIsolated', true);
    talkToTypeSetting.set(true);
  });
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('uses the built-in model until the learner chooses, and downloads only on Download', async () => {
    const user = userEvent.setup();
    const { models, progress, finish } = fakeModels();
    const card = open(models);
    expect(within(card).getByRole('radio', { name: /Built in/ })).toHaveProperty('checked', true);
    expect(speechModelSetting.get()).toBe('tiny.en-q5_1');
    await user.click(accurate(card));
    // It says the size, that it's once, and where from; nothing downloads yet.
    expect(await within(card).findByText(/78 MB/)).toBeTruthy();
    expect(within(card).getByText(/once/)).toBeTruthy();
    expect(within(card).getByText(/GitHub/)).toBeTruthy();
    expect(models.download).not.toHaveBeenCalled();
    await user.click(within(card).getByRole('button', { name: 'Download' }));
    expect(models.download).toHaveBeenCalledWith(
      'tiny.en',
      expect.any(Function),
      expect.anything(),
    );
    act(() => progress(39 * MB));
    const bar = within(card).getByRole('progressbar');
    expect(bar.getAttribute('value')).toBe('50');
    await act(async () => finish());
    expect(await within(card).findByText(/is on this device/)).toBeTruthy();
    expect(speechModelSetting.get()).toBe('tiny.en');
  });

  it('stops a download at Cancel, keeping nothing', async () => {
    const user = userEvent.setup();
    const { models } = fakeModels();
    const card = open(models);
    await user.click(accurate(card));
    await user.click(await within(card).findByRole('button', { name: 'Download' }));
    await user.click(within(card).getByRole('button', { name: 'Cancel the download' }));
    expect(await within(card).findByRole('button', { name: 'Download' })).toBeTruthy();
    expect(within(card).queryByRole('progressbar')).toBeNull();
    expect(within(card).queryByRole('alert')).toBeNull();
  });

  it('says what went wrong with a download, and can try again (spec 06 section 1.10)', async () => {
    const user = userEvent.setup();
    const { models, fail } = fakeModels();
    const card = open(models);
    await user.click(accurate(card));
    await user.click(await within(card).findByRole('button', { name: 'Download' }));
    await act(async () => fail('check_failed'));
    expect(
      await within(card).findByText('The download didn’t arrive whole. Try again.'),
    ).toBeTruthy();
    await user.click(within(card).getByRole('button', { name: 'Try again' }));
    await act(async () => fail('no_space'));
    expect(await within(card).findByText('There isn’t room on this device for it.')).toBeTruthy();
  });

  it('shows the downloaded model’s size, and Remove goes back to the built-in one', async () => {
    const user = userEvent.setup();
    speechModelSetting.set('tiny.en');
    const { models } = fakeModels(true);
    const card = open(models);
    expect(accurate(card)).toHaveProperty('checked', true);
    expect(await within(card).findByText(/is on this device/)).toBeTruthy();
    expect(within(card).getByText(/78 MB/)).toBeTruthy();
    await user.click(within(card).getByRole('button', { name: 'Remove the more accurate one' }));
    await waitFor(() => expect(models.remove).toHaveBeenCalledWith('tiny.en'));
    expect(speechModelSetting.get()).toBe('tiny.en-q5_1');
    expect(within(card).getByRole('radio', { name: /Built in/ })).toHaveProperty('checked', true);
  });

  it('says so when Remove fails, and keeps the choice (S7’s review)', async () => {
    const user = userEvent.setup();
    speechModelSetting.set('tiny.en');
    const { models } = fakeModels(true);
    vi.mocked(models.remove).mockRejectedValueOnce(new SpeechModelError('internal'));
    const card = open(models);
    await user.click(
      await within(card).findByRole('button', { name: 'Remove the more accurate one' }),
    );
    expect(await within(card).findByRole('alert')).toHaveProperty(
      'textContent',
      'That didn’t work. Try again.',
    );
    expect(speechModelSetting.get()).toBe('tiny.en');
  });

  it('gives dictation the learner’s choice each time it loads a model', () => {
    expect(DICTATION_OPTIONS.model()).toBe('tiny.en-q5_1');
    speechModelSetting.set('tiny.en');
    expect(DICTATION_OPTIONS.model()).toBe('tiny.en');
  });

  it('offers no choice while Talk to type is off', () => {
    talkToTypeSetting.set(false);
    const card = open(fakeModels().models);
    expect(within(card).queryByRole('radio', { name: /More accurate/ })).toBeNull();
  });
});
