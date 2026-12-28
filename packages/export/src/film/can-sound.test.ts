import { describe, expect, it, vi } from 'vitest';
import type { EncoderBackend } from '../encoder/backend.ts';
import { canMakeSound } from './can-sound.ts';

const backend = (canEncodeAudio: EncoderBackend['canEncodeAudio']): EncoderBackend => ({
  canEncodeVideo: async () => true,
  canEncodeAudio,
  open: async () => {
    throw new Error('Nothing is encoded to find out.');
  },
});

describe('canMakeSound', () => {
  it('asks what the export asks: AAC, one channel at 48 kHz', async () => {
    const encodes = vi.fn(async () => true);
    expect(await canMakeSound({ backend: backend(encodes) })).toBe(true);
    expect(encodes).toHaveBeenCalledWith('aac', 1, 48_000);
    expect(await canMakeSound({ backend: backend(async () => false) })).toBe(false);
  });

  it('isn’t known where asking fails, so nothing is said that may be wrong', async () => {
    const breaks = async () => {
      throw new Error('no encoder');
    };
    expect(await canMakeSound({ backend: backend(breaks) })).toBeNull();
  });
});
