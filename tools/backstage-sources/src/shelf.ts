/**
 * The sound shelf's build (spec 17 section 2b; decision 0076): reads the shelf's lists,
 * `shelf/*.json` in the Backstage folder, fetches each sound pinned, encodes it once with ffmpeg
 * (a build tool, never linked into the app), measures it from the MP3 it ships, and writes
 * `sounds/`, the manifest's `sounds` and `shelf-provenance.json`.
 *
 * The lists live beside the models' `sources/`, not in it, as a sound isn't a model. The models'
 * build keeps the shelf as it is, and this keeps the models as they are.
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import {
  DESCRIPTION_MAX,
  MANIFEST_VERSION,
  SHELF_SOUND_KINDS,
  SHELF_SOUND_LICENCES,
  SHELF_SOUND_LIMITS,
  SHELF_SOUND_USUAL_SECONDS,
  creditFor,
  validateManifest,
  type BackstageManifest,
  type ShelfSound,
  type ShelfSoundKind,
} from '@storystage/backstage';
import type { Fetcher } from './fetch.ts';
import { mp3Facts } from './mp3.ts';

/** Where a sound's own file comes from, pinned: a file committed to a repository, or a URL with its hash. */
export type SoundFetch =
  | { readonly github: string; readonly commit: string; readonly path: string }
  | { readonly url: string; readonly sha256: string };

/** One sound in a shelf list. Its id is `<source>/<kind>/<name>`. */
export interface ShelfSource {
  readonly name: string;
  readonly kind: ShelfSoundKind;
  readonly displayName: string;
  readonly themes: readonly string[];
  readonly description?: string;
  readonly licence: ShelfSound['licence'];
  /** The credit line as the source asks for it. The build adds that it changed, for CC BY. */
  readonly credit: string;
  /** The sound's own page. */
  readonly page: string;
  /** For `public-domain`: its record in `docs/legal/`. */
  readonly publicDomain?: string;
  readonly fetch: SoundFetch;
  /**
   * The part kept, in the source's seconds, where its notes say it needs a trim. Only for CC0 and
   * public-domain sounds: a CC BY piece ships whole, as its maker made it. `fadeIn` (seconds, at most
   * `SHELF_FADE_IN_MAX`) fades the kept part in, for a cut that lands in a recording's hiss, so the
   * hiss doesn't start with a step (S3's review of #850). `fadeOut` (at most `SHELF_FADE_OUT_MAX`)
   * fades its end out, for a cut that stops mid-sound, so it doesn't stop abruptly or jump when
   * looped (S3's check of backstage-assets#54).
   */
  readonly trim?: {
    readonly start: number;
    readonly end: number;
    readonly fadeIn?: number;
    readonly fadeOut?: number;
  };
  /** Evened out to a common loudness, for an effect recorded quietly or loudly. */
  readonly level?: 'even';
  /**
   * Who allowed it to run over an import's 10 minutes, and when ("the owner, 29 Nov 2026"): up to
   * the manifest's 15, whole (spec 17 section 2b, rule 3).
   */
  readonly overLimit?: string;
}

export interface ShelfList {
  /** The id's first part: lower case letters, digits and hyphens. */
  readonly source: string;
  readonly sounds: readonly ShelfSource[];
}

/** MP3 bit rates (owner, 22 Nov 2026): music 160 kbps, effects 128 kbps. */
export const SHELF_BITRATE: Readonly<Record<ShelfSoundKind, string>> = {
  Music: '160k',
  Effect: '128k',
};

/** Every shelf file is MPEG-1 at this rate, so gapless decoders agree on its length (`mp3.ts`). */
export const SHELF_SAMPLE_RATE = 44100;

/** The longest fade-in a trim may ask for, in seconds: enough to soften a cut, never to hide music. */
export const SHELF_FADE_IN_MAX = 1;

/** The longest fade-out a trim may ask for, in seconds: enough to end a long bed softly. */
export const SHELF_FADE_OUT_MAX = 1;

