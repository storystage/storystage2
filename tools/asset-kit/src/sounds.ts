/** Sounds: StoryStage's own rules for an import, and ffmpeg, where there is one, to convert them. */
import { execFileSync } from 'node:child_process';
import { SOUND_LIMITS, SOUND_REFUSALS, soundTypeOf, type SoundType } from '@storystage/production';

export interface TriedSound {
  ok: boolean;
  problems: string[];
  type: SoundType | null;
  /** In seconds, where it could be read. */
  length: number | null;
  advice: string[];
}

const text = (b: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...b.subarray(at, at + n));

function wavLength(b: Uint8Array): { length: number; peak: number | null } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let rate = 0;
  let bits = 0;
  let format = 0;
  for (let i = 12; i + 8 <= b.length;) {
    const name = text(b, i, 4);
    const n = v.getUint32(i + 4, true);
    if (name === 'fmt ' && i + 24 <= b.length) {
      format = v.getUint16(i + 8, true);
      rate = v.getUint32(i + 16, true);
      bits = v.getUint16(i + 22, true);
    }
    if (name === 'data' && rate) {
      const end = Math.min(b.length, i + 8 + n);
      let peak: number | null = null;
      if (format === 1 && bits === 16) {
        peak = 0;
        for (let k = i + 8; k + 1 < end; k += 2)
          peak = Math.max(peak, Math.abs(v.getInt16(k, true)) / 32768);
      }
      return { length: (end - i - 8) / rate, peak };
    }
    i += 8 + n + (n % 2);
  }
  return null;
}

function mp3Length(b: Uint8Array): number | null {
  let i = 0;
  if (text(b, 0, 3) === 'ID3')
    i = 10 + ((b[6]! & 127) << 21) + ((b[7]! & 127) << 14) + ((b[8]! & 127) << 7) + (b[9]! & 127);
  const RATES = [[11025, 12000, 8000], [], [22050, 24000, 16000], [44100, 48000, 32000]];
  const KB1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const KB2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  let seconds = 0;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0) {
      i++;
      continue;
    }
    const version = (b[i + 1]! >> 3) & 3;
    const rate = RATES[version]?.[(b[i + 2]! >> 2) & 3];
    const kb = (version === 3 ? KB1 : KB2)[b[i + 2]! >> 4];
    if (((b[i + 1]! >> 1) & 3) !== 1 || !rate || !kb) {
      i++;
      continue;
    }
    const samples = version === 3 ? 1152 : 576;
    seconds += samples / rate;
    i += Math.floor((samples / 8) * ((kb * 1000) / rate)) + ((b[i + 2]! >> 1) & 1);
  }
  return seconds > 0 ? seconds : null;
}

function m4aLength(b: Uint8Array): number | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const inside = (from: number, to: number): number | null => {
    for (let i = from; i + 8 <= to;) {
      let n = v.getUint32(i);
      const name = text(b, i + 4, 4);
      if (n === 0) n = to - i;
      if (n === 1) n = Number(v.getBigUint64(i + 8));
      if (n < 8) return null;
      if (name === 'moov') return inside(i + 8, Math.min(to, i + n));
      if (name === 'mvhd') {
        const long = b[i + 8] === 1;
        const scale = v.getUint32(i + (long ? 28 : 20));
        const length = long ? Number(v.getBigUint64(i + 32)) : v.getUint32(i + 24);
        return scale ? length / scale : null;
      }
      i += n;
    }
    return null;
  };
  try {
    return inside(0, b.length);
  } catch {
    return null;
  }
}

export function trySound(b: Uint8Array): TriedSound {
  const t: TriedSound = { ok: false, problems: [], type: null, length: null, advice: [] };
  if (b.length > SOUND_LIMITS.fileBytes) t.problems.push(SOUND_REFUSALS.tooBig);
  t.type = soundTypeOf(b);
  if (!t.type) {
    const what =
      text(b, 0, 4) === 'OggS'
        ? 'an OGG file'
        : text(b, 0, 4) === 'fLaC'
          ? 'a FLAC file'
          : text(b, 0, 4) === 'FORM'
            ? 'an AIFF file'
            : null;
    t.problems.push(
      what
        ? `It's ${what}. ${SOUND_REFUSALS.notSound} Convert it to MP3 first.`
        : SOUND_REFUSALS.notSound,
    );
    return t;
  }
  let peak: number | null = null;
  if (t.type === 'wav') {
    const w = wavLength(b);
    t.length = w?.length ?? null;
    peak = w?.peak ?? null;
  } else t.length = t.type === 'mp3' ? mp3Length(b) : m4aLength(b);
  if (t.length === null) t.advice.push("Its length couldn't be read, so play it before using it.");
  else if (t.length > SOUND_LIMITS.seconds) t.problems.push(SOUND_REFUSALS.tooLong);
  if (peak !== null && peak < 0.12) t.advice.push('It is very quiet.');
  if (peak !== null && peak >= 0.999)
    t.advice.push('It reaches the very top of its range, so its loudest parts may crackle.');
  t.ok = t.problems.length === 0;
  return t;
}

export function hasFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Cuts, evens and converts a sound to an MP3 with ffmpeg. */
export function convertSound(
  from: string,
  to: string,
  o: { start?: number; end?: number; even?: boolean; music?: boolean },
): void {
  const filters: string[] = [];
  if (o.start !== undefined || o.end !== undefined) {
    filters.push(
      `atrim=start=${o.start ?? 0}${o.end !== undefined ? `:end=${o.end}` : ''}`,
      'asetpts=PTS-STARTPTS',
    );
    if (o.end !== undefined) {
      const fade = Math.min(0.05, (o.end - (o.start ?? 0)) / 4);
      filters.push(`afade=t=out:st=${o.end - (o.start ?? 0) - fade}:d=${fade}`);
    }
  }
  // The same loudness Backstage's own effects are brought to.
  if (o.even) filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  const args = [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-protocol_whitelist',
    'file',
    '-i',
    from,
    '-vn',
    '-map',
    '0:a:0',
    '-map_metadata',
    '-1',
  ];
  if (filters.length) args.push('-af', filters.join(','));
  args.push('-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', o.music ? '160k' : '128k', to);
  execFileSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'], timeout: 110_000 });
}
