import type { ImportTools } from '@storystage/backstage-import';
import { aliceModel, aliceModelEntries } from '@storystage/backstage-import/testing';
import { openProduction, saveProduction } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { importAlicePlayerWorld, type A3wImportOptions } from './import-a3w.ts';
import { addAliceSounds } from './sounds.ts';
import {
  modelClass,
  playerArchive,
  resourceClass,
  silentWav,
  smallPlayerWorld,
  type PlayerWorld,
} from './testing-a3w.ts';

const tools: ImportTools = {
  encodeTexture: async (image) => image,
  encodeThumbnail: async () => ({ bytes: new Uint8Array([1]), mimeType: 'image/webp' }),
};
async function opened(bytes: Uint8Array, options: Partial<A3wImportOptions> = {}) {
  const r = await importAlicePlayerWorld(bytes, { tools, fileName: 'small.a3w', ...options });
  if (!r.ok) throw new Error(r.problem.message);
  return r;
}
/** Each object's name and model. */
const cast = (r: Awaited<ReturnType<typeof opened>>) => {
  const { objects } = r.production.scenes[0]!.setup;
  return Object.fromEntries(objects.map((o) => [o.id, o.model]));
};
/** One prop of the world's own class, with these variants of its model. */
async function prop(name: string, more: Partial<Parameters<typeof aliceModel>[0]> = {}) {
  const model = { name, parentClass: 'Prop', ...more };
  const variants = model.variants ?? ['DEFAULT'];
  return {
    scene: {
      fields: variants
        .map((v, i) => `  ${name} u_it${i} <- new ${name}(resource: ${name}Resource.${v});`)
        .join('\n'),
      setUp: variants.map((_, i) => `    this.u_it${i}.setVehicle(vehicle: this);`).join('\n'),
    },
    classes: {
      Prop: modelClass('Prop', 'SProp'),
      [name]: modelClass(name, 'Prop'),
      [`${name}Resource`]: resourceClass(name, 'Prop', [...variants]),
    },
    entries: aliceModelEntries([await aliceModel(model)]),
  } satisfies PlayerWorld;
}

describe('importAlicePlayerWorld', () => {
  it('refuses a damaged world whose class extends itself, however far round', async () => {
    const hop = '\n  void hop() {\n  }\n';
    const worlds: PlayerWorld['classes'][] = [
      { Loop: modelClass('Loop', 'Loop', hop) },
      { Loop: modelClass('Loop', 'Other', hop), Other: modelClass('Other', 'Loop', hop) },
    ];
    for (const classes of worlds) {
      const bytes = playerArchive({
        scene: { fields: '  Loop u_loop <- new Loop(resource: AliceResource.DEFAULT);' },
        classes: classes!,
      });
      expect(await importAlicePlayerWorld(bytes, { tools })).toMatchObject({
        ok: false,
        problem: { code: 'badXml' },
      });
    }
  });

  it('brings in the world with its own models, and saves and opens again', async () => {
    const r = await opened(await smallPlayerWorld());
    expect(r.production.manifest).toMatchObject({ title: 'small', origin: 'alice' });
    expect(r.report.gaps).toEqual([]);
    expect(cast(r)).toMatchObject({ tiger: 'class/Quadruped/tiger', robot: 'class/Biped/robot' });
    expect(r.production.manifest.models.map((m) => [m.item.id, m.item.licence])).toEqual([
      ['class/Quadruped/tiger', 'alice-gallery'],
      ['class/Biped/robot', 'not-sure'],
    ]);
    const withSounds = await addAliceSounds(r, async () => 1);
    const file = await saveProduction(withSounds.production, {
      audio: new Map(),
      models: r.modelFiles,
      sounds: withSounds.files,
    });
    const again = openProduction(file);
    expect(again.status).toBe('ok');
    if (again.status !== 'ok') return;
    expect([...again.files.models.keys()].sort()).toEqual([...r.modelFiles.keys()].sort());
  });

  it('says which models somebody made themselves, and who, for the licence question', async () => {
    const r = await opened(await smallPlayerWorld());
    expect(r.broughtModels).toEqual([
      { id: expect.any(String), name: 'Tiger', origin: 'gallery' },
      { id: 'class/Biped/robot', name: 'Robot', origin: 'own', maker: 'Sam' },
    ]);
    // Often a pupil's own name, so it's never in the film's credits.
    expect(JSON.stringify(r.production)).not.toContain('Sam');
  });

  it('uses Backstage’s model where it has the same one, and the file’s for another look', async () => {
    const world = playerArchive(await prop('Boulder', { variants: ['BROWN', 'GRAY'] }));
    const models = new Map([
      ['Prop/Boulder', { id: 'Prop/Rocks/Boulder', height: 2 }],
      ['Prop/Boulder/BROWN', { id: 'Prop/Rocks/Boulder', height: 2 }],
    ]);
    const r = await opened(world, { models });
    expect(cast(r)).toMatchObject({
      it0: 'Prop/Rocks/Boulder',
      it1: expect.stringMatching(/^class\/Prop\/boulder/),
    });
    expect(r.production.manifest.models).toHaveLength(1);
  });

  it('gives a model ids the class Backstage hasn’t had', async () => {
    const world = playerArchive(await prop('Boulder'));
    const { item } = (await opened(world)).production.manifest.models[0]!;
    const next = await opened(world, { taken: new Set([item.id]) });
    expect(next.production.manifest.models[0]!.item.id).not.toBe(item.id);
  });

  it('gives a model it can’t use a labelled stand-in, and says why', async () => {
    const world = await prop('Boulder');
    const missing = new Map([...world.entries].filter(([name]) => !name.endsWith('.glb')));
    const r = await opened(playerArchive({ ...world, entries: missing }));
    expect(cast(r)).toMatchObject({ it0: { standIn: expect.any(String) } });
    expect(r.report.gaps).toMatchObject([{ kind: 'model', what: 'the boulder' }]);
    expect(r.report.gaps[0]!.why).toBe(
      "Its 3D model isn't in the Alice file. A labelled stand-in takes its place.",
    );
    expect(r.modelFiles.size).toBe(0);
  });

  it('brings in a model older Alice named otherwise, as the gallery’s', async () => {
    const r = await opened(
      playerArchive(await prop('PirateShipProp', { creator: 'Laura Paoletti' })),
    );
    expect(r.report.gaps).toEqual([]);
    expect(r.broughtModels).toMatchObject([{ name: 'Pirate ship', origin: 'gallery' }]);
    expect(Object.values(cast(r))).toEqual([r.broughtModels[0]!.id]);
  });

  it('gives a weapon a stand-in: StoryStage has none', async () => {
    const r = await opened(playerArchive(await prop('Mjolnir')));
    expect(cast(r)).toMatchObject({ it0: { standIn: expect.any(String) } });
    expect(r.report.gaps[0]!.why).toContain('weapon');
  });

  it('reports the world’s own pictures, which come later', async () => {
    const r = await opened(
      playerArchive({ resources: [{ name: 'my wall', file: 'resources/w.png', type: 'image' }] }),
    );
    expect(r.report.gaps).toMatchObject([{ kind: 'value', what: 'the picture my wall' }]);
    expect(r.report.counts.value).toBe(1);
  });

  it('says how far through the models it is', async () => {
    const said: string[] = [];
    await opened(await smallPlayerWorld(), { onModel: (n, of) => void said.push(`${n}/${of}`) });
    expect(said).toEqual(['1/2', '2/2']);
  });

  it('refuses a world with The Sims 2’s models', async () => {
    const r = await importAlicePlayerWorld(playerArchive(await prop('Chair', { creator: 'EA' })), {
      tools,
    });
    expect(r).toMatchObject({ ok: false, problem: { code: 'sims2' } });
  });
});

