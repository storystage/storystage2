import { beforeEach, describe, expect, it } from 'vitest';
import {
  BackstageError,
  backstageFrom,
  combineBackstages,
  forgetOpenedBackstages,
  openBackstage,
} from './loader.ts';
import { MANIFEST_VERSION, type BackstageItem, type BackstageManifest } from './manifest.ts';

const item = (id: string, over: Record<string, unknown> = {}): BackstageItem =>
  ({
    id,
    section: 'cast',
    class: 'Biped',
    displayName: id.split('/').pop(),
    themes: [],
    files: { model: `models/${id}.glb`, thumbnail: `thumbnails/${id}.webp` },
    joints: ['hips', 'head'],
    defaultSize: { height: 1.6 },
    budget: { triangles: 100, textureMaxPx: 0 },
    licence: 'CC0-1.0',
    credit: `${id} (CC0)`,
    source: { url: 'https://example.org' },
    origin: 'shipped',
    sketches: [],
    ...over,
  }) as unknown as BackstageItem;

const manifest = (...items: BackstageItem[]): BackstageManifest => ({
  manifestVersion: MANIFEST_VERSION,
  items,
  sounds: [],
});

const shipped = manifest(
  item('kaykit/Biped/knight'),
  item('osa/Biped/rose', {
    files: { model: 'models/osa/Biped/rose.vrm', thumbnail: 'thumbnails/osa/Biped/rose.webp' },
    vrm: '0',
  }),
  item('kaykit/Prop/mug', { section: 'props', class: 'Prop', joints: 'prop-only' }),
);

/** A fake `fetch` over a map of addresses, counting what it is asked for. */
function fakeFetch(files: Record<string, string>) {
  const asked: string[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    const body = files[url];
    return body === undefined
      ? new Response('', { status: 404 })
      : new Response(body, { status: 200 });
  };
  return { fetch: fetch as typeof globalThis.fetch, asked };
}

beforeEach(() => forgetOpenedBackstages());