/** The loudness `level: 'even'` brings an effect to: EBU R128, with headroom. */
export const EVEN_LOUDNESS = 'loudnorm=I=-16:TP=-1.5:LRA=11';

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** To the millisecond, so a fade's start reads as the list's numbers do (no 0.30000000000000004). */
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const webPage = (x: unknown) => isText(x) && /^https:\/\/[^\s]+$/.test(x);

/** Checks a parsed shelf list: each sound's fields, a pinned fetch, and ids unique in the list. */
export function validateShelfList(
  json: unknown,
): { ok: true; list: ShelfList } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isObject(json)) return { ok: false, errors: ['The list is not an object.'] };
  if (!isText(json.source) || !NAME.test(json.source))
    errors.push('source must be lower case letters, digits and hyphens.');
  if (!Array.isArray(json.sounds))
    return { ok: false, errors: [...errors, 'sounds must be a list.'] };
  const seen = new Set<string>();
  json.sounds.forEach((s: unknown, i: number) => {
    const where = `sounds[${i}]`;
    if (!isObject(s)) {
      errors.push(`${where} is not an object.`);
      return;
    }
    const e = (m: string) => errors.push(`${where} (${String(s.name)}): ${m}`);
    if (!isText(s.name) || !NAME.test(s.name))
      e('name must be lower case letters, digits and hyphens.');
    if (!(SHELF_SOUND_KINDS as readonly unknown[]).includes(s.kind))
      e('kind must be Music or Effect.');
    const id = `${String(s.kind)}/${String(s.name)}`;
    if (seen.has(id)) e('has the same kind and name as an earlier sound.');
    seen.add(id);
    if (!isText(s.displayName)) e('needs a display name.');
    if (!Array.isArray(s.themes) || !s.themes.every(isText)) e('themes must be a list of words.');
    if (
      s.description !== undefined &&
      !(
        isText(s.description) &&
        !/[\r\n]/.test(s.description) &&
        s.description.length <= DESCRIPTION_MAX
      )
    )
      e(`description must be one line of at most ${DESCRIPTION_MAX} characters, or left out.`);
    if (!(SHELF_SOUND_LICENCES as readonly unknown[]).includes(s.licence))
      e(`licence must be one of ${SHELF_SOUND_LICENCES.join(', ')}.`);
    if (!isText(s.credit)) e('needs a credit line.');
    if (!webPage(s.page)) e('page must be the sound’s own https page.');
    if (s.licence === 'public-domain' && !isText(s.publicDomain))
      e('a "public-domain" sound must name its record in docs/legal/.');
    const f = s.fetch;
    const github =
      isObject(f) &&
      isText(f.github) &&
      isText(f.commit) &&
      /^[0-9a-f]{40}$/.test(f.commit) &&
      isText(f.path);
    const url =
      isObject(f) &&
      webPage(f.url) &&
      typeof f.sha256 === 'string' &&
      /^[0-9a-f]{64}$/.test(f.sha256);
    if (!github && !url)
      e('fetch must be pinned: { github, commit (40 hex), path } or { url, sha256 }.');
    if (s.trim !== undefined) {
      const t = s.trim;
      if (!(
        isObject(t) &&
        typeof t.start === 'number' &&
        typeof t.end === 'number' &&
        t.start >= 0 &&
        t.end > t.start
      ))
        e('trim must be { start, end } in seconds, with end after start.');
      else if (
        t.fadeIn !== undefined &&
        !(
          typeof t.fadeIn === 'number' &&
          t.fadeIn > 0 &&
          t.fadeIn <= SHELF_FADE_IN_MAX &&
          t.fadeIn < t.end - t.start
        )
      )
        e(
          `trim.fadeIn must be seconds, over 0 and at most ${SHELF_FADE_IN_MAX}, inside the part kept.`,
        );
      else if (
        t.fadeOut !== undefined &&
        !(
          typeof t.fadeOut === 'number' &&
          t.fadeOut > 0 &&
          t.fadeOut <= SHELF_FADE_OUT_MAX &&
          t.fadeOut + (t.fadeIn ?? 0) < t.end - t.start
        )
      )
        e(
          `trim.fadeOut must be seconds, over 0 and at most ${SHELF_FADE_OUT_MAX}, inside the part kept with any fade-in.`,
        );
      if (s.licence === 'CC-BY-4.0' || s.licence === 'CC-BY-3.0')
        e('a CC BY sound ships whole: no trim.');
    }
    if (s.level !== undefined && s.level !== 'even') e('level must be "even", or left out.');
    if (s.overLimit !== undefined && !isText(s.overLimit))
      e('overLimit must say who allowed it and when, or be left out.');
  });
  return errors.length ? { ok: false, errors } : { ok: true, list: json as unknown as ShelfList };
}

