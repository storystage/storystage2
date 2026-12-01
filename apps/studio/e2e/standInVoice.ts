import type { Page } from '@playwright/test';

// A stand-in for the browser's speech synthesis, for Spoken steps' tests (spec 06 section 3).

/**
 * The browser's speech synthesis stood in for by an on-device English voice (`voices`: none, for a
 * device without one, or several by name, the first the system's default) that keeps what it's
 * asked to say and in which voice, and finishes only when told, so a test can see a step being
 * read. CI's runners have no voices of their own.
 */
export async function standInVoice(page: Page, voices: number | readonly string[] = 1) {
  const names = typeof voices === 'number' ? (voices > 0 ? ['Test voice'] : []) : [...voices];
  await page.addInitScript((names: string[]) => {
    const w = window as unknown as Record<string, unknown>;
    const said: string[] = [];
    const saidBy: string[] = [];
    w.__saidBy = saidBy;
    let live: { onend: (() => void) | null } | null = null;
    w.__said = said;
    w.__cancelled = 0;
    w.__finish = () => {
      const u = live;
      live = null;
      u?.onend?.();
    };
    const synth = {
      getVoices: () =>
        names.map((name, i) => ({
          name,
          lang: 'en-GB',
          localService: true,
          default: i === 0,
          voiceURI: i === 0 ? 'test' : name,
        })),
      speak: (u: { text: string; voice: { name: string } | null; onend: (() => void) | null }) => {
        said.push(u.text);
        saidBy.push(u.voice?.name ?? '');
        live = u;
      },
      cancel: () => {
        live = null;
        w.__cancelled = (w.__cancelled as number) + 1;
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    w.SpeechSynthesisUtterance = class {
      text: string;
      voice: unknown = null;
      lang = '';
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    };
  }, names);
}

export const said = (page: Page) =>
  page.evaluate(() => (window as unknown as { __said: string[] }).__said);

/** The voice each of `said` was said in. */
export const saidBy = (page: Page) =>
  page.evaluate(() => (window as unknown as { __saidBy: string[] }).__saidBy);

/** How many times the voice was told to stop (`speechSynthesis.cancel`). */
export const cancelled = (page: Page) =>
  page.evaluate(() => (window as unknown as { __cancelled: number }).__cancelled);
