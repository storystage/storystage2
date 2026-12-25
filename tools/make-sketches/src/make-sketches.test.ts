import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MANIFEST_VERSION, validateManifest } from '@storystage/backstage';
import { box, figure, glbFromMesh } from '@storystage/sketches/testing';
import { DRAWS_WITH } from './draw.ts';
import { makeSketches } from './make-sketches.ts';

const item = (id: string, section: string, cls: string, displayName: string, model: string) => ({
  id,
  section,
  class: cls,
  displayName,
  themes: [],
  files: { model, thumbnail: `thumbs/${id}.webp` },
  joints: 'prop-only',
  defaultSize: { height: 1 },
  budget: { triangles: 12, textureMaxPx: 0 },
  licence: 'CC0-1.0',
  credit: `${displayName} by a tester (CC0)`,
  source: { url: 'https://example.org/model' },
  origin: 'shipped',
  sketches: [],
});

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'make-sketches-'));
  await mkdir(join(dir, 'models'));
  await writeFile(join(dir, 'models/robot.glb'), await glbFromMesh(figure()));
  await writeFile(join(dir, 'models/crate.glb'), await glbFromMesh(box([0, 0, 0], [1, 1, 1])));
  await writeFile(
    join(dir, 'models/sign.glb'),
    await glbFromMesh(box([-0.5, 0, 0], [0.5, 1, 0.005])),
  );
  await writeFile(
    join(dir, 'backstage.json'),
    JSON.stringify({
      manifestVersion: MANIFEST_VERSION,
      sounds: [],
      items: [
        item('test/Biped/robot', 'cast', 'Biped', 'Robot', 'models/robot.glb'),
        item('test/Prop/crate', 'props', 'Prop', 'Crate', 'models/crate.glb'),
        item('test/Prop/sign', 'props', 'Billboard', 'Sign', 'models/sign.glb'),
        item('test/Ground/forest', 'backdrops', 'Ground', 'Forest floor', 'models/none.glb'),
      ],
    }),
  );
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('makeSketches', () => {
  it('draws every sketch, records them in the manifest and lists what to touch up', async () => {
    const report = await makeSketches(dir);
    expect(report.written).toBe(16 + 4 + 4 + 1);
    expect(report.unposed).toEqual([]);
    // The sign is a sliver from the side and the back is fine.
    expect(report.flagged.map((f) => f.file)).toEqual(['sketches/test/Prop/sign/side.svg']);

    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    expect(validateManifest(manifest).ok).toBe(true);
    const robot = manifest.items[0];
    expect(robot.sketches).toHaveLength(16);
    expect(robot.sketches).toContainEqual({
      facing: 'side',
      pose: 'walk',
      file: 'sketches/test/Biped/robot/side-walk.svg',
    });
    expect(robot.sketches[0]).toEqual({
      facing: 'front',
      file: 'sketches/test/Biped/robot/front.svg',
    });

    const svg = await readFile(join(dir, 'sketches/test/Biped/robot/side-walk.svg'), 'utf8');
    expect(svg).toContain('data-backstage-id="test/Biped/robot"');
    expect(svg).toContain('<title>Robot, side, walking</title>');
    const forest = await readFile(join(dir, 'sketches/test/Ground/forest/backdrop.svg'), 'utf8');
    expect(forest).toContain('data-sketch-id="backdrop/trees"');
    expect(forest).toContain('data-backstage-id="test/Ground/forest"');

    const list = await readFile(join(dir, 'sketches/touch-up.md'), 'utf8');
    expect(list).toContain('`sketches/test/Prop/sign/side.svg`');
    expect(list).toMatch(/hard to see/);
  });

  it('uses hand-drawn replacements named in touch-up.json', async () => {
    await writeFile(join(dir, 'sketches/sign-side.svg'), '<svg data-hand="yes"></svg>');
    await writeFile(
      join(dir, 'sketches/touch-up.json'),
      JSON.stringify({
        overrides: { 'sketches/test/Prop/sign/side.svg': 'sketches/sign-side.svg' },
        backdrops: { 'test/Ground/forest': 'backdrop/hills' },
      }),
    );
    const report = await makeSketches(dir);
    expect(report.flagged).toEqual([]);
    expect(report.overridden).toEqual([
      'sketches/test/Prop/sign/side.svg',
      'sketches/test/Ground/forest/backdrop.svg',
    ]);
    expect(await readFile(join(dir, 'sketches/test/Prop/sign/side.svg'), 'utf8')).toContain(
      'data-hand="yes"',
    );
    expect(await readFile(join(dir, 'sketches/test/Ground/forest/backdrop.svg'), 'utf8')).toContain(
      'backdrop/hills',
    );
  });

  it('draws named sketches simplified, and stops listing those looked at and kept', async () => {
    await writeFile(
      join(dir, 'sketches/touch-up.json'),
      JSON.stringify({
        simplified: ['sketches/test/Biped/robot/front.svg'],
        kept: ['sketches/test/Prop/sign/side.svg'],
      }),
    );
    const report = await makeSketches(dir);
    expect(report.flagged).toEqual([]);
    expect(report.simplified).toEqual(['sketches/test/Biped/robot/front.svg']);
    expect(report.kept).toEqual(['sketches/test/Prop/sign/side.svg']);
    const drawn = await readFile(join(dir, 'sketches/test/Biped/robot/front.svg'), 'utf8');
    expect(drawn).toContain('data-facing="front"');
    const list = await readFile(join(dir, 'sketches/touch-up.md'), 'utf8');
    expect(list).toContain('## Drawn simplified\n\n- `sketches/test/Biped/robot/front.svg`');
    expect(list).toContain('## Looked at and kept\n\n- `sketches/test/Prop/sign/side.svg`');
    expect(list).toContain('Nothing: every sketch passed the checks.');
  });

  it('refuses a touch-up.json naming a sketch there is none of', async () => {
    await writeFile(
      join(dir, 'sketches/touch-up.json'),
      JSON.stringify({ kept: ['sketches/test/Prop/crate/upside-down.svg'] }),
    );
    await expect(makeSketches(dir, { write: false })).rejects.toThrow(/no such sketch/);
    await rm(join(dir, 'sketches/touch-up.json'));
  });

  it('writes nothing on a dry run', async () => {
    const before = await readFile(join(dir, 'backstage.json'), 'utf8');
    await rm(join(dir, 'sketches/test/Prop/crate'), { recursive: true });
    const report = await makeSketches(dir, { write: false });
    expect(report.written).toBe(25);
    expect(existsSync(join(dir, 'sketches/test/Prop/crate/front.svg'))).toBe(false);
    expect(await readFile(join(dir, 'backstage.json'), 'utf8')).toBe(before);
  });

  it('refuses a manifest that does not validate', async () => {
    const bad = await mkdtemp(join(tmpdir(), 'make-sketches-bad-'));
    await writeFile(
      join(bad, 'backstage.json'),
      JSON.stringify({ manifestVersion: '0', items: [] }),
    );
    await expect(makeSketches(bad)).rejects.toThrow(/not valid/);
    await rm(bad, { recursive: true, force: true });
  });
});

