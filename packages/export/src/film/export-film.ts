/**
 * WP11.3: Export for distribution (spec 08, section 4). The film is measured, then played on a
 * stage that's never shown, in fixed steps at 30 frames a second: the title card, every frame of
 * the film with its captions, then the credits roll, each encoded by S1's `exportMp4`. The
 * captions are saved beside it as WebVTT and SRT.
 *
 * Refused before anything is drawn when a model may not leave the school (3.12), or when the
 * film stops with an error. A film longer than 10 minutes, or 15 if it's written to a `file` as
 * it's made (11.11), stops at the cap and says so.
 * Speak lines are voiced with the studio's sounds (`voices`, spec 08 section 4), and Sound FX and
 * music played from the studio's decoded files (`sounds`, decision 0076): prepared first, then
 * mixed into one track (`mixFilm`), music lowered under speech. Recorded lines and narration come
 * later: they need their times.
 */
import { mayDistribute, type BackstageItem } from '@storystage/backstage';
import {
  Playback,
  measure,
  type Missing,
  type RuntimeWorker,
  type Timeline,
} from '@storystage/playback';
import { VIEWER_WAIT, usedPictures, type Production, type SceneId } from '@storystage/production';
import type { FrameImage, Stage } from '@storystage/stage';
import { micros, type BackstageId, type Micros } from '@storystage/story-api';
import type { AudioCodecChoice, EncoderBackend, FilmTarget, Frame } from '../encoder/backend.ts';
import { ExportError, exportMp4, probeExport, type AudioPieces } from '../encoder/export-mp4.ts';
import { stayAwake, stayRunning } from './awake.ts';
import { captionsFor, srt, webVtt } from './captions.ts';
import {
  filmCredits,
  joinNames,
  usedModels,
  usedSounds,
  type CreditOptions,
  type FilmCreditable,
} from './credits.ts';
import { drawPart, filmPlan, loadOverlayFonts, partAt, type FramePart } from './overlay.ts';
import { mixFilm, playedSounds, soundsToPrepare, type FilmSounds } from './mix.ts';
import { TRACK_RATE, voicedLines, type FilmVoices } from './soundtrack.ts';
import { FILM_DISK_LIMIT, FILM_FILE_LIMIT, fitsResolution, longestFilm } from './size.ts';
import { offeredByline, titleCard } from './titles.ts';

const FPS = 30;

export const RESOLUTIONS = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '4k': { width: 3840, height: 2160 },
} as const;
export type Resolution = keyof typeof RESOLUTIONS;

/** What the export needs from a model's Backstage record: its credit, and its name for a refusal. */
export type FilmModel = FilmCreditable & Pick<BackstageItem, 'displayName'>;

/** Draws one frame of the film: the stage's picture for the film's frames, then what goes over it. */
export interface Compositor {
  frame(part: FramePart, picture: FrameImage | null): Frame | Promise<Frame>;
}

export type ExportStep = 'voices' | 'frames' | 'credits' | 'saving';
export interface ExportProgress {
  /**
   * Preparing the speak lines' voices (a film with speak lines), drawing the film's frames, adding
   * the credits, then saving the MP4 file.
   */
  readonly step: ExportStep;
  /** Of the whole export, 0 to 1. */
  readonly fraction: number;
}

