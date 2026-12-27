/**
 * What is inside an MP4: enough to say whether its sound will play. StoryStage saves H.264
 * pictures and one AAC-LC sound track at 48 kHz (spec 08 section 4, decision 0094), which every
 * phone, computer, browser, PowerPoint and video site plays. Opus or MP3 inside an MP4 is silent
 * in many of them.
 */
export interface Track {
  readonly kind: 'picture' | 'sound' | 'other';
  /** The four letters MP4 names it by: `avc1`, `mp4a`, `Opus`. */
  readonly format: string;
  readonly seconds: number;
  readonly width?: number;
  readonly height?: number;
  readonly channels?: number;
  readonly rate?: number;
  /** `mp4a` holds several kinds of sound: 2 is AAC-LC. */
  readonly aac?: number;
}
export interface Mp4 {
  readonly tracks: readonly Track[];
  /** The film's index comes before its pictures, so it starts to play before it's all there. */
  readonly fastStart: boolean;
}

/** The AAC kind in an `esds` box: `AudioSpecificConfig`'s first five bits. */
function aacKind(b: Buffer): number | undefined {
  // Version and flags, then nested descriptors: 3 (a stream), 4 (its decoder), 5 (the config).
  let at = 4;
  const size = () => {
    let n = 0;
    for (let i = 0; i < 4 && at < b.length; i++) {
      const c = b[at++]!;
      n = n * 128 + (c & 127);
      if (!(c & 128)) break;
    }
    return n;
  };
  while (at < b.length) {
    const tag = b[at++];
    const end = size() + at;
    if (tag === 3) {
      const flags = b[at + 2] ?? 0;
      at += 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 2 : 0);
      if (flags & 0x40) at += 1 + (b[at] ?? 0);
    } else if (tag === 4) {
      // 0x40 is MPEG-4 sound. Anything else, such as MP3 (0x6B), isn't AAC.
      if (b[at] !== 0x40) return undefined;
      at += 13;
    } else if (tag === 5) return b[at] === undefined ? undefined : b[at]! >> 3;
    else at = end;
  }
  return undefined;
}

/** `null` if it isn't an MP4 with a film in it. */
export function readMp4(file: Buffer): Mp4 | null {
  const tracks: Track[] = [];
  let index = -1;
  let media = -1;
  const boxes = (
    from: number,
    to: number,
    visit: (type: string, at: number, end: number) => void,
  ) => {
    for (let p = from; p + 8 <= to;) {
      let size = file.readUInt32BE(p);
      const type = file.toString('latin1', p + 4, p + 8);
      let at = p + 8;
      if (size === 1) {
        if (p + 16 > to) return;
        size = Number(file.readBigUInt64BE(p + 8));
        at = p + 16;
      } else if (size === 0) size = to - p;
      if (size < at - p || p + size > to) return;
      visit(type, at, p + size);
      p += size;
    }
  };
  const track = (from: number, to: number) => {
    let kind: Track['kind'] = 'other';
    let seconds = 0;
    let found: Omit<Track, 'kind' | 'seconds'> | null = null;
    const into = (type: string, at: number, end: number) => {
      if (type === 'mdia' || type === 'minf' || type === 'stbl') return boxes(at, end, into);
      if (type === 'mdhd' && end - at >= 24) {
        const long = file[at] === 1;
        const scale = file.readUInt32BE(at + (long ? 20 : 12));
        const length = long ? Number(file.readBigUInt64BE(at + 24)) : file.readUInt32BE(at + 16);
        seconds = scale ? length / scale : 0;
      } else if (type === 'hdlr' && end - at >= 12) {
        const what = file.toString('latin1', at + 8, at + 12);
        kind = what === 'vide' ? 'picture' : what === 'soun' ? 'sound' : 'other';
      } else if (type === 'stsd')
        boxes(at + 8, end, (format, s, e) => {
          if (found) return;
          if (kind === 'picture' && e - s >= 28)
            found = { format, width: file.readUInt16BE(s + 24), height: file.readUInt16BE(s + 26) };
          else if (kind === 'sound' && e - s >= 28) {
            let aac: number | undefined;
            boxes(s + 28, e, (t, a, z) => {
              if (t === 'esds') aac = aacKind(file.subarray(a, z));
            });
            found = {
              format,
              channels: file.readUInt16BE(s + 16),
              rate: file.readUInt32BE(s + 24) >>> 16,
              ...(aac === undefined ? {} : { aac }),
            };
          } else found = { format };
        });
    };
    boxes(from, to, into);
    if (found) tracks.push({ kind, seconds, ...(found as Omit<Track, 'kind' | 'seconds'>) });
  };
  boxes(0, file.length, (type, at, end) => {
    if (type === 'mdat' && media < 0) media = at;
    if (type !== 'moov') return;
    index = at;
    boxes(at, end, (t, a, e) => t === 'trak' && track(a, e));
  });
  return index < 0 || !tracks.length ? null : { tracks, fastStart: media < 0 || index < media };
}

/** What would stop somebody hearing or seeing the film, in plain words. Empty when it's right. */
export function mp4Problems(film: Mp4 | null, silent = false): string[] {
  if (!film) return ['This isn’t an MP4 film, or it was cut short.'];
  const wrong: string[] = [];
  const picture = film.tracks.find((t) => t.kind === 'picture');
  const sounds = film.tracks.filter((t) => t.kind === 'sound');
  if (!picture) wrong.push('It has no picture.');
  else if (!/^avc[13]$/.test(picture.format))
    wrong.push(
      `Its picture is ${picture.format}, not H.264 (avc1), so some devices can’t show it.`,
    );
  if (!sounds.length) {
    if (!silent) wrong.push('It has no soundtrack.');
    return wrong;
  }
  if (sounds.length > 1)
    wrong.push(
      `It has ${sounds.length} sound tracks. Players use only the first: mix them into one.`,
    );
  const s = sounds[0]!;
  if (s.format !== 'mp4a' || s.aac !== 2)
    wrong.push(
      `Its sound is ${s.format === 'mp4a' ? 'another kind of mp4a' : s.format}, not AAC-LC (mp4a.40.2), so PowerPoint, iPads and some players may play it silent.`,
    );
  if (s.rate !== 48_000 && s.rate !== 44_100)
    wrong.push(`Its sound is at ${s.rate} Hz. It should be 48,000 (44,100 is fine too).`);
  if (picture && Math.abs(picture.seconds - s.seconds) > 0.5)
    wrong.push(
      `Its picture lasts ${picture.seconds.toFixed(1)} seconds and its sound ${s.seconds.toFixed(1)}.`,
    );
  return wrong;
}

export const aboutMp4 = (film: Mp4): string =>
  film.tracks
    .map((t) =>
      t.kind === 'picture'
        ? `picture ${t.format === 'avc1' ? 'H.264' : t.format}, ${t.width} by ${t.height}, ${t.seconds.toFixed(1)} s`
        : t.kind === 'sound'
          ? `sound ${t.aac === 2 ? 'AAC-LC' : t.format}, ${t.rate} Hz, ${t.channels === 1 ? 'one channel' : `${t.channels} channels`}, ${t.seconds.toFixed(1)} s`
          : t.format,
    )
    .join('; ');
