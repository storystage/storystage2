import { describe, expect, it } from 'vitest';
import { OPEN_LINK_COMMAND, tauriOpenLink } from './links.ts';

describe('tauriOpenLink', () => {
  it('asks the native layer to open the link, and nothing else', async () => {
    const asked: [string, unknown][] = [];
    const open = tauriOpenLink(async (command, args) => {
      asked.push([command, args]);
      return null;
    });
    expect(await open('https://creativecommons.org/licenses/by/4.0/')).toBe(true);
    expect(asked).toEqual([
      [OPEN_LINK_COMMAND, { url: 'https://creativecommons.org/licenses/by/4.0/' }],
    ]);
  });

  it('says false when the native layer refuses, without throwing', async () => {
    const open = tauriOpenLink(() => Promise.reject('not_allowed'));
    expect(await open('https://example.com/')).toBe(false);
  });
});
