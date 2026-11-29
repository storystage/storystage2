import { describe, expect, it } from 'vitest';
import { fakeMp3 } from './mp3-fake.ts';
import { mp3Facts } from './mp3.ts';

describe('mp3Facts (spec 17 section 2b, rule 4)', () => {
  it('gives the frames times 1,152 samples, less the delay and padding, in seconds', () => {
    // 40 frames: 46,080 samples, less 576 and 1,404, is 44,100: one second.
    expect(mp3Facts(fakeMp3({ frames: 40 }))).toEqual({
      length: 1,
      sampleRate: 44100,
      channels: 1,
      frames: 40,
      delay: 576,
      padding: 1404,
    });
    expect(mp3Facts(fakeMp3({ frames: 40, stereo: true })).channels).toBe(2);
    expect(mp3Facts(fakeMp3({ frames: 40, id3: true })).length).toBe(1);
    // Three decimal places.
    expect(mp3Facts(fakeMp3({ frames: 3, delay: 576, padding: 0 })).length).toBe(0.065);
  });

  it('refuses a file it can’t measure exactly, saying why', () => {
    expect(() => mp3Facts(new Uint8Array([1, 2, 3, 4]))).toThrow(/No MP3 frame/);
    const noTag = fakeMp3({ frames: 2 });
    noTag[21] = 0; // "Info" spoilt
    expect(() => mp3Facts(noTag)).toThrow(/No Xing\/Info frame/);
    expect(() => mp3Facts(fakeMp3({ frames: 2, encoder: 'XXXX' }))).toThrow(/No LAME header/);
    expect(() => mp3Facts(fakeMp3({ frames: 5, claimed: 9 }))).toThrow(/says 9 frames, but 5/);
    expect(() => mp3Facts(fakeMp3({ frames: 1, delay: 576, padding: 576 }))).toThrow(/No audio/);
    const mpeg2 = fakeMp3({ frames: 2 });
    mpeg2[1] = 0xf3; // MPEG-2
    expect(() => mp3Facts(mpeg2)).toThrow(/MPEG-2 file/);
  });
});