describe('backstageFrom', () => {
  const backstage = backstageFrom(shipped, 'https://app.storystage.org/backstage/');

  it("gives the stage a model's address and joints, as its ModelSource wants", () => {
    expect(backstage.find('kaykit/Biped/knight' as never)).toEqual({
      url: 'https://app.storystage.org/backstage/models/kaykit/Biped/knight.glb',
      joints: ['hips', 'head'],
    });
    expect(backstage.find('kaykit/Prop/mug' as never)?.joints).toBe('prop-only');
    expect(backstage.find('nobody/Biped/ghost' as never)).toBeNull();
  });

  it('says which VRM avatars face -Z, so the stage turns them', () => {
    expect(backstage.find('osa/Biped/rose' as never)).toMatchObject({
      url: 'https://app.storystage.org/backstage/models/osa/Biped/rose.vrm',
      vrm: '0',
    });
  });

  // Manifest 2.4.0 (owner, 20 Nov 2026; S3's ask): the stage hops the frog.
  it('passes on a gait, so the stage knows the frog hops', () => {
    const frog = item('sketchfab/Quadruped/frog', {
      class: 'Quadruped',
      joints: 'prop-only',
      gait: 'hop',
    });
    const b = backstageFrom(manifest(frog), 'https://app.storystage.org/backstage/');
    expect(b.find('sketchfab/Quadruped/frog' as never)?.gait).toBe('hop');
    expect('gait' in backstage.find('kaykit/Biped/knight' as never)!).toBe(false);
  });

  // Spec 21, section 5: for the stage, and for the values the studio shows (S5).
  it('passes on what a light gives out', () => {
    const light = { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 12, coneDegrees: 40 };
    const b = backstageFrom(
      manifest(
        item('storystage/Light/spotlight', {
          class: 'Light',
          section: 'props',
          joints: 'prop-only',
          light: light as BackstageItem['light'],
        }),
      ),
      'https://app.storystage.org/backstage/',
    );
    expect(b.find('storystage/Light/spotlight' as never)?.light).toEqual(light);
    expect('light' in backstage.find('kaykit/Biped/knight' as never)!).toBe(false);
  });

  // The owner, 22 Dec 2026; decision 0093.
  it('passes on a door frame’s solid parts, so people walk between them', () => {
    const solid = [{ min: { x: 0, y: 0, z: 0 }, max: { x: 0.1, y: 2, z: 0.1 } }];
    const b = backstageFrom(
      manifest(item('storystage/Prop/frame', { class: 'Prop', joints: 'prop-only', solid })),
      'backstage',
    );
    expect(b.find('storystage/Prop/frame' as never)?.solid).toEqual(solid);
    expect('solid' in backstage.find('kaykit/Biped/knight' as never)!).toBe(false);
  });

  it('passes on that an item glows, so the stage glows it and nothing else', () => {
    const b = backstageFrom(
      manifest(item('solar-system/Prop/sun', { class: 'Prop', joints: 'prop-only', glows: true })),
      'https://app.storystage.org/backstage/',
    );
    expect(b.find('solar-system/Prop/sun' as never)?.glows).toBe(true);
    expect('glows' in backstage.find('kaykit/Biped/knight' as never)!).toBe(false);
  });

  it('gives thumbnails, items, credits and the Prompter catalogue from the same manifest', () => {
    expect(backstage.thumbnail('kaykit/Prop/mug' as never)).toBe(
      'https://app.storystage.org/backstage/thumbnails/kaykit/Prop/mug.webp',
    );
    expect(backstage.thumbnail('nobody/Biped/ghost' as never)).toBeNull();
    expect(backstage.item('kaykit/Prop/mug' as never)?.section).toBe('props');
    expect(backstage.items).toHaveLength(3);
    expect(backstage.credits().map((s) => s.title)).toEqual(['Cast', 'Props']);
    expect(backstage.catalogue()).toContain('kaykit/Biped/knight: knight');
  });

  it("gives a model's own sketch, standing in that facing when it wasn't drawn in the pose (WP10.9)", () => {
    const knight = item('kaykit/Biped/knight', {
      sketches: [
        { facing: 'front', file: 'sketches/kaykit/Biped/knight/front.svg' },
        { facing: 'side', file: 'sketches/kaykit/Biped/knight/side.svg' },
        { facing: 'front', pose: 'walk', file: 'sketches/kaykit/Biped/knight/front-walk.svg' },
      ],
    });
    const b = backstageFrom(manifest(knight), 'backstage');
    const id = knight.id;
    expect(b.sketch(id, 'front')).toBe('backstage/sketches/kaykit/Biped/knight/front.svg');
    expect(b.sketch(id, 'front', null)).toBe('backstage/sketches/kaykit/Biped/knight/front.svg');
    expect(b.sketch(id, 'front', 'walk')).toBe(
      'backstage/sketches/kaykit/Biped/knight/front-walk.svg',
    );
    // Not drawn sitting from the side: standing, from the side.
    expect(b.sketch(id, 'side', 'sit')).toBe('backstage/sketches/kaykit/Biped/knight/side.svg');
    // No sketch from the back at all, and no such model.
    expect(b.sketch(id, 'back')).toBeNull();
    expect(b.sketch(id, 'back', 'walk')).toBeNull();
    expect(b.sketch('nobody/Biped/ghost' as never, 'front')).toBeNull();
  });

  it('joins addresses with or without a slash, and keeps odd characters safe', () => {
    const plain = backstageFrom(manifest(item('a/Biped/b c')), 'backstage');
    expect(plain.find('a/Biped/b c' as never)?.url).toBe('backstage/models/a/Biped/b%20c.glb');
    const slashes = backstageFrom(manifest(item('a/Biped/b')), 'backstage///');
    expect(slashes.find('a/Biped/b' as never)?.url).toBe('backstage/models/a/Biped/b.glb');
  });

  it('trims a folder in linear time, however many slashes it has (CodeQL)', () => {
    const start = performance.now();
    const odd = backstageFrom(manifest(item('a/Biped/b')), `${'/'.repeat(200_000)}x`);
    expect(odd.find('a/Biped/b' as never)?.url).toMatch(/x\/models\/a\/Biped\/b\.glb$/);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('refuses a manifest that is not valid, saying so in plain words', () => {
    expect(() => backstageFrom({ manifestVersion: '1.0.0', items: [] } as never, 'x')).toThrow(
      BackstageError,
    );
  });
});

describe('openBackstage', () => {
  const folder = 'https://app.storystage.org/backstage';

  it('reads and checks backstage.json from the folder', async () => {
    const { fetch } = fakeFetch({ [`${folder}/backstage.json`]: JSON.stringify(shipped) });
    const backstage = await openBackstage(folder, { fetch });
    expect(backstage.items).toHaveLength(3);
  });

  it('reads it once in a session, however many times it is opened', async () => {
    const { fetch, asked } = fakeFetch({ [`${folder}/backstage.json`]: JSON.stringify(shipped) });
    const [a, b] = await Promise.all([
      openBackstage(folder, { fetch }),
      openBackstage(`${folder}/`, { fetch }),
    ]);
    expect(a).toBe(b);
    await openBackstage(folder, { fetch });
    expect(asked).toHaveLength(1);
  });

  it('says plainly when it is missing, damaged or out of date, and tries again next time', async () => {
    const missing = fakeFetch({});
    await expect(openBackstage(folder, { fetch: missing.fetch })).rejects.toMatchObject({
      code: 'missing',
    });
    const damaged = fakeFetch({ [`${folder}/backstage.json`]: '{ not json' });
    await expect(openBackstage(folder, { fetch: damaged.fetch })).rejects.toMatchObject({
      code: 'damaged',
    });
    const old = fakeFetch({
      [`${folder}/backstage.json`]: JSON.stringify({ ...shipped, manifestVersion: '2.0.0' }),
    });
    const error = await openBackstage(folder, { fetch: old.fetch }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'damaged' });
    expect((error as BackstageError).message).toMatch(/^Backstage/);
    expect((error as BackstageError).details.join('\n')).toMatch(/manifestVersion/);
    // A failure isn't remembered: the next open tries again.
    const good = fakeFetch({ [`${folder}/backstage.json`]: JSON.stringify(shipped) });
    expect((await openBackstage(folder, { fetch: good.fetch })).items).toHaveLength(3);
  });
});

describe('combineBackstages', () => {
  const classes = backstageFrom(
    manifest(
      item('class/Biped/robot', { origin: 'imported', credit: 'Robot by Sam' }),
      item('kaykit/Biped/knight', { origin: 'imported', credit: 'Not the real knight' }),
    ),
    'production/models/class',
  );
  const both = combineBackstages(backstageFrom(shipped, 'backstage'), classes);

  it("finds a model in the shipped Backstage first, then the class's", () => {
    expect(both.find('class/Biped/robot' as never)?.url).toBe(
      'production/models/class/models/class/Biped/robot.glb',
    );
    expect(both.find('kaykit/Biped/knight' as never)?.url).toBe(
      'backstage/models/kaykit/Biped/knight.glb',
    );
    expect(both.thumbnail('class/Biped/robot' as never)).toMatch(/^production\//);
  });

  it('asks the Backstage that owns the id for its sketch', () => {
    const drawn = { sketches: [{ facing: 'front', file: 'sketches/front.svg' }] };
    const shippedOne = backstageFrom(manifest(item('kaykit/Biped/knight', drawn)), 'backstage');
    const classOne = backstageFrom(
      manifest(item('class/Biped/robot', { ...drawn, origin: 'imported' })),
      'production',
    );
    const combined = combineBackstages(shippedOne, classOne);
    expect(combined.sketch('kaykit/Biped/knight' as never, 'front')).toBe(
      'backstage/sketches/front.svg',
    );
    expect(combined.sketch('class/Biped/robot' as never, 'front')).toBe(
      'production/sketches/front.svg',
    );
    expect(combined.sketch('nobody/Biped/ghost' as never, 'front')).toBeNull();
  });

  it('lists each id once, the first Backstage winning', () => {
    expect(both.items.map((i) => i.id)).toEqual([
      'kaykit/Biped/knight',
      'osa/Biped/rose',
      'kaykit/Prop/mug',
      'class/Biped/robot',
    ]);
    expect(both.item('kaykit/Biped/knight' as never)?.credit).toBe('kaykit/Biped/knight (CC0)');
  });

  it("keeps imported models out of the Prompter's catalogue, but credits them", () => {
    expect(both.catalogue()).not.toContain('robot');
    expect(both.credits()[0]!.lines.map((l) => l.text)).toContain('Robot by Sam');
  });
});

describe('the sound shelf (manifest 2.5.0; spec 17 section 2b)', () => {
  const rain = {
    id: 'freesound/Effect/rain',
    displayName: 'Rain',
    themes: ['weather'],
    files: { sound: 'sounds/freesound/Effect/rain.mp3' },
    length: 27.941,
    bytes: 447_000,
    licence: 'CC0-1.0',
    credit: 'Rain by orb1t (CC0)',
    source: { url: 'https://freesound.org/s/723703/' },
    origin: 'shipped',
  } as const;

  it("gives a shelf sound's file and length, and null for one it hasn't got", () => {
    const b = backstageFrom({ ...manifest(), sounds: [rain] }, '/backstage/');
    expect(b.sounds).toEqual([rain]);
    expect(b.sound('freesound/Effect/rain')).toEqual({
      url: '/backstage/sounds/freesound/Effect/rain.mp3',
      length: 27.941,
    });
    expect(b.sound('freesound/Effect/thunder')).toBeNull();
  });

  it('answers sounds through a combination, the first Backstage that has each', () => {
    const shipped = backstageFrom({ ...manifest(), sounds: [rain] }, '/backstage');
    const other = backstageFrom({ ...manifest(), sounds: [{ ...rain, length: 3 }] }, '/elsewhere');
    const both = combineBackstages(shipped, other);
    expect(both.sounds).toEqual([rain]);
    expect(both.sound('freesound/Effect/rain')?.url).toBe(
      '/backstage/sounds/freesound/Effect/rain.mp3',
    );
    expect(both.sound('freesound/Effect/thunder')).toBeNull();
  });
});

describe('the shelf on the About screen (rule 7)', () => {
  it('gives the shelf sounds’ credits, and none for a class’s Backstage', () => {
    const tick = {
      id: 'kenney/Effect/tick',
      displayName: 'Tick',
      themes: [],
      files: { sound: 'sounds/kenney/Effect/tick.mp3' },
      length: 0.2,
      bytes: 3200,
      licence: 'CC0-1.0',
      credit: 'Tick by Kenney (CC0)',
      source: { url: 'https://kenney.nl/assets/interface-sounds' },
      origin: 'shipped',
    } as const;
    const b = backstageFrom({ ...manifest(), sounds: [tick] }, '/b');
    expect(b.soundCredits()).toEqual([
      {
        kind: 'Effect',
        title: 'Sound effects',
        lines: [
          {
            id: 'kenney/Effect/tick',
            text: 'Tick by Kenney (CC0)',
            source: 'https://kenney.nl/assets/interface-sounds',
          },
        ],
      },
    ]);
    expect(combineBackstages(b).soundCredits()).toEqual(b.soundCredits());
  });
});