// The owner, 25 Dec 2026: a build that changed three models drew all 1,612 again.
describe('makeSketches with a memory', () => {
  const crate = 'sketches/test/Prop/crate/front.svg';
  const at = (f: string) => join(dir, f);
  const run = () => makeSketches(dir, { memory: at('drawn.json') });

  it('draws nothing twice, and reports the same', async () => {
    const first = await run();
    expect(first.drawn).toBe(3);
    const list = await readFile(at('sketches/touch-up.md'), 'utf8');
    const manifest = await readFile(at('backstage.json'), 'utf8');
    const again = await run();
    expect(again).toEqual({ ...first, drawn: 0 });
    expect(await readFile(at('sketches/touch-up.md'), 'utf8')).toBe(list);
    expect(await readFile(at('backstage.json'), 'utf8')).toBe(manifest);
  });

  it('draws again a model that changed, a new name, and a drawing that is gone or altered', async () => {
    const svg = await readFile(at(crate), 'utf8');
    await rm(at(crate));
    expect((await run()).drawn).toBe(1);
    expect(await readFile(at(crate), 'utf8')).toBe(svg);

    await writeFile(at(crate), '<svg></svg>');
    expect((await run()).drawn).toBe(1);
    expect(await readFile(at(crate), 'utf8')).toBe(svg);

    // Git writes a file with Windows' line endings: the drawing is the same.
    await writeFile(at(crate), svg.replaceAll('\n', '\r\n'));
    expect((await run()).drawn).toBe(0);

    await writeFile(at('models/crate.glb'), await glbFromMesh(box([0, 0, 0], [1, 2, 1])));
    expect((await run()).drawn).toBe(1);
    expect(await readFile(at(crate), 'utf8')).not.toBe(svg);

    const manifest = JSON.parse(await readFile(at('backstage.json'), 'utf8'));
    manifest.items[1].displayName = 'Big box';
    await writeFile(at('backstage.json'), JSON.stringify(manifest));
    expect((await run()).drawn).toBe(1);
    expect(await readFile(at(crate), 'utf8')).toContain('Big box, front');
  });

  it('draws one again when it becomes simplified, or is no longer drawn by hand', async () => {
    const touchUp = (x: object) => writeFile(at('sketches/touch-up.json'), JSON.stringify(x));
    await touchUp({ simplified: ['sketches/test/Biped/robot/front.svg'] });
    expect((await run()).drawn).toBe(1);
    await writeFile(at('sketches/hand.svg'), '<svg data-hand="yes"></svg>');
    await touchUp({ overrides: { [crate]: 'sketches/hand.svg' } });
    await run();
    expect(await readFile(at(crate), 'utf8')).toContain('data-hand');
    await rm(at('sketches/touch-up.json'));
    await run();
    expect(await readFile(at(crate), 'utf8')).not.toContain('data-hand');
  });

  it('draws the same on several threads, and everything if its memory is spoilt', async () => {
    const svg = await readFile(at(crate), 'utf8');
    await writeFile(at('drawn.json'), '[["cut sho');
    const report = await makeSketches(dir, { memory: at('drawn.json'), threads: 3 });
    expect(report.drawn).toBe(3);
    expect(await readFile(at(crate), 'utf8')).toBe(svg);
    expect((await run()).drawn).toBe(0);
  });

  it('says which model a thread could not draw', async () => {
    await writeFile(at('models/sign.glb'), 'not a model');
    await expect(makeSketches(dir, { threads: 2 })).rejects.toThrow(/test\/Prop\/sign/);
  });

  // Otherwise a change there would leave old drawings in place.
  it('knows all of @storystage/backstage that a drawing depends on', async () => {
    const root = join(import.meta.dirname, '../../../packages');
    const names = new Set<string>();
    for (const f of await readdir(join(root, 'sketches/src'))) {
      if (f.endsWith('.test.ts') || f === 'testing.ts') continue;
      const text = await readFile(join(root, 'sketches/src', f), 'utf8');
      for (const [, type, list] of text.matchAll(
        /import (type )?\{([^}]*)\} from '@storystage\/backstage[^']*'/g,
      ))
        if (!type)
          for (const n of list!.split(','))
            if (n.trim() && !n.trim().startsWith('type ')) names.add(n.trim());
    }
    const known = await Promise.all(
      DRAWS_WITH.map((f) => readFile(join(root, 'backstage/src', f), 'utf8')),
    );
    // FACINGS is the four directions, which name the files themselves.
    for (const n of names)
      expect(
        n === 'FACINGS' || known.some((t) => new RegExp(`export (function|const) ${n}\\b`).test(t)),
        n,
      ).toBe(true);
    expect(names.size).toBeGreaterThan(1);
  });
});
