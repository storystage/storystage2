import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeviceVoiceCard } from './DeviceVoiceCard.tsx';
import { deviceVoiceSetting } from './deviceVoiceSetting.ts';

// Settings › Voices › This device's voice (spec 06 section 2.1): the on-device English voices
// listed, en-GB first, for Spoken steps and Read it to me; the choice kept on the device.

const voice = (name: string, lang = 'en-GB', localService = true) => ({
  name,
  lang,
  localService,
  default: false,
  voiceURI: `uri:${name}`,
});

function fakeSynth(voices: ReturnType<typeof voice>[]) {
  const listeners = new Set<() => void>();
  const synth = {
    voices,
    getVoices: () => synth.voices,
    speak: vi.fn((u: { onend: (() => void) | null }) => queueMicrotask(() => u.onend?.())),
    cancel: vi.fn(),
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    changed: () => listeners.forEach((l) => l()),
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      voice: unknown = null;
      lang = '';
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  return synth;
}

const open = () =>
  render(
    <ThemeRoot>
      <DeviceVoiceCard />
    </ThemeRoot>,
  );

const card = () => screen.getByRole('region', { name: 'This device’s voice' });
const picker = () => within(card()).findByRole('button', { name: /Voice on this device/ });

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('This device’s voice', () => {
  it('offers only on-device English voices, en-GB first, and keeps the choice', async () => {
    fakeSynth([
      voice('Zira', 'en-US'),
      voice('Hazel'),
      voice('Amélie', 'fr-FR'),
      voice('Cloud', 'en-GB', false),
    ]);
    open();
    const user = userEvent.setup();
    // The first offered is the one used until another is chosen.
    expect((await picker()).textContent).toContain('Hazel');
    await user.click(await picker());
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Hazel', 'Zira']);
    await user.click(screen.getByRole('option', { name: 'Zira' }));
    expect(deviceVoiceSetting.get()).toBe('uri:Zira');
    expect((await picker()).textContent).toContain('Zira');
    expect(within(card()).getByText(/Spoken steps/)).toBeTruthy();
  });

  it('plays a sample in the voice chosen', async () => {
    const synth = fakeSynth([voice('Hazel'), voice('Zira', 'en-US')]);
    deviceVoiceSetting.set('uri:Zira');
    open();
    const user = userEvent.setup();
    await user.click(
      await within(card()).findByRole('button', { name: 'Hear it: this device’s voice' }),
    );
    await waitFor(() => expect(synth.speak).toHaveBeenCalled());
    const said = synth.speak.mock.calls[0]![0] as unknown as {
      text: string;
      voice: { name: string };
    };
    expect(said.voice.name).toBe('Zira');
    expect(said.text).toMatch(/Spoken steps/);
  });

  it('lists voices that come late', async () => {
    const synth = fakeSynth([]);
    open();
    synth.voices = [voice('Hazel')];
    act(() => synth.changed());
    expect((await picker()).textContent).toContain('Hazel');
  });

  it('says so when the device has no voice StoryStage can use', async () => {
    fakeSynth([voice('Cloud', 'en-GB', false)]);
    open();
    expect(
      await within(card()).findByText(
        'This device has no voice StoryStage can use. Captions still show.',
        {},
        { timeout: 3000 },
      ),
    ).toBeTruthy();
    expect(within(card()).queryByRole('button', { name: /Voice on this device/ })).toBeNull();
  });

  it('says so with no speech at all on the device', async () => {
    open();
    expect(await within(card()).findByText(/no voice StoryStage can use/)).toBeTruthy();
  });
});