/** The address a sound's file is fetched from. */
export function soundUrl(f: SoundFetch): string {
  return 'url' in f
    ? f.url
    : `https://raw.githubusercontent.com/${f.github}/${f.commit}/` +
        f.path.split('/').map(encodeURIComponent).join('/');
}

/** The audio filters a sound asks for: its fades first, on the part kept, then its loudness. */
function filters(s: ShelfSource): string[] {
  const t = s.trim;
  const f = [
    ...(t?.fadeIn ? [`afade=t=in:st=0:d=${t.fadeIn}`] : []),
    // The part kept starts at 0 after `-ss`, so its end is at `end - start`.
    ...(t?.fadeOut ? [`afade=t=out:st=${round3(t.end - t.start - t.fadeOut)}:d=${t.fadeOut}`] : []),
    ...(s.level === 'even' ? [EVEN_LOUDNESS] : []),
  ];
  return f.length ? ['-af', f.join(',')] : [];
}

/** ffmpeg's arguments to make a shelf MP3 from `input` (rule 3): MPEG-1, its kind's bit rate, a LAME header, no tags. */
export function encodeArgs(s: ShelfSource, input: string, output: string): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    ...(s.trim ? ['-ss', String(s.trim.start), '-to', String(s.trim.end)] : []),
    '-i',
    input,
    '-map',
    '0:a:0',
    '-map_metadata',
    '-1',
    ...filters(s),
    '-ar',
    String(SHELF_SAMPLE_RATE),
    '-c:a',
    'libmp3lame',
    '-b:a',
    SHELF_BITRATE[s.kind],
    '-write_xing',
    '1',
    '-id3v2_version',
    '0',
    '-f',
    'mp3',
    output,
  ];
}

/** What the build kept of each sound: where it came from and what it made. */
export interface ShelfProvenance {
  readonly fetched: { readonly url: string; readonly sha256: string };
  readonly built: { readonly sha256: string; readonly bytes: number; readonly length: number };
  readonly trim?: ShelfSource['trim'];
  readonly level?: ShelfSource['level'];
  /** The bit rate and sample rate it was made at; absent in the first build, which used today's. */
  readonly encoding?: { readonly bitrate: string; readonly sampleRate: number };
  readonly ffmpeg: string;
}

/**
 * Whether `previous` was made from exactly what `s` asks for now: the same file (its address, and its
 * SHA-256 where the list pins one), trim, level, bit rate and sample rate. If so, the build keeps the
 * MP3 it made then, byte for byte, so a sound's `length` stays put between releases whatever ffmpeg
 * the build has now (S2's review: ffmpeg 8.0.1 and 9.1 trim a source MP3 about 70 ms apart).
 */
export function unchanged(s: ShelfSource, previous: ShelfProvenance | undefined): boolean {
  if (!previous) return false;
  const encoding = previous.encoding ?? {
    bitrate: SHELF_BITRATE[s.kind],
    sampleRate: SHELF_SAMPLE_RATE,
  };
  return (
    previous.fetched.url === soundUrl(s.fetch) &&
    (!('sha256' in s.fetch) || previous.fetched.sha256 === s.fetch.sha256) &&
    JSON.stringify(previous.trim ?? null) === JSON.stringify(s.trim ?? null) &&
    (previous.level ?? null) === (s.level ?? null) &&
    encoding.bitrate === SHELF_BITRATE[s.kind] &&
    encoding.sampleRate === SHELF_SAMPLE_RATE
  );
}

export type Encoder = (args: string[]) => Promise<void>;

const run = promisify(execFile);

/** ffmpeg on the PATH, or at `FFMPEG`. */
export function ffmpegEncoder(binary = process.env.FFMPEG ?? 'ffmpeg'): Encoder {
  return async (args) => {
    await run(binary, args, { maxBuffer: 16 * 1024 * 1024 });
  };
}

