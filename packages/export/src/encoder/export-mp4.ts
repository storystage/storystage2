/**
 * Export for distribution, the encoder module (WP11.3, 11.5; S1). A film is rendered frame by
 * frame at a fixed rate, never in real time, and encoded to MP4: H.264 video, and AAC audio
 * where the device can make it. Progress is reported per frame and it can be cancelled.
 *
 * The audio fallback is a setting, `audioCodecs`, because the owner decides it after the
 * Chromebook check (decision record spike-1.8-mp4): today it is AAC only, and a device that can't
 * encode AAC gets the `no_audio_encoder` error rather than a file some players can't play.
 */
import type {
  AudioChunk,
  AudioCodecChoice,
  EncoderBackend,
  EncoderSession,
  FilmTarget,
  Frame,
} from './backend.ts';
import { mediabunnyBackend } from './mediabunny-backend.ts';

/** A soundtrack made as it's encoded, so a long film's is never all in memory (11.11). */
export interface AudioPieces {
  /** How many channels. */
  readonly channels: number;
  readonly sampleRate: number;
  /** How long it is, in samples of one channel. */
  readonly length: number;
  /** `count` samples from `from`, one array per channel. Called once per piece, in order. */
  piece(from: number, count: number): readonly Float32Array[];
}

export interface ExportOptions {
  /** Default 1280 × 720 (WP11.3). */
  readonly width?: number;
  readonly height?: number;
  /** Default 30. */
  readonly fps?: number;
  /** How long the film is, in seconds. */
  readonly seconds: number;
  /** Draws frame `index`, at `time` seconds, and returns it. Called once per frame, in order. */
  readonly renderFrame: (index: number, time: number) => Frame | Promise<Frame>;
  /** The soundtrack: whole, one Float32Array per channel, or made in pieces. */
  readonly audio?:
    { readonly channels: readonly Float32Array[]; readonly sampleRate: number } | AudioPieces;
  /** Audio codecs to try, in order. Default AAC only; see the header. */
  readonly audioCodecs?: readonly AudioCodecChoice[];
  /**
   * Writes the film here as it's made, so it's never all in memory (11.11). It's discarded if
   * the export stops for any reason; once this returns, the caller finishes it.
   */
  readonly file?: FilmTarget;
  readonly onProgress?: (progress: {
    readonly frame: number;
    readonly frames: number;
    readonly fraction: number;
  }) => void;
  readonly signal?: AbortSignal;
  /** Keeps to the bitrate for the picture's size (`SessionConfig.steadyBitrate`). */
  readonly steadyBitrate?: boolean;
  /** Stops with `too_big` as soon as the file has grown past this, not once it's all made. */
  readonly maxBytes?: number;
  /** For tests and other platforms (an FFmpeg sidecar, WP11.5). Default: WebCodecs and Mediabunny. */
  readonly backend?: EncoderBackend;
}

export interface ExportResult {
  /** The film; none if it was written to `file`. */
  readonly bytes: ArrayBuffer | null;
  /** How big it is, in bytes. */
  readonly size: number;
  readonly videoCodec: 'avc';
  readonly audioCodec: AudioCodecChoice | null;
  readonly frames: number;
  readonly seconds: number;
  /** How long the export took. */
  readonly ms: number;
}

export const EXPORT_ERROR_CODES = [
  'no_video_encoder',
  'no_audio_encoder',
  'bad_frame',
  'cancelled',
  'encode_failed',
  'too_big',
  'not_written',
] as const;
export type ExportErrorCode = (typeof EXPORT_ERROR_CODES)[number];

/** What the learner or teacher is told, in plain words. */
const MESSAGES: Record<ExportErrorCode, string> = {
  no_video_encoder:
    'This device can’t make video files. Try exporting the film on another computer or tablet.',
  no_audio_encoder:
    'This device can’t make the film’s sound. Try exporting on another computer or tablet.',
  bad_frame: 'Something went wrong drawing the film, so it was not saved. Try again.',
  cancelled: 'Export stopped. Nothing was saved.',
  encode_failed: 'Something went wrong making the video file, so it was not saved. Try again.',
  not_written:
    'The film couldn’t be saved there, so the export stopped. Choose another place, then export again.',
  too_big:
    'So much is moving in this film that its file grew too big to save, so the export stopped. Choose a smaller picture size, then export again.',
};

export class ExportError extends Error {
  readonly code: ExportErrorCode;
  /** For developers and logs, never shown to learners. */
  readonly detail: string | null;
  /**
   * `message`: words of its own, where the code's don't say what to do. `cause`: for
   * `not_written`, the error the file's own `write` gave, so the studio can say why.
   */
  constructor(
    code: ExportErrorCode,
    detail: string | null = null,
    message?: string,
    cause?: unknown,
  ) {
    super(message ?? MESSAGES[code], cause === undefined ? undefined : { cause });
    this.name = 'ExportError';
    this.code = code;
    this.detail = detail;
  }
}

/** What this device can export: checked before anything is drawn. */
export async function probeExport(
  options: Pick<ExportOptions, 'width' | 'height' | 'audioCodecs' | 'backend'> & {
    readonly audio?: { readonly channels: number; readonly sampleRate: number };
  },
): Promise<{ readonly video: boolean; readonly audioCodec: AudioCodecChoice | null }> {
  const backend = options.backend ?? mediabunnyBackend;
  const video = await backend.canEncodeVideo('avc', options.width ?? 1280, options.height ?? 720);
  let audioCodec: AudioCodecChoice | null = null;
  if (options.audio)
    for (const codec of options.audioCodecs ?? ['aac']) {
      if (await backend.canEncodeAudio(codec, options.audio.channels, options.audio.sampleRate)) {
        audioCodec = codec;
        break;
      }
    }
  return { video, audioCodec };
}

