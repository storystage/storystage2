import { voiceFor } from '@storystage/speech';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lineUrl } from './recordedLines.ts';
import { recordingKey } from './recordingKey.ts';

const granny = voiceFor('woman', 'british', 0);
const line = { text: 'Who is it?', voice: granny };
const files = { [`./recorded/${recordingKey(line.text, granny)}.mp3`]: '/assets/who.mp3' };

afterEach(() => vi.restoreAllMocks());

describe('a starter’s recorded line', () => {
  it('is found by its words and its voice, whatever its length', () => {
    expect(lineUrl(line, files)).toBe('/assets/who.mp3');
    expect(lineUrl({ ...line, text: 'Who’s there?' }, files)).toBeNull();
    for (const voice of [
      voiceFor('man', 'british', 0),
      voiceFor('woman', 'american', 0),
      { ...granny, pitch: 1.1 },
      { ...granny, speed: 0.9 },
    ])
      expect(lineUrl({ ...line, voice }, files)).toBeNull();
  });
});
