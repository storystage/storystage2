import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MANIFEST_VERSION } from '@storystage/backstage';
import { mp3Facts } from './mp3.ts';
import { fakeMp3 } from './mp3-fake.ts';
import {
  EVEN_LOUDNESS,
  buildShelf,
  encodeArgs,
  ffmpegEncoder,
  shelfRecord,
  soundUrl,
  validateShelfList,
  type ShelfSource,
} from './shelf.ts';

const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const original = new TextEncoder().encode('OggS a door creaking');

const door: ShelfSource = {
  name: 'door-creak-1',
  kind: 'Effect',
  displayName: 'Door creak 1',
  themes: ['home', 'spooky'],
  description: 'a wooden door creaks slowly open',
  licence: 'CC0-1.0',
  credit: 'Door creak by Kenney (CC0)',
  page: 'https://kenney.nl/assets/rpg-audio',
  fetch: {
    github: 'storystage/backstage-assets',
    commit: 'a'.repeat(40),
    path: 'originals/kenney/creak1.ogg',
  },
  level: 'even',
};
const tune: ShelfSource = {
  name: 'fluffing-a-duck',
  kind: 'Music',
  displayName: 'Fluffing a Duck',
  themes: ['funny'],
  licence: 'CC-BY-4.0',
  credit:
    'Fluffing a Duck Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  page: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100620',
  fetch: {
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Fluffing%20a%20Duck.mp3',
    sha256: sha(original),
  },
};
const list = (...sounds: unknown[]) => ({ source: 'kenney', sounds });