const AUDIO_CHUNK_SECONDS = 1;

const inPieces = (audio: NonNullable<ExportOptions['audio']>): AudioPieces => {
  if ('piece' in audio) return audio;
  const { channels, sampleRate } = audio;
  return {
    channels: channels.length,
    sampleRate,
    length: channels[0]?.length ?? 0,
    piece: (from, count) => channels.map((c) => c.subarray(from, from + count)),
  };
};
/** Room for the MP4's own tables, beside the picture and sound: about 1 MB for 10 minutes. */
const TABLES = 2 * 1024 * 1024;

export function exportMp4(
  options: ExportOptions & { readonly file?: undefined },
): Promise<ExportResult & { readonly bytes: ArrayBuffer }>;
export function exportMp4(options: ExportOptions): Promise<ExportResult>;
export async function exportMp4(options: ExportOptions): Promise<ExportResult> {
  const { file } = options;
  try {
    return await makeMp4(options);
  } catch (e) {
    await file?.discard().catch(() => undefined);
    throw e;
  }
}

async function makeMp4(options: ExportOptions): Promise<ExportResult> {
  const { file } = options;
  let size = 0;
  /** What a write failed with: the encoder only says that it stopped. */
  let unwritten: unknown = null;
  const started = performance.now();
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const fps = options.fps ?? 30;
  const frames = Math.round(options.seconds * fps);
  const backend = options.backend ?? mediabunnyBackend;
  const audio = options.audio ? inPieces(options.audio) : null;
  const cancelled = () => options.signal?.aborted === true;
  if (cancelled()) throw new ExportError('cancelled');

  const probe = await probeExport({
    width,
    height,
    backend,
    ...(options.audioCodecs ? { audioCodecs: options.audioCodecs } : {}),
    ...(audio ? { audio: { channels: audio.channels, sampleRate: audio.sampleRate } } : {}),
  });
  if (!probe.video)
    throw new ExportError('no_video_encoder', `H.264 at ${width}×${height} is not available`);
  if (audio && !probe.audioCodec)
    throw new ExportError(
      'no_audio_encoder',
      `none of ${(options.audioCodecs ?? ['aac']).join(', ')} is available`,
    );

  let session: EncoderSession;
  try {
    session = await backend.open({
      width,
      height,
      fps,
      keyFrameSeconds: 2,
      seconds: options.seconds,
      ...(file
        ? {
            write: async (at: number, bytes: Uint8Array) => {
              size = Math.max(size, at + bytes.byteLength);
              await file.write(at, bytes).catch((e: unknown) => {
                unwritten ??= e;
                throw e;
              });
            },
          }
        : {}),
      ...(options.steadyBitrate ? { steadyBitrate: true } : {}),
      audio:
        audio && probe.audioCodec
          ? {
              codec: probe.audioCodec,
              channels: audio.channels,
              sampleRate: audio.sampleRate,
            }
          : null,
    });
  } catch (e) {
    throw new ExportError('encode_failed', String(e));
  }

  let ended = false;
  const stop = async (error: ExportError): Promise<never> => {
    ended = true;
    await session.cancel().catch(() => undefined);
    throw error;
  };

  const most = options.maxBytes ?? Infinity;
  const tooBig = () => (session.bytes?.() ?? 0) + TABLES > most;

  try {
    // The sound goes in just ahead of the picture it's heard with, a second at a time.
    let sounded = 0;
    const soundUpTo = async (seconds: number) => {
      if (!audio) return;
      const step = AUDIO_CHUNK_SECONDS * audio.sampleRate;
      while (sounded < audio.length && sounded / audio.sampleRate <= seconds) {
        const count = Math.min(step, audio.length - sounded);
        const chunk: AudioChunk = {
          channels: audio.piece(sounded, count),
          sampleRate: audio.sampleRate,
          start: sounded / audio.sampleRate,
        };
        sounded += count;
        await session.addAudio(chunk);
      }
    };
    for (let i = 0; i < frames; i++) {
      if (cancelled()) return await stop(new ExportError('cancelled'));
      await soundUpTo(i / fps);
      const frame = await options.renderFrame(i, i / fps);
      if (
        frame.kind === 'rgba' &&
        (frame.width !== width ||
          frame.height !== height ||
          frame.data.length !== width * height * 4)
      )
        return await stop(
          new ExportError(
            'bad_frame',
            `frame ${i} is ${frame.width}×${frame.height}, not ${width}×${height}`,
          ),
        );
      await session.addFrame(frame, i);
      if (tooBig()) return await stop(new ExportError('too_big', `after ${i + 1} of ${frames}`));
      options.onProgress?.({ frame: i + 1, frames, fraction: (i + 1) / frames });
    }
    await soundUpTo(Infinity);
    if (cancelled()) return await stop(new ExportError('cancelled'));
    const bytes = await session.finish();
    ended = true;
    if (bytes) size = bytes.byteLength;
    // The last frames, which the encoder was still holding.
    if (size > most) throw new ExportError('too_big', `${size} bytes`);
    return {
      bytes,
      size,
      videoCodec: 'avc',
      audioCodec: audio ? probe.audioCodec : null,
      frames,
      seconds: frames / fps,
      ms: Math.round(performance.now() - started),
    };
  } catch (e) {
    // One of its own has let the encoder go already; one from `renderFrame` hasn't.
    if (e instanceof ExportError) return ended ? Promise.reject(e) : await stop(e);
    if (unwritten !== null)
      return await stop(new ExportError('not_written', String(unwritten), undefined, unwritten));
    return await stop(new ExportError('encode_failed', e instanceof Error ? e.message : String(e)));
  }
}
