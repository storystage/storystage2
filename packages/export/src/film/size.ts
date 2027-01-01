/**
 * The export dialog's file size estimate (spec 08, section 4), from the film's length and the
 * resolution. It follows the bitrate the encoder asks for: Mediabunny's `QUALITY_HIGH` for H.264
 * (3 Mbit/s at 1080p for "medium", scaled by pixels to the power 0.95 and by 2.04 for "high"),
 * and 192 kbit/s of AAC when there's sound. An estimate: the real file depends on the picture.
 */
import { FILM_CAP } from '@storystage/playback';
import { micros, type Micros } from '@storystage/story-api';
import { RESOLUTIONS, type Resolution } from './export-film.ts';

const REFERENCE_PIXELS = 1920 * 1080;
const REFERENCE_BITRATE = 3_000_000;
/** Mediabunny's factor for "high": 0.3 × e^(2.5538 × 0.75). */
const HIGH = 0.3 * Math.exp(2.5538 * 0.75);
const AAC_BITRATE = 192_000;

/**
 * The largest file an app saves: the host's `FILE_LIMIT` (512 MiB), checked by a test in the studio.
 */
export const FILM_FILE_LIMIT = 512 * 1024 * 1024;

/**
 * The largest film written to the disk as it's made (11.11): the largest file a USB stick
 * formatted as FAT32 can hold.
 */
export const FILM_DISK_LIMIT = 4 * 1024 ** 3 - 1;

/**
 * The longest film written to the disk on each kind of computer, until a real 15-minute one has been
 * made there. Chromebooks have little memory, so theirs is 10 until it has (S1, 29 Dec 2026): then
 * `FILM_CAP`, which `longestFilm` gives them at 720p only (the owner, 26 Dec). On a Mac it's allowed
 * but not tried, and the dialog doesn't say so: if a real one fails, 10 here. The Windows app writes
 * a film in its own way, so it has a line too: real ones were made in it on 31 Dec 2026, and the
 * dialog names the app while its line is `FILM_CAP`. No browser on an iPad or iPhone writes a film
 * to the disk, so a long one hasn't been tried there.
 */
const LONGEST_ON = {
  chromebook: micros(600),
  iPadOrIPhone: micros(600),
  mac: FILM_CAP,
  windowsApp: FILM_CAP,
} as const;

/** What a device can do that decides how long a film it can export (11.11), and how big. */
export interface FilmDevice {
  /** Whether it can write a film to the disk as it's made, rather than hold it in memory. */
  readonly toDisk: boolean;
  /** Which computer it is, where that changes the answer (`LONGEST_ON`, `sizesOn`). */
  readonly computer?: keyof typeof LONGEST_ON;
}

/**
 * The longest film a device can export, before its title and credits: 10 minutes held in memory
 * until it's saved, or 15 written to the disk as it's made (the owner's choice, 26 Dec 2026).
 */
export function longestFilm(
  { toDisk, computer }: FilmDevice,
  resolution: Resolution = '720p',
): Micros {
  if (!toDisk || (computer === 'chromebook' && resolution !== '720p')) return micros(600);
  return computer ? LONGEST_ON[computer] : FILM_CAP;
}

/**
 * The sizes a device offers, smallest first; 4K has a check of its own (`canMake4K`). An iPad makes
 * 720p films only, until newer ones have been tried (the owner, 1 Jan 2027: in Safari on the
 * reference iPad 1080p seemed to crash the page, and 720p worked), and so does an iPhone, which
 * nobody has tried (S1).
 */
export const sizesOn = ({ computer }: FilmDevice): readonly Resolution[] =>
  computer === 'iPadOrIPhone' ? ['720p'] : ['720p', '1080p'];

/**
 * The longest film in 4K, title and credits included, in seconds. At 4K's bitrate that's about 430
 * MB, so a film the encoder makes a fifth bigger than it was asked for still fits `FILM_FILE_LIMIT`.
 */
export const LONGEST_4K = 150;

/** Whether a film this long, in seconds, is short enough for the picture's size. */
export const fitsResolution = (seconds: number, resolution: Resolution): boolean =>
  resolution !== '4k' || seconds <= LONGEST_4K;

/** Video bits a second at this resolution, as the encoder asks for them. */
export function videoBitrate(resolution: Resolution): number {
  const { width, height } = RESOLUTIONS[resolution];
  return REFERENCE_BITRATE * Math.pow((width * height) / REFERENCE_PIXELS, 0.95) * HIGH;
}

/** About how many bytes the MP4 will be. */
export function estimateBytes(seconds: number, resolution: Resolution, sound = false): number {
  const bitsPerSecond = videoBitrate(resolution) + (sound ? AAC_BITRATE : 0);
  return Math.round((seconds * bitsPerSecond) / 8);
}
