import { voiceFor } from '@storystage/speech';
import { describe, expect, it } from 'vitest';
import { VOICE_LIMITS } from '@storystage/speech';
import { hasRecordings, learnVoice, recordingKey, recordingUrl } from './recordings.ts';

// Learn's words recorded ahead (the owner's choice of 30 Nov): found by their words and voice.

const WOMAN = voiceFor('woman', 'british', 0);

describe('Learn’s recordings', () => {
  it('reads at 0.85 of the voice’s speed, for 6 to 8 year olds (the owner, 30 Nov)', () => {
    const voice = learnVoice(WOMAN);
    expect(voice).toEqual({ ...WOMAN, speed: 0.85 });
    expect(voice.speed).toBeGreaterThanOrEqual(VOICE_LIMITS.speed[0]);
  });

  it('names a piece by its words and its voice', () => {
    const key = recordingKey('Open the Storyboard.', WOMAN);
    expect(key).toMatch(/^[0-9a-f]{8}$/);
    expect(recordingKey('Open the Storyboard.', WOMAN)).toBe(key);
    expect(recordingKey('Open the Storyboard!', WOMAN)).not.toBe(key);
    expect(recordingKey('Open the Storyboard.', voiceFor('woman', 'american', 0))).not.toBe(key);
    expect(recordingKey('Open the Storyboard.', { ...WOMAN, pitch: 1.1 })).not.toBe(key);
  });

  it('finds a recording in its accent, and none for words not recorded', () => {
    const key = recordingKey('Open the Storyboard.', WOMAN);
    const files = { [`./voice/british/${key}.mp3`]: '/assets/a.mp3' };
    expect(recordingUrl('Open the Storyboard.', WOMAN, files)).toBe('/assets/a.mp3');
    expect(recordingUrl('Changed words.', WOMAN, files)).toBeNull();
    expect(hasRecordings('british', files)).toBe(true);
    expect(hasRecordings('american', files)).toBe(false);
  });
});
