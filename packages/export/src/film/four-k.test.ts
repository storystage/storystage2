import { describe, expect, it, vi } from 'vitest';
import type { EncoderBackend } from '../encoder/backend.ts';
import { canMake4K } from './four-k.ts';

const backend = (canEncodeVideo: EncoderBackend['canEncodeVideo']): EncoderBackend => ({
  canEncodeVideo,
  canEncodeAudio: async () => true,
  open: async () => {
    throw new Error('Nothing is encoded to find out.');
  },
});

describe('canMake4K', () => {
  it('asks for H.264 at 3840 × 2160, and a canvas drawn at twice that', async () => {
    const encodes = vi.fn(async () => true);
    const draws = vi.fn(() => true);
    expect(await canMake4K({ memory: 8, backend: backend(encodes), draws })).toBe(true);
    expect(encodes).toHaveBeenCalledWith('avc', 3840, 2160);
    expect(draws).toHaveBeenCalledWith(7680, 4320);
  });

  it('says no where memory is short or unknown, and draws nothing to find out', async () => {
    const draws = vi.fn(() => true);
    for (const memory of [4, undefined])
      expect(await canMake4K({ memory, backend: backend(async () => true), draws })).toBe(false);
    expect(draws).not.toHaveBeenCalled();
  });

  it('says no where the encoder or the graphics card can’t, or asking fails', async () => {
    const yes = backend(async () => true);
    const draws = () => true;
    expect(await canMake4K({ memory: 8, backend: backend(async () => false), draws })).toBe(false);
    expect(await canMake4K({ memory: 8, backend: yes, draws: () => false })).toBe(false);
    const breaks = () => {
      throw new Error('no canvas');
    };
    expect(await canMake4K({ memory: 8, backend: yes, draws: breaks })).toBe(false);
    expect(await canMake4K({ memory: 8, backend: backend(breaks), draws })).toBe(false);
  });
});