async function ffmpegVersion(binary = process.env.FFMPEG ?? 'ffmpeg'): Promise<string> {
  try {
    const { stdout } = await run(binary, ['-hide_banner', '-version']);
    return stdout.split('\n')[0]!.trim();
  } catch {
    return 'unknown';
  }
}

const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** The record a built sound gets in the manifest. A CC BY sound's credit says it changed (rule 7). */
export function shelfRecord(
  source: string,
  s: ShelfSource,
  file: string,
  length: number,
  bytes: number,
): ShelfSound {
  return {
    id: `${source}/${s.kind}/${s.name}`,
    displayName: s.displayName,
    themes: s.themes,
    ...(s.description ? { description: s.description } : {}),
    files: { sound: file },
    length,
    bytes,
    licence: s.licence,
    credit: creditFor({ licence: s.licence, credit: s.credit }, true),
    source: { url: s.page },
    ...(s.publicDomain ? { publicDomain: s.publicDomain } : {}),
    origin: 'shipped',
  };
}

export interface ShelfReport {
  readonly sounds: number;
  readonly music: number;
  readonly effects: number;
  readonly bytes: number;
  /** Kept byte for byte from the last build, and made now. */
  readonly kept: number;
  readonly made: number;
  /** Sounds whose length differs from the last build's, for the reviewer. */
  readonly moved: readonly { readonly id: string; readonly from: number; readonly to: number }[];
}

/**
 * Builds the shelf in the Backstage folder `dir`: every list in `shelf/`, each sound fetched,
 * checked against its hash, encoded and measured, then the manifest's `sounds` replaced and
 * checked. A sound whose inputs are `unchanged` since the last build keeps its MP3 byte for byte,
 * unfetched. Nothing is written unless every sound builds. `shelf-report.md` says what was kept, what
 * was made, and any length that moved.
 */