export interface ExportFilmOptions extends CreditOptions {
  readonly production: Production;
  /** A shipped model's Backstage record. A model the class imported comes from the file. */
  readonly find: (id: BackstageId) => FilmModel | undefined;
  /**
   * The models whose licence can be set in the Film menu, by id (the studio's `filmModelAsks`), so
   * the refusal says where. Leave it out where that isn't offered, as for a read-only film.
   */
  readonly settableModels?: ReadonlySet<string>;
  /** A stage that's never shown (`createBabylonStage({ offscreen: true })`). The caller disposes of it. */
  readonly stage: Stage;
  /** Starts a runtime worker. The export ends every one it starts. */
  readonly startWorker: () => RuntimeWorker;
  readonly seed: number;
  /** Default on. */
  readonly titleCard?: boolean;
  /** Default: from the learners' own credits (`offeredByline`), "A film by Ana and Sam". */
  readonly byline?: string;
  /** Default on. The caption files are saved either way. */
  readonly captionsOnPicture?: boolean;
  /** Default 720p. In 4K the film may be up to `LONGEST_4K` long, or it's refused. */
  readonly resolution?: Resolution;
  /**
   * The largest file that can be saved, where there's a limit: the export stops as soon as the film
   * passes it. Held in memory, a 4K film is `FILM_FILE_LIMIT` at most everywhere. Written to a
   * `file`, any film is `FILM_DISK_LIMIT` at most.
   */
  readonly maxBytes?: number;
  /** Default: an offscreen 2D canvas (`canvasCompositor`). */
  readonly compositor?: (size: { readonly width: number; readonly height: number }) => Compositor;
  readonly backend?: EncoderBackend;
  readonly audioCodecs?: readonly AudioCodecChoice[];
  /** The studio's voices for speak lines. Without them, speak lines are silent, with captions. */
  readonly voices?: FilmVoices;
  /** The studio's decoded sound files, for Sound FX and music. Without them, both are silent. */
  readonly sounds?: FilmSounds;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: ExportProgress) => void;
  /**
   * Writes the film here as it's made, so a long one is never all in memory (11.11). It's
   * discarded if the export is refused, stops or fails. Once it's made, the caller finishes it,
   * with its captions.
   */
  readonly file?: FilmTarget;
  /** Default 10 minutes, or 15 with a `file`. */
  readonly limit?: Micros;
}

/** A film that's been made. */
export interface FilmMade {
  /**
   * The captions, WebVTT (`.vtt`) and SRT (`.srt`), to save beside the film. With no captions
   * there's nothing to save: `srt` is empty (`hasCaptions`).
   */
  readonly vtt: string;
  readonly srt: string;
  /** For the file names: the title, with what a file name can't have taken out. */
  readonly name: string;
  /** The film was longer than the limit, so it stops there. */
  readonly capped: boolean;
  /** The limit it was held to. */
  readonly limit?: Micros;
  readonly seconds: number;
  /**
   * The speak lines' sound, for the dialog's note; `null` when the film has none. `silent`
   * lines had no sound ready; `unencoded` means this device can't encode the track, so the
   * film is silent.
   */
  readonly sound: {
    readonly voiced: number;
    readonly silent: number;
    readonly unencoded: boolean;
    /**
     * Sound FX and music cues whose file couldn't be played (not decoded, or not on this device),
     * so they're silent. The export always gives it; optional so a summary made by hand needn't.
     */
    readonly unplayed?: number;
  } | null;
}

/** A film that's been made and is held in memory, to save. */
export interface FilmExport extends FilmMade {
  readonly mp4: ArrayBuffer;
}

/** The export can't start. Each reason is in plain words. */
export class FilmRefused extends Error {
  readonly reasons: readonly string[];
  constructor(reasons: readonly string[], cause?: unknown) {
    super(reasons.join(' '), { cause });
    this.name = 'FilmRefused';
    this.reasons = reasons;
  }
}

/** Places named for the pictures with one problem, before "and 2 other places". */
const PLACES = 2;

/**
 * Where the film shows these pictures, in the running order's scenes: "the front of sign in scene
 * 2", or "crate in scene 1" for a shape, which has one picture all over it. Never a picture's label.
 */