describe('validateShelfList', () => {
  it('accepts complete sounds, pinned', () => {
    expect(validateShelfList(list(door, tune))).toMatchObject({ ok: true });
  });

  it('refuses each broken field, saying which', () => {
    for (const [over, why] of [
      [{ name: 'Door Creak' }, /name must be lower case/],
      [{ kind: 'Sfx' }, /kind must be Music or Effect/],
      [{ displayName: '' }, /display name/],
      [{ licence: 'CC-BY-NC-4.0' }, /licence must be one of/],
      [{ page: 'http://kenney.nl' }, /own https page/],
      [{ licence: 'public-domain' }, /must name its record/],
      [{ fetch: { url: 'https://x.org/a.mp3' } }, /fetch must be pinned/],
      [{ fetch: { github: 'a/b', commit: 'main', path: 'x.ogg' } }, /fetch must be pinned/],
      [{ trim: { start: 3, end: 2 } }, /trim must be/],
      [{ trim: { start: 1, end: 2, fadeIn: 0 } }, /trim.fadeIn must be/],
      [{ trim: { start: 1, end: 3, fadeIn: 1.5 } }, /trim.fadeIn must be/],
      [{ trim: { start: 1, end: 1.5, fadeIn: 0.5 } }, /trim.fadeIn must be/],
      [{ trim: { start: 1, end: 2, fadeOut: 0 } }, /trim.fadeOut must be/],
      [{ trim: { start: 1, end: 4, fadeOut: 1.5 } }, /trim.fadeOut must be/],
      [{ trim: { start: 1, end: 2, fadeIn: 0.5, fadeOut: 0.5 } }, /trim.fadeOut must be/],
      [{ level: 'loud' }, /level must be "even"/],
    ] as const) {
      const r = validateShelfList(list({ ...door, ...over }));
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
    const r = validateShelfList(list({ ...tune, trim: { start: 0, end: 30 } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/CC BY sound ships whole/);
    const twice = validateShelfList(list(door, door));
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.errors.join('\n')).toMatch(/same kind and name/);
  });
});

describe('encoding and records', () => {
  it('asks ffmpeg for MPEG-1 at 44.1 kHz, the kind’s bit rate, a LAME header and no tags', () => {
    const effect = encodeArgs({ ...door, trim: { start: 0.5, end: 2 } }, 'in', 'out.mp3');
    expect(effect.join(' ')).toContain('-ss 0.5 -to 2 -i in');
    expect(effect.join(' ')).toContain(
      `-af ${EVEN_LOUDNESS} -ar 44100 -c:a libmp3lame -b:a 128k -write_xing 1 -id3v2_version 0`,
    );
    const music = encodeArgs(tune, 'in', 'out.mp3').join(' ');
    expect(music).toContain('-b:a 160k');
    expect(music).not.toContain('loudnorm');
    expect(music).not.toContain('-ss');
  });

  it('fades a trimmed part in before evening it, when the trim asks', () => {
    const t = { start: 1.65, end: 288.59, fadeIn: 0.05 };
    expect(
      validateShelfList(
        list({ ...tune, licence: 'public-domain', publicDomain: 'docs/legal/x.md', trim: t }),
      ).ok,
    ).toBe(true);
    const music = encodeArgs({ ...tune, trim: t }, 'in', 'out.mp3').join(' ');
    expect(music).toContain('-ss 1.65 -to 288.59 -i in');
    expect(music).toContain('-af afade=t=in:st=0:d=0.05 -ar 44100');
    const effect = encodeArgs(
      { ...door, trim: { start: 0.5, end: 2, fadeIn: 0.1 } },
      'in',
      'out.mp3',
    );
    expect(effect.join(' ')).toContain(`-af afade=t=in:st=0:d=0.1,${EVEN_LOUDNESS} -ar`);
  });

  it('fades a trimmed part out at its end, after any fade-in and before evening it', () => {
    const t = { start: 4.6, end: 7.9, fadeIn: 0.02, fadeOut: 0.05 };
    expect(validateShelfList(list({ ...door, trim: t })).ok).toBe(true);
    const effect = encodeArgs({ ...door, trim: t }, 'in', 'out.mp3').join(' ');
    expect(effect).toContain('-ss 4.6 -to 7.9 -i in');
    expect(effect).toContain(
      `-af afade=t=in:st=0:d=0.02,afade=t=out:st=3.25:d=0.05,${EVEN_LOUDNESS} -ar`,
    );
    const bed = encodeArgs({ ...tune, trim: { start: 0, end: 90, fadeOut: 1 } }, 'in', 'o.mp3');
    expect(bed.join(' ')).toContain('-af afade=t=out:st=89:d=1 -ar');
  });

  it('fetches a committed original by its commit, and a URL as listed', () => {
    expect(soundUrl(door.fetch)).toBe(
      `https://raw.githubusercontent.com/storystage/backstage-assets/${'a'.repeat(40)}/originals/kenney/creak1.ogg`,
    );
    expect(soundUrl(tune.fetch)).toBe(
      'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Fluffing%20a%20Duck.mp3',
    );
  });

  it('credits a CC BY sound as changed, since the build re-encodes it (rule 7)', () => {
    expect(
      shelfRecord('macleod', tune, 'sounds/macleod/Music/fluffing-a-duck.mp3', 67.2, 9).credit,
    ).toBe(`${tune.credit}, changed for StoryStage`);
    expect(shelfRecord('kenney', door, 'f.mp3', 1, 9)).toEqual({
      id: 'kenney/Effect/door-creak-1',
      displayName: 'Door creak 1',
      themes: ['home', 'spooky'],
      description: 'a wooden door creaks slowly open',
      files: { sound: 'f.mp3' },
      length: 1,
      bytes: 9,
      licence: 'CC0-1.0',
      credit: 'Door creak by Kenney (CC0)',
      source: { url: 'https://kenney.nl/assets/rpg-audio' },
      origin: 'shipped',
    });
  });
});

describe('buildShelf', () => {
  let dir: string;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  const folder = async (...lists: [string, unknown][]) => {
    dir = await mkdtemp(join(tmpdir(), 'shelf-build-'));
    await writeFile(
      join(dir, 'backstage.json'),
      JSON.stringify({ manifestVersion: MANIFEST_VERSION, items: [], sounds: [] }),
    );
    await mkdir(join(dir, 'shelf'));
    for (const [name, json] of lists)
      await writeFile(join(dir, 'shelf', name), JSON.stringify(json));
  };
  const fetcher = async () => original;
  // Stands in for ffmpeg: writes a one-second MP3 where it was asked to.
  const encoder = async (args: string[]) => writeFile(args.at(-1)!, fakeMp3({ frames: 40 }));

  it('writes each sound, the manifest’s shelf and its provenance', async () => {
    await folder(
      ['kenney.json', list(door)],
      ['macleod.json', { source: 'macleod', sounds: [tune] }],
    );
    expect(await buildShelf(dir, fetcher, encoder)).toEqual({
      sounds: 2,
      music: 1,
      effects: 1,
      bytes: 2 * 41 * 417,
      kept: 0,
      made: 2,
      moved: [],
    });
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    expect(manifest.sounds.map((s: { id: string; length: number }) => [s.id, s.length])).toEqual([
      ['kenney/Effect/door-creak-1', 1],
      ['macleod/Music/fluffing-a-duck', 1],
    ]);
    expect(existsSync(join(dir, 'sounds/kenney/Effect/door-creak-1.mp3'))).toBe(true);
    const provenance = JSON.parse(await readFile(join(dir, 'shelf-provenance.json'), 'utf8'));
    expect(provenance['kenney/Effect/door-creak-1']).toMatchObject({
      fetched: { sha256: sha(original) },
      built: { length: 1, bytes: 41 * 417 },
      level: 'even',
    });
  });

  it('writes nothing if a sound’s file isn’t the one listed', async () => {
    await folder([
      'macleod.json',
      {
        source: 'macleod',
        sounds: [{ ...tune, fetch: { ...tune.fetch, sha256: 'b'.repeat(64) } }],
      },
    ]);
    await expect(buildShelf(dir, fetcher, encoder)).rejects.toThrow(
      /has sha256 .*, not b{64} as listed/,
    );
    expect(JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8')).sounds).toEqual([]);
    expect(existsSync(join(dir, 'sounds'))).toBe(false);
  });

  it('refuses a list that isn’t valid, naming it', async () => {
    await folder(['bad.json', list({ ...door, kind: 'Sfx' })]);
    await expect(buildShelf(dir, fetcher, encoder)).rejects.toThrow(/shelf\/bad.json is not valid/);
  });
});

// With ffmpeg installed (FFMPEG, or on the PATH), its output is measured exactly: a 1.25-second
// tone at any rate comes back as 1.25 seconds at 44.1 kHz.
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const hasFfmpeg = (() => {
  try {
    execFileSync(ffmpeg, ['-hide_banner', '-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasFfmpeg)('with ffmpeg', () => {
  it('makes an MP3 whose measured length is the source’s, to the millisecond', async () => {
    const work = await mkdtemp(join(tmpdir(), 'shelf-ffmpeg-'));
    try {
      const input = join(work, 'tone.wav');
      execFileSync(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=48000:duration=1.25',
        input,
      ]);
      const output = join(work, 'tone.mp3');
      await ffmpegEncoder(ffmpeg)(encodeArgs({ ...door, level: undefined }, input, output));
      const facts = mp3Facts(new Uint8Array(await readFile(output)));
      expect(facts).toMatchObject({ length: 1.25, sampleRate: 44100 });
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  });
});

describe('a rebuild keeps what hasn’t changed (S2: lengths stay put between releases)', () => {
  let dir: string;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('keeps an unchanged sound byte for byte, unfetched, even if ffmpeg would now make it differently', async () => {
    dir = await mkdtemp(join(tmpdir(), 'shelf-keep-'));
    await writeFile(
      join(dir, 'backstage.json'),
      JSON.stringify({ manifestVersion: MANIFEST_VERSION, items: [], sounds: [] }),
    );
    await mkdir(join(dir, 'shelf'));
    await writeFile(join(dir, 'shelf', 'kenney.json'), JSON.stringify(list(door)));
    const first = (args: string[]) => writeFile(args.at(-1)!, fakeMp3({ frames: 40 }));
    await buildShelf(dir, async () => original, first);
    const before = await readFile(join(dir, 'sounds/kenney/Effect/door-creak-1.mp3'));

    // Another ffmpeg would make it 70 ms longer; the build mustn't ask it, or fetch the file.
    let fetched = 0;
    const later = (args: string[]) => writeFile(args.at(-1)!, fakeMp3({ frames: 43 }));
    const again = await buildShelf(
      dir,
      async () => {
        fetched++;
        return original;
      },
      later,
    );
    expect(again).toMatchObject({ kept: 1, made: 0, moved: [] });
    expect(fetched).toBe(0);
    expect(await readFile(join(dir, 'sounds/kenney/Effect/door-creak-1.mp3'))).toEqual(before);
    expect(await readFile(join(dir, 'shelf-report.md'), 'utf8')).toMatch(
      /1 kept byte for byte[\s\S]*None: every sound the last build had keeps its length/,
    );

    // A changed input is made again, and its moved length is reported.
    await writeFile(
      join(dir, 'shelf', 'kenney.json'),
      JSON.stringify(list({ ...door, trim: { start: 0.1, end: 0.9 } })),
    );
    const changed = await buildShelf(dir, async () => original, later);
    expect(changed).toMatchObject({
      kept: 0,
      made: 1,
      moved: [{ id: 'kenney/Effect/door-creak-1', from: 1, to: 1.078 }],
    });
    expect(await readFile(join(dir, 'shelf-report.md'), 'utf8')).toMatch(
      /`kenney\/Effect\/door-creak-1`: 1 s → 1.078 s/,
    );

    // So is the same trim with a fade-in added (S3's review of #858).
    await writeFile(
      join(dir, 'shelf', 'kenney.json'),
      JSON.stringify(list({ ...door, trim: { start: 0.1, end: 0.9, fadeIn: 0.05 } })),
    );
    expect(await buildShelf(dir, async () => original, later)).toMatchObject({ kept: 0, made: 1 });
  });

  it('doesn’t keep a file whose bytes no longer match the record', async () => {
    dir = await mkdtemp(join(tmpdir(), 'shelf-keep-'));
    await writeFile(
      join(dir, 'backstage.json'),
      JSON.stringify({ manifestVersion: MANIFEST_VERSION, items: [], sounds: [] }),
    );
    await mkdir(join(dir, 'shelf'));
    await writeFile(join(dir, 'shelf', 'kenney.json'), JSON.stringify(list(door)));
    const encoder = (args: string[]) => writeFile(args.at(-1)!, fakeMp3({ frames: 40 }));
    await buildShelf(dir, async () => original, encoder);
    await writeFile(join(dir, 'sounds/kenney/Effect/door-creak-1.mp3'), fakeMp3({ frames: 41 }));
    expect(await buildShelf(dir, async () => original, encoder)).toMatchObject({
      kept: 0,
      made: 1,
    });
  });
});

describe('the owner\u2019s exception for longer pieces (29 Nov 2026)', () => {
  let dir: string;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  // 11 minutes: 25,266 frames of 1,152 samples, less the delay and padding.
  const long = async (args: string[]) => writeFile(args.at(-1)!, fakeMp3({ frames: 25_266 }));
  const build = async (sound: ShelfSource) => {
    // A test may make more than one.
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = await mkdtemp(join(tmpdir(), 'shelf-long-'));
    await writeFile(
      join(dir, 'backstage.json'),
      JSON.stringify({ manifestVersion: MANIFEST_VERSION, items: [], sounds: [] }),
    );
    await mkdir(join(dir, 'shelf'));
    await writeFile(
      join(dir, 'shelf', 'musopen.json'),
      JSON.stringify({ source: 'musopen', sounds: [sound] }),
    );
    return buildShelf(dir, async () => original, long);
  };
  const vltava: ShelfSource = { ...door, name: 'vltava', kind: 'Music', level: undefined };

  it('refuses a piece over 10 minutes unless its list names the exception', async () => {
    await expect(build(vltava)).rejects.toThrow(/over an import's limits .*(overLimit)/);
    await expect(build({ ...vltava, overLimit: 'the owner, 29 Nov 2026' })).resolves.toMatchObject({
      sounds: 1,
    });
    expect(validateShelfList(list({ ...vltava, overLimit: ' ' })).ok).toBe(false);
  });

  it('holds a kept piece to its limits as the list has them now (S2)', async () => {
    await build({ ...vltava, overLimit: 'the owner, 29 Nov 2026' });
    // The exception taken off: the kept 11-minute file is refused, not shipped unchecked.
    await writeFile(
      join(dir, 'shelf', 'musopen.json'),
      JSON.stringify({ source: 'musopen', sounds: [vltava] }),
    );
    await expect(buildShelf(dir, async () => original, long)).rejects.toThrow(/overLimit/);
  });
});
