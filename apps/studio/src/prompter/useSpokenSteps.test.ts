import type { PanelEntry } from '@storystage/prompter';
import { NarrationQueue, type Speaker } from '@storystage/speech';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSpokenSteps, type StepsNarrator, type StepsVoice } from './spokenSteps.ts';

// Spoken steps' voice takes a moment to load after it's turned on. A step that lands meanwhile was
// never read, which showed as a browser test that failed one time in five (found 25 Dec 2026).

const reply = (text: string): PanelEntry => ({ kind: 'reply', text, done: true }) as PanelEntry;
const asked = (text: string): PanelEntry => ({ kind: 'asked', text }) as unknown as PanelEntry;

function slowVoice() {
  const said: string[] = [];
  let give: (n: StepsNarrator) => void = () => {};
  const speaker: Speaker = {
    speak: (text) => void said.push(text),
    cancel: () => {},
  };
  const voice: StepsVoice = {
    watch: (on) => {
      give = on;
      return () => {};
    },
  };
  return { said, voice, arrives: () => act(() => give({ speaker, Queue: NarrationQueue })) };
}

beforeEach(() => window.localStorage.clear());

describe('while the voice loads', () => {
  it('keeps a step that lands, and reads it once the voice is there, but nothing older', () => {
    const { said, voice, arrives } = slowVoice();
    const old = [reply('Before it was turned on.')];
    const hook = renderHook(({ entries }) => useSpokenSteps(entries, null, voice), {
      initialProps: { entries: old },
    });
    act(() => hook.result.current.setOn(true));
    expect(hook.result.current.voice).toBe('loading');
    hook.rerender({ entries: [...old, reply('While it loads.')] });
    expect(said).toEqual([]);
    arrives();
    expect(said).toEqual(['While it loads.']);
  });

  it('reads why there is no plan, before the answer that follows', () => {
    const { said, voice, arrives } = slowVoice();
    const start: PanelEntry[] = [asked('Add a dog.')];
    const hook = renderHook(({ entries }) => useSpokenSteps(entries, null, voice), {
      initialProps: { entries: start },
    });
    act(() => hook.result.current.setOn(true));
    const line: PanelEntry = { kind: 'notHere', mode: 'explain', canBuild: false };
    hook.rerender({ entries: [...start, line] });
    arrives();
    expect(said).toEqual(['In Explain, the Prompter can’t make a plan or change your film.']);
  });

  it('drops one from a request, or a conversation, that has since ended', () => {
    const { said, voice, arrives } = slowVoice();
    const hook = renderHook(({ entries }) => useSpokenSteps(entries, null, voice), {
      initialProps: { entries: [reply('One.'), reply('Two.')] },
    });
    act(() => hook.result.current.setOn(true));
    hook.rerender({ entries: [] });
    hook.rerender({ entries: [asked('A?'), reply('To A.'), asked('B?'), reply('To B.')] });
    arrives();
    expect(said).toEqual(['To B.']);
    expect(hook.result.current.speaking).toBe(3);
  });
});