function placesOf(production: Production, pictures: ReadonlySet<string>): string {
  const order = production.manifest.runningOrder.map((r) => r.scene);
  const places = production.scenes
    .flatMap(({ id, setup }) =>
      setup.objects.map((object) => ({ n: order.indexOf(id) + 1, object })),
    )
    .sort((a, b) => a.n - b.n)
    .flatMap(({ n, object }) =>
      (['front', 'back'] as const)
        .filter((side) => pictures.has(object[`${side}Picture`] ?? ''))
        .map((side) => {
          const which = object.class === 'Billboard' ? `the ${side} of ` : '';
          return `${which}${object.id}${n > 0 ? ` in scene ${n}` : ''}`;
        }),
    );
  const more = places.length - PLACES;
  const named = places.slice(0, PLACES);
  if (more > 0) named.push(more === 1 ? '1 other place' : `${more} other places`);
  return joinNames(named);
}

/**
 * Why the film's pictures can't leave school: one reason for all nobody is sure of, and one for all
 * the non-commercial ones, as an Alice world can bring 50 (D, 30 Dec 2026).
 */
function pictureProblems(production: Production): string[] {
  const used = usedPictures(production);
  return [...new Set(used.map((p) => p.licence))].flatMap((licence) => {
    const all = used.filter((p) => p.licence === licence);
    const where = placesOf(production, new Set(all.map((p) => p.id)));
    const one = all.length === 1;
    const pictures = `${one ? 'picture' : 'pictures'} on ${where}`;
    if (licence === 'not-sure')
      return [
        `We don’t know where the ${pictures} came from, so this film can’t be shared outside school. If you find out, choose Where it came from beside ${one ? 'the' : 'each'} picture on the Production stage, then export again.`,
      ];
    const verdict = mayDistribute({ licence, displayName: `The ${pictures}` });
    return verdict.allowed ? [] : [verdict.reason];
  });
}

/**
 * Why the film can't be shared beyond the school: the non-commercial and unchecked models it uses,
 * then its pictures (`usedPictures`; format 1.21.0), each by where it's shown, then its sounds
 * (`usedSounds`; decision 0076, format 1.11.0). A sound whose licence is "not sure" is the learner's
 * to set, so its words say where. So is a model's in `settable`: the film's own, which **Where the
 * models came from…** in the Film menu asks about.
 */
export function distributionProblems(
  production: Production,
  find: (id: BackstageId) => FilmModel | undefined,
  settable: ReadonlySet<string> = new Set(),
): string[] {
  const packed = new Map(production.manifest.models.map((m) => [m.item.id as string, m.item]));
  const reasons: string[] = [];
  for (const id of usedModels(production)) {
    const item = packed.get(id) ?? find(id);
    if (item?.licence === 'not-sure' && settable.has(id)) {
      reasons.push(
        `We don’t know where ${item.displayName} came from, so this film can’t be shared outside school. If you find out, choose Where the models came from in the Film menu, then export again.`,
      );
      continue;
    }
    const verdict = item ? mayDistribute(item) : { allowed: true as const };
    if (!verdict.allowed) reasons.push(verdict.reason);
  }
  reasons.push(...pictureProblems(production));
  for (const clip of usedSounds(production)) {
    if (clip.licence === 'not-sure') {
      reasons.push(
        `We don’t know where ${clip.label} came from, so this film can’t be shared outside school. If you find out, set it in Sound, then export again.`,
      );
      continue;
    }
    const verdict = mayDistribute({ licence: clip.licence, displayName: clip.label });
    if (!verdict.allowed) reasons.push(verdict.reason);
  }
  return reasons;
}

/** The title as a file name: "Pip the Lost Penguin". */
export function fileName(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name === '' ? 'Untitled film' : name;
}

/**
 * The film as the export measures it: a scene that waits on the viewer goes on for
 * `VIEWER_WAIT`, up to its length, which the rough cut's own run doesn't give it. So music placed after such
 * a scene's last block plays here and not there, and the film's credits need this run (WP11.8).
 */
