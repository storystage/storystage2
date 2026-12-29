import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST_VERSION, catalogueJson, catalogueText } from '@storystage/backstage';
import { fakeMp3 } from './mp3-fake.ts';
import {
  BUNDLED,
  checkBundle,
  fetchedFor,
  servedPath,
  validateLock,
  type BackstageLock,
} from './bundle.ts';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const manifest = {
  manifestVersion: MANIFEST_VERSION,
  sounds: [] as unknown[],
  items: [
    {
      id: 'kaykit/Biped/knight',
      section: 'cast',
      class: 'Biped',
      displayName: 'Knight',
      themes: ['fantasy'],
      files: {
        model: 'models/kaykit/Biped/knight.glb',
        thumbnail: 'thumbnails/kaykit/Biped/knight.webp',
      },
      joints: ['hips'],
      defaultSize: { height: 1.8 },
      budget: { triangles: 100, textureMaxPx: 0 },
      licence: 'CC0-1.0',
      credit: 'Knight by Kay Lousberg, KayKit (CC0)',
      source: { url: 'https://example.org' },
      origin: 'shipped',
      sketches: [{ facing: 'front', file: 'sketches/kaykit/Biped/knight/front.svg' }],
    },
  ],
};

let dir: string;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** A fetched folder and its lock, as `pnpm backstage:fetch` leaves them. */
async function bundle(): Promise<BackstageLock> {
  // A test may make more than one.
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = await mkdtemp(join(tmpdir(), 'backstage-bundle-'));
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  const catalogue = catalogueText(manifest as never);
  const files: Record<string, string> = {
    'backstage.json': text,
    'prompter-catalogue.txt': catalogue,
    'models/kaykit/Biped/knight.glb': 'glTF',
    'thumbnails/kaykit/Biped/knight.webp': 'RIFF',
    'sketches/kaykit/Biped/knight/front.svg': '<svg/>',
  };
  for (const [name, body] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), body);
  }
  return {
    repository: 'storystage/backstage-assets',
    commit: 'a'.repeat(40),
    manifestVersion: MANIFEST_VERSION,
    manifestSha256: sha(text),
    catalogueSha256: sha(catalogue),
  };
}

describe("servedPath (the apps' backstage protocol, S8)", () => {
  it('serves plain relative paths inside the Backstage, as is_served does', () => {
    for (const p of [
      'backstage.json',
      'models/kaykit/Biped/knight.glb',
      'thumbnails/osa_Biped_teddy.webp',
      'sketches/p01/front.svg',
      'prompter-catalogue.txt',
    ])
      expect(servedPath(p), p).toBe(true);
  });

  it('serves nothing that could leave it, or that the apps would refuse', () => {
    for (const p of [
      '',
      '/backstage.json',
      '../x',
      'models/../../x',
      'a//b',
      '.hidden',
      'models/.git/config',
      '%2e%2e/x',
      'a\b',
      'a b.glb',
      'C:/x',
      'models/x.glb?y',
      'models/(x).glb',
      'x'.repeat(256),
    ])
      expect(servedPath(p), p).toBe(false);
  });
});

