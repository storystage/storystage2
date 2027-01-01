import type { CastVoice } from '@storystage/speech';

/** FNV-1a, 32 bits, as 8 hex digits: enough to tell a few hundred pieces apart. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** A recording's name, for Learn's pieces and the starters' lines: its words and everything about the voice that changes its sound. */
export function recordingKey(piece: string, voice: CastVoice): string {
  return fnv(
    JSON.stringify([piece, voice.accent, voice.base, voice.pitch, voice.formant, voice.speed]),
  );
}