export function measureForExport(
  options: Pick<
    ExportFilmOptions,
    'production' | 'stage' | 'startWorker' | 'seed' | 'shelf' | 'signal' | 'limit' | 'file'
  >,
): Promise<Timeline> {
  const worker = options.startWorker();
  return measure({
    production: options.production,
    stage: options.stage,
    port: worker.port,
    terminate: worker.terminate,
    seed: options.seed,
    viewerWait: VIEWER_WAIT,
    limit: filmLimit(options),
    ...(options.shelf ? { shelf: options.shelf } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

/**
 * What the measured film plays, for its credits: its sounds, and whether StoryStage's voices speak
 * a line of it (spec 06 section 4.6): not when none has a sound, as in the browser version before
 * they're downloaded. `voices` must have prepared the film's lines. The Screening room asks the
 * same of the same voices, so it lists what the export will credit (WP11.8).
 */
export function heardIn(
  production: Production,
  timeline: Pick<Timeline, 'lines' | 'sounds' | 'scenes'>,
  voices?: FilmVoices,
): Required<Pick<CreditOptions, 'played' | 'voiced'>> {
  return {
    played: playedSounds(production, timeline.sounds ?? [], timeline.scenes),
    voiced: !!voices && voicedLines(timeline.lines).some((l) => voices.sound(l) !== undefined),
  };
}

const TOO_LONG_FOR_4K =
  'This film is too long for 4K. A 4K film can be up to 2 and a half minutes, with its title and credits. Choose 1080p instead.';
const TOO_BIG_AT_720P =
  'So much is moving in this film that its file grew too big to save, so the export stopped. Make the film shorter, then export again.';
const NOT_DRAWN_IN_4K =
  'This computer couldn’t make the film in 4K, so the export stopped. Choose 1080p, then export again.';

const cancelled = (e: unknown) =>
  (e instanceof Error && e.name === 'AbortError') ||
  (e instanceof ExportError && e.code === 'cancelled');

/** Where the film stops: the caller's limit, or what's right for where it's written. */
const filmLimit = ({ limit, file }: Pick<ExportFilmOptions, 'limit' | 'file'>): Micros =>
  limit ?? longestFilm({ toDisk: file !== undefined });

/** Whether an exported film has captions, so its caption files are worth saving. */
export const hasCaptions = (film: Pick<FilmMade, 'srt'>): boolean => film.srt !== '';

export function exportFilm(
  options: ExportFilmOptions & { readonly file?: undefined },
): Promise<FilmExport>;
export function exportFilm(options: ExportFilmOptions): Promise<FilmMade>;
export async function exportFilm(options: ExportFilmOptions): Promise<FilmMade> {
  const sleep = stayAwake();
  const letGo = stayRunning();
  try {
    return await makeFilm(options);
  } catch (e) {
    // Whatever stopped it, even before a frame was drawn.
    await options.file?.discard().catch(() => undefined);
    throw e;
  } finally {
    sleep();
    letGo();
  }
}

const stopsWith = ({ words, cause }: { readonly words: string; readonly cause?: unknown }) =>
  new FilmRefused([`The film stops with an error, so it can’t be exported yet. ${words}`], cause);

/** The first thing a scene can't find that it could when the film was measured, in words. */
function lostSince(
  production: Production,
  known: Timeline['missing'],
  now: { readonly scene: SceneId; readonly missing: readonly Missing[] },
): string | null {
  const before = new Set(
    known.find((m) => m.scene === now.scene)?.missing.map((m) => JSON.stringify(m)),
  );
  // Sounds are added to the list as they'd start, and the film's are read before it's drawn.
  const lost = now.missing.find((m) => !before.has(JSON.stringify(m)) && m.kind !== 'sound');
  if (!lost || lost.kind === 'sound') return null;
  const n = production.manifest.runningOrder.findIndex((r) => r.scene === now.scene) + 1;
  const what = lost.kind === 'backdrop' ? 'the backdrop' : `the model for ${lost.object}`;
  return `StoryStage can’t find ${what} in scene ${n} any more, so the export stopped. No video was saved. Open your film, then export it again.`;
}

async function makeFilm(options: ExportFilmOptions): Promise<FilmMade | FilmExport> {
  const { production, stage, signal } = options;
  const problems = distributionProblems(production, options.find, options.settableModels);
  if (problems.length > 0) throw new FilmRefused(problems);

  const timeline = await measureForExport(options).catch((e: unknown) => {
    throw cancelled(e) ? new ExportError('cancelled') : e;
  });
  if (timeline.end.kind === 'error') throw stopsWith(timeline.end);
  if (timeline.end.kind === 'fault') throw new FilmRefused([timeline.end.message]);

  const title =
    options.titleCard === false
      ? null
      : titleCard(production, options.byline ?? offeredByline(production));
  const captions = captionsFor(timeline.lines, production.script, { offset: title?.duration ?? 0 });
  const resolution = options.resolution ?? '720p';
  const size = RESOLUTIONS[resolution];
  const fourK = resolution === '4k';
  const { file } = options;
  const largest = file ? FILM_DISK_LIMIT : fourK ? FILM_FILE_LIMIT : Infinity;
  const most = Math.min(largest, options.maxBytes ?? Infinity);
  const report = (step: ExportStep, fraction: number) => options.onProgress?.({ step, fraction });

  const checkLength = (length: Micros) => {
    if (!fitsResolution(length / 1_000_000, resolution)) throw new FilmRefused([TOO_LONG_FOR_4K]);
  };
  // Before any voice is made, where the film alone is too long; again below, with its credits.
  checkLength((title?.duration ?? 0) + timeline.length);

  // The speak lines' voices are made first, so the credits name them only if they speak a line.
  const { voices, sounds } = options;
  const speaking = voicedLines(timeline.lines);
  if (voices && speaking.length > 0) {
    report('voices', 0);
    await voices.prepare(speaking, signal);
    if (signal?.aborted) throw new ExportError('cancelled');
  }
  const plan = filmPlan({
    title,
    filmLength: timeline.length,
    credits: filmCredits(production, options.find, {
      ...options,
      ...heardIn(production, timeline, voices),
    }),
    captions,
    captionsOnPicture: options.captionsOnPicture ?? true,
  });

  checkLength(plan.total);

  // The sound: the sound files prepared (the voices are, above), then one track (section 4).
  const files = soundsToPrepare(production, timeline.sounds ?? [], timeline.scenes);
  let audio: AudioPieces | null = null;
  let sound: FilmExport['sound'] = null;
  if (speaking.length > 0 || files.length > 0) {
    if (sounds && files.length > 0) {
      await sounds.prepare(files, signal);
      if (signal?.aborted) throw new ExportError('cancelled');
    }
    const track = mixFilm({
      production,
      lines: timeline.lines,
      sounds: timeline.sounds ?? [],
      scenes: timeline.scenes,
      ...(voices ? { voices } : {}),
      ...(sounds ? { files: sounds } : {}),
      offset: title?.duration ?? 0,
      total: plan.total,
    });
    let unencoded = false;
    if (track.heard) {
      const probe = await probeExport({
        ...size,
        audio: { channels: 1, sampleRate: TRACK_RATE },
        ...(options.backend ? { backend: options.backend } : {}),
        ...(options.audioCodecs ? { audioCodecs: options.audioCodecs } : {}),
      });
      if (probe.audioCodec)
        audio = {
          channels: 1,
          sampleRate: TRACK_RATE,
          length: track.length,
          piece: (from, count) => [track.piece(from, count)],
        };
      else unencoded = true;
    }
    sound = { voiced: track.voiced, silent: track.silent, unencoded, unplayed: track.unplayed };
  }

  await loadOverlayFonts();
  const compositor = (options.compositor ?? canvasCompositor)(size);
  const playing = options.startWorker();
  const playback = new Playback({
    production,
    stage,
    port: playing.port,
    terminate: playing.terminate,
    mode: 'production',
    seed: options.seed,
    viewerWait: VIEWER_WAIT,
    ...(options.shelf ? { shelf: options.shelf } : {}),
  });
  // The measuring got to the end, but the film is only right if the drawing does too.
  let stopped: FilmRefused | null = null;
  playback.on((e) => {
    if (e.kind === 'error') stopped = stopsWith(e);
    // Said as each scene loads, before its first picture: never a stand-in for what was there.
    if (e.kind === 'missing') {
      const lost = lostSince(production, timeline.missing, e);
      if (lost) stopped ??= new FilmRefused([lost]);
    }
  });
  const seconds = plan.total / 1_000_000;
  try {
    await playback.start();
    if (stopped) throw stopped;
    const result = await exportMp4({
      ...size,
      fps: FPS,
      seconds,
      renderFrame: async (_index, time) => {
        const part = partAt(plan, micros(time));
        let picture: FrameImage | null = null;
        if (part.kind === 'film') {
          if (!playback.ended()) await playback.frame(part.at);
          if (stopped) throw stopped;
          picture = await stage.renderFrame();
          // A graphics card asked for more than it can draw gives a smaller picture without saying.
          if (fourK && (picture.width !== size.width || picture.height !== size.height))
            throw new ExportError(
              'bad_frame',
              `drawn at ${picture.width}×${picture.height}, not ${size.width}×${size.height}`,
              NOT_DRAWN_IN_4K,
            );
        }
        return compositor.frame(part, picture);
      },
      onProgress: ({ frame, frames }) => {
        const t = micros(frame / FPS);
        if (frame >= frames) report('saving', 1);
        else report(t < plan.creditsStart ? 'frames' : 'credits', frame / frames);
      },
      ...(options.backend ? { backend: options.backend } : {}),
      ...(options.audioCodecs ? { audioCodecs: options.audioCodecs } : {}),
      ...(audio ? { audio } : {}),
      ...(signal ? { signal } : {}),
      ...(fourK ? { steadyBitrate: true } : {}),
      ...(most === Infinity ? {} : { maxBytes: most }),
      // Discarded by `exportFilm`, once.
      ...(file
        ? {
            file: {
              write: (at: number, bytes: Uint8Array) => file.write(at, bytes),
              discard: async () => undefined,
            },
          }
        : {}),
    });
    return {
      ...(result.bytes ? { mp4: result.bytes } : {}),
      vtt: webVtt(plan.captions),
      srt: srt(plan.captions),
      name: fileName(production.manifest.title),
      capped: timeline.end.kind === 'cap',
      limit: filmLimit(options),
      seconds,
      sound,
    };
  } catch (e) {
    // The encoder gives its own words for whatever stops a frame.
    if (stopped) throw stopped;
    if (e instanceof ExportError && e.code === 'too_big' && resolution === '720p')
      throw new ExportError('too_big', e.detail, TOO_BIG_AT_720P);
    throw cancelled(e) ? new ExportError('cancelled') : e;
  } finally {
    playback.dispose();
  }
}

/**
 * The browser's compositor: an offscreen 2D canvas the size of the film. The stage's picture is
 * put on it (scaled if it's another size), then the title card, captions or credits are drawn.
 */
export function canvasCompositor(size: {
  readonly width: number;
  readonly height: number;
}): Compositor {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportError('bad_frame', 'no 2D canvas');
  return {
    async frame(part, picture) {
      ctx.globalAlpha = 1;
      if (picture) {
        const image = new ImageData(
          new Uint8ClampedArray(picture.data),
          picture.width,
          picture.height,
        );
        if (picture.width === size.width && picture.height === size.height)
          ctx.putImageData(image, 0, 0);
        else {
          const bitmap = await createImageBitmap(image);
          ctx.drawImage(bitmap, 0, 0, size.width, size.height);
          bitmap.close();
        }
      } else {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, size.width, size.height);
      }
      drawPart(ctx, part, size);
      return { kind: 'canvas', canvas };
    },
  };
}