describe('checkBundle', () => {
  it('passes a folder that matches its lock', async () => {
    const lock = await bundle();
    expect(await checkBundle(dir, lock)).toEqual([]);
  });

  // Spec 17, section 4b: from the first build that writes it, the lock pins the JSON too.
  describe("the Prompter's JSON (prompter-catalogue.json)", () => {
    const withJson = async (body = catalogueJson(manifest as never)) => {
      const lock = await bundle();
      await writeFile(join(dir, 'prompter-catalogue.json'), body);
      return { ...lock, catalogueJsonSha256: sha(body) };
    };

    it('passes when it matches its hash and the manifest', async () => {
      const lock = await withJson();
      expect(await checkBundle(dir, lock)).toEqual([]);
    });

    it('is fetched only when the lock pins it', async () => {
      const lock = await bundle();
      expect(fetchedFor(lock)).toEqual(BUNDLED);
      expect(fetchedFor({ ...lock, catalogueJsonSha256: 'd'.repeat(64) })).toEqual([
        ...BUNDLED,
        'prompter-catalogue.json',
      ]);
    });

    it('refuses it missing, changed or stale', async () => {
      const lock = await withJson();
      expect(await checkBundle(dir, { ...lock, catalogueJsonSha256: 'e'.repeat(64) })).toEqual([
        "prompter-catalogue.json doesn't match the SHA-256 in backstage.lock.json.",
      ]);
      const stale = await withJson('{}\n');
      expect(await checkBundle(dir, stale)).toEqual([
        "prompter-catalogue.json isn't what this code makes of backstage.json. Rebuild the assets with this code, then update the lock.",
      ]);
      await rm(join(dir, 'prompter-catalogue.json'));
      expect(await checkBundle(dir, stale)).toEqual(['prompter-catalogue.json is missing.']);
    });

    it('refuses a lock whose JSON hash is not a SHA-256', async () => {
      const lock = await bundle();
      expect(validateLock({ ...lock, catalogueJsonSha256: 'nope' })).toEqual([
        'catalogueJsonSha256 must be a SHA-256.',
      ]);
    });
  });

  it('refuses files that differ from the pinned hashes', async () => {
    const lock = await bundle();
    const problems = await checkBundle(dir, {
      ...lock,
      manifestSha256: 'b'.repeat(64),
      catalogueSha256: 'c'.repeat(64),
    });
    expect(problems.join('\n')).toMatch(/backstage\.json doesn't match/);
    expect(problems.join('\n')).toMatch(/prompter-catalogue\.txt doesn't match/);
  });

  it('refuses a folder missing a model, thumbnail or sketch', async () => {
    const lock = await bundle();
    await rm(join(dir, 'thumbnails'), { recursive: true });
    await rm(join(dir, 'sketches'), { recursive: true });
    const problems = await checkBundle(dir, lock);
    expect(problems).toEqual([
      'kaykit/Biped/knight: thumbnails/kaykit/Biped/knight.webp is missing.',
      'kaykit/Biped/knight: sketches/kaykit/Biped/knight/front.svg is missing.',
    ]);
  });

  it("refuses a Prompter catalogue that isn't what this code makes of the manifest", async () => {
    const lock = await bundle();
    const stale = 'An old catalogue\n';
    await writeFile(join(dir, 'prompter-catalogue.txt'), stale);
    const problems = await checkBundle(dir, { ...lock, catalogueSha256: sha(stale) });
    expect(problems).toEqual([
      "prompter-catalogue.txt isn't what this code makes of backstage.json. Rebuild the assets with this code, then update the lock.",
    ]);
  });

  it('refuses a lock pinning another manifest version', async () => {
    const lock = await bundle();
    const problems = await checkBundle(dir, { ...lock, manifestVersion: '2.0.0' });
    expect(problems.join('\n')).toMatch(/pins manifest 2\.0\.0/);
  });
});

describe('backstage.lock.json', () => {
  it('is valid and pins the manifest version this code reads', () => {
    const lock = JSON.parse(
      readFileSync(fileURLToPath(new URL('../../../backstage.lock.json', import.meta.url)), 'utf8'),
    );
    expect(validateLock(lock)).toEqual([]);
    expect(lock.manifestVersion).toBe(MANIFEST_VERSION);
  });
});

describe('the sound shelf in a bundle (manifest 2.5.0)', () => {
  const rain = {
    id: 'freesound/Effect/rain',
    displayName: 'Rain',
    themes: ['weather'],
    files: { sound: 'sounds/freesound/Effect/rain.mp3' },
    length: 1,
    bytes: 4,
    licence: 'CC0-1.0',
    credit: 'Rain by orb1t (CC0)',
    source: { url: 'https://freesound.org/s/723703/' },
    origin: 'shipped',
  };
  afterEach(() => {
    manifest.sounds = [];
  });

  it("fetches the sounds folder only when the lock counts some, as a build with none hasn't got one", async () => {
    const lock = await bundle();
    expect(fetchedFor(lock)).not.toContain('sounds');
    expect(fetchedFor({ ...lock, sounds: 0 })).not.toContain('sounds');
    expect(fetchedFor({ ...lock, sounds: 2 })).toEqual([...BUNDLED, 'sounds']);
    expect(validateLock({ ...lock, sounds: -1 }).join('\n')).toMatch(
      /sounds must be a whole number/,
    );
  });

  it("checks each sound's file is there, and the lock's count", async () => {
    manifest.sounds = [rain];
    const lock = await bundle();
    expect(await checkBundle(dir, { ...lock, sounds: 1 })).toEqual([
      'freesound/Effect/rain: sounds/freesound/Effect/rain.mp3 is missing.',
    ]);
    await mkdir(join(dir, 'sounds/freesound/Effect'), { recursive: true });
    await writeFile(join(dir, 'sounds/freesound/Effect/rain.mp3'), fakeMp3({ frames: 40 }));
    expect(await checkBundle(dir, { ...lock, sounds: 1 })).toEqual([]);
    expect(await checkBundle(dir, lock)).toEqual([
      "backstage.json's shelf has 1 sounds, but backstage.lock.json says 0.",
    ]);
  });
});

describe('each shelf MP3 measured (S2 and S3: gapless only with its tag)', () => {
  const tick = {
    id: 'kenney/Effect/tick',
    displayName: 'Tick',
    themes: [],
    files: { sound: 'sounds/kenney/Effect/tick.mp3' },
    length: 1,
    bytes: 4,
    licence: 'CC0-1.0',
    credit: 'Tick by Kenney (CC0)',
    source: { url: 'https://kenney.nl/assets/ui-audio' },
    origin: 'shipped',
  };
  afterEach(() => {
    manifest.sounds = [];
  });

  it('refuses a file without its LAME header, and one whose length isn’t the manifest’s', async () => {
    manifest.sounds = [tick];
    const lock = { ...(await bundle()), sounds: 1 };
    await mkdir(join(dir, 'sounds/kenney/Effect'), { recursive: true });
    const untagged = fakeMp3({ frames: 40 });
    untagged[21] = 0; // "Info" spoilt
    await writeFile(join(dir, 'sounds/kenney/Effect/tick.mp3'), untagged);
    expect((await checkBundle(dir, lock)).join('\n')).toMatch(
      /tick.mp3 can't be measured: No Xing\/Info frame/,
    );
    await writeFile(join(dir, 'sounds/kenney/Effect/tick.mp3'), fakeMp3({ frames: 80 }));
    expect((await checkBundle(dir, lock)).join('\n')).toMatch(
      /lasts 2.045 s, but backstage.json says 1/,
    );
  });
});