describe('the world’s own sounds (decision 0095, point 5)', () => {
  const play = (rest = '') =>
    `    this.camera.playAudio(audioSource: new AudioSource(audioResource: "dog bark"${rest}));`;
  const world = (code: string, bytes = silentWav()) =>
    playerArchive({
      scene: { code },
      entries: new Map([['resources/bark.wav', bytes]]),
      resources: [{ name: 'dog bark', file: 'resources/bark.wav', type: 'audio' }],
    });
  /** The sound each play sound block names. */
  const played = (r: { production: Awaited<ReturnType<typeof opened>>['production'] }) =>
    r.production.program.types[0]!.methods.flatMap((m) => m.body).map(
      (s) =>
        (s as unknown as { args: { audioSource?: { value: string } } }).args.audioSource?.value,
    );

  it('come in as the film’s sounds, not sure where they came from, one for each part', async () => {
    const r = await opened(
      world([play(), play(', volume: 1.0, startTime: 0.25, stopTime: 0.75'), play()].join('\n')),
    );
    const { production, files, report } = await addAliceSounds(r, async () => 1);
    expect(played({ production })).toEqual(['sn1', 'sn2', 'sn1']);
    expect(production.manifest.sounds).toMatchObject([
      { id: 'sn1', label: 'dog bark', trim: { start: 0, end: 1 }, licence: 'not-sure' },
      { id: 'sn2', label: 'dog bark 2', trim: { start: 0.25, end: 0.75 }, licence: 'not-sure' },
    ]);
    expect([...files.keys()]).toEqual(['sounds/sn1.wav', 'sounds/sn2.wav']);
    expect(report.gaps).toEqual([]);
  });

  it('say so when one played quieter or louder', async () => {
    const r = await opened(world(play(', volume: 0.5')));
    expect(r.report.gaps).toMatchObject([
      { kind: 'value', what: 'the volume of the sound dog bark' },
    ]);
  });

  it('leave the block needing a sound when this device can’t play one, and say why', async () => {
    const r = await opened(world(play()));
    const { production, files, report } = await addAliceSounds(r, async () => {
      throw new Error('no codec');
    });
    expect(played({ production })).toEqual([undefined]);
    expect(production.manifest.sounds).toBeUndefined();
    expect(files.size).toBe(0);
    expect(report.gaps).toMatchObject([{ kind: 'value', what: 'the sound dog bark' }]);
    expect(report.counts.value).toBe(1);
  });

  it('are decoded once for each file, however many parts of it are played', async () => {
    const parts = Array.from({ length: 50 }, (_, i) =>
      play(`, volume: 1.0, startTime: 0.0, stopTime: ${(i + 1) / 100}`),
    );
    const r = await opened(world(parts.join('\n')));
    expect(r.sounds).toHaveLength(50);
    let tries = 0;
    const { files, report } = await addAliceSounds(r, async () => {
      tries++;
      throw new Error('no codec');
    });
    expect(tries).toBe(1);
    expect(files.size).toBe(0);
    expect(report.gaps).toHaveLength(1);
  });

  it('refuse a sound that isn’t in the file, or isn’t a sound', async () => {
    const r = await opened(world(play(), new Uint8Array([1, 2, 3])));
    const { report } = await addAliceSounds(r, async () => 1);
    expect(report.gaps[0]!.why).toContain("isn't an MP3, WAV or M4A");
  });

  it('stay within the file’s length, whatever part Alice asked for', async () => {
    const r = await opened(world(play(', volume: 1.0, startTime: 5.0, stopTime: 9.0')));
    const { production } = await addAliceSounds(r, async () => 1);
    expect(production.manifest.sounds![0]!.trim).toEqual({ start: 0, end: 1 });
  });
});