export async function buildShelf(
  dir: string,
  fetcher: Fetcher,
  encode: Encoder = ffmpegEncoder(),
): Promise<ShelfReport> {
  const listDir = join(dir, 'shelf');
  const names = existsSync(listDir)
    ? (await readdir(listDir)).filter((f) => f.endsWith('.json')).sort()
    : [];
  const lists: ShelfList[] = [];
  for (const name of names) {
    const checked = validateShelfList(JSON.parse(await readFile(join(listDir, name), 'utf8')));
    if (!checked.ok) throw new Error(`shelf/${name} is not valid:\n${checked.errors.join('\n')}`);
    lists.push(checked.list);
  }
  const provenancePath = join(dir, 'shelf-provenance.json');
  const previous: Record<string, ShelfProvenance> = existsSync(provenancePath)
    ? JSON.parse(await readFile(provenancePath, 'utf8'))
    : {};
  const work = await mkdtemp(join(tmpdir(), 'shelf-'));
  const made: { record: ShelfSound; bytes: Uint8Array; provenance: ShelfProvenance }[] = [];
  let kept = 0;
  const version = await ffmpegVersion();
  // A sound's limits, kept or made: an import's 10 minutes, or 15 by the owner's exception (rule 3).
  const withinLimits = (id: string, s: ShelfSource, length: number, bytes: number) => {
    const longest = s.overLimit ? SHELF_SOUND_LIMITS.seconds : SHELF_SOUND_USUAL_SECONDS;
    if (length > longest || bytes > SHELF_SOUND_LIMITS.fileBytes)
      throw new Error(
        s.overLimit
          ? `${id} is over the shelf's limits even by the owner's exception (15 minutes, 25 MB).`
          : `${id} is over an import's limits (10 minutes, 25 MB): trim it, leave it off, or name the owner's exception (overLimit).`,
      );
  };
  try {
    for (const list of lists)
      for (const s of list.sounds) {
        const url = soundUrl(s.fetch);
        const keptId = `${list.source}/${s.kind}/${s.name}`;
        const before = previous[keptId];
        const keptFile = join(dir, 'sounds', `${keptId}.mp3`);
        if (before && unchanged(s, before) && existsSync(keptFile)) {
          const bytes = new Uint8Array(await readFile(keptFile));
          if (sha256(bytes) === before.built.sha256) {
            // Kept, but still held to its limits as the list has them now (S2).
            withinLimits(keptId, s, before.built.length, bytes.length);
            made.push({
              record: shelfRecord(
                list.source,
                s,
                `sounds/${keptId}.mp3`,
                before.built.length,
                bytes.length,
              ),
              bytes,
              provenance: before,
            });
            kept++;
            continue;
          }
        }
        const original = await fetcher(url);
        const got = sha256(original);
        if ('sha256' in s.fetch && got !== s.fetch.sha256)
          throw new Error(
            `${list.source}/${s.name}: ${url} has sha256 ${got}, not ${s.fetch.sha256} as listed.`,
          );
        const input = join(work, `in-${made.length}`);
        const output = join(work, `out-${made.length}.mp3`);
        await writeFile(input, original);
        await encode(encodeArgs(s, input, output));
        const bytes = new Uint8Array(await readFile(output));
        const facts = mp3Facts(bytes);
        const id = `${list.source}/${s.kind}/${s.name}`;
        withinLimits(id, s, facts.length, bytes.length);
        const file = `sounds/${id}.mp3`;
        made.push({
          record: shelfRecord(list.source, s, file, facts.length, bytes.length),
          bytes,
          provenance: {
            fetched: { url, sha256: got },
            built: { sha256: sha256(bytes), bytes: bytes.length, length: facts.length },
            ...(s.trim ? { trim: s.trim } : {}),
            ...(s.level ? { level: s.level } : {}),
            encoding: { bitrate: SHELF_BITRATE[s.kind], sampleRate: SHELF_SAMPLE_RATE },
            ffmpeg: version,
          },
        });
      }
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  const manifestPath = join(dir, 'backstage.json');
  const old = JSON.parse(await readFile(manifestPath, 'utf8')) as BackstageManifest;
  const sounds = made.map((m) => m.record).sort((a, b) => a.id.localeCompare(b.id, 'en'));
  const manifest: BackstageManifest = { ...old, manifestVersion: MANIFEST_VERSION, sounds };
  const checked = validateManifest(manifest);
  if (!checked.ok)
    throw new Error(`The manifest with the shelf is not valid:\n${checked.errors.join('\n')}`);

  // Only now, with every sound built: the files, the manifest and the record.
  await rm(join(dir, 'sounds'), { recursive: true, force: true });
  for (const m of made) {
    const path = join(dir, m.record.files.sound);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, m.bytes);
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const provenance = Object.fromEntries(
    made
      .map((m) => [m.record.id, m.provenance] as const)
      .sort(([a], [b]) => a.localeCompare(b, 'en')),
  );
  await writeFile(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`);
  const was = new Map((old.sounds ?? []).map((s) => [s.id, s.length]));
  const moved = sounds
    .filter((s) => was.has(s.id) && was.get(s.id) !== s.length)
    .map((s) => ({ id: s.id, from: was.get(s.id)!, to: s.length }));
  const gone = [...was.keys()].filter((id) => !sounds.some((s) => s.id === id));
  await writeFile(
    join(dir, 'shelf-report.md'),
    [
      '# Sound shelf build report',
      '',
      `${sounds.length} sounds: ${kept} kept byte for byte from the last build, ${made.length - kept} made now (${version}).`,
      '',
      '## Lengths that moved',
      '',
      moved.length
        ? moved.map((m) => `- \`${m.id}\`: ${m.from} s → ${m.to} s`).join('\n')
        : 'None: every sound the last build had keeps its length.',
      '',
      '## Taken off the shelf',
      '',
      gone.length ? gone.map((id) => `- \`${id}\``).join('\n') : 'None.',
      '',
    ].join('\n'),
  );
  return {
    kept,
    made: made.length - kept,
    moved,
    sounds: sounds.length,
    music: sounds.filter((s) => s.id.includes('/Music/')).length,
    effects: sounds.filter((s) => s.id.includes('/Effect/')).length,
    bytes: made.reduce((n, m) => n + m.bytes.length, 0),
  };
}
