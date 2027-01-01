import type { ImportTools } from '@storystage/backstage-import';
import { aliceModel, aliceModelEntries } from '@storystage/backstage-import/testing';
import { openProduction, saveProduction } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { simsThing } from './sims.ts';
import { importAlicePlayerWorld, type A3wImportOptions } from './import-a3w.ts';
import { readA3wParts } from './read-a3w.ts';
import { drawFirstFrame } from './first-frame.ts';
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

  it('names what rides on a part of a character, as for an .a3p', async () => {
    const world = await prop('Hat');
    const [person] = [modelClass('Robot', 'Biped')];
    const r = await opened(
      playerArchive({
        ...world,
        scene: {
          fields: `${world.scene.fields}
  Robot u_robot <- new Robot(resource: RobotResource.DEFAULT);`,
          setUp: `    this.u_robot.setVehicle(vehicle: this);
    this.u_it0.setVehicle(vehicle: this.u_robot.getHead());
    this.u_it0.setPositionRelativeToVehicle(position: new Position(x: 0.0, y: 0.25, z: 0.0));`,
        },
        classes: {
          ...world.classes,
          Biped: modelClass('Biped', 'SBiped'),
          Robot: person!,
          RobotResource: resourceClass('Robot', 'Biped', ['DEFAULT']),
        },
        entries: new Map([
          ...world.entries,
          ...aliceModelEntries([await aliceModel({ name: 'Robot', parentClass: 'Biped' })]),
        ]),
      }),
    );
    const { objects } = r.production.scenes[0]!.setup;
    expect(objects.find((o) => o.id === 'it0')).toMatchObject({ vehicle: 'robot' });
    expect(r.report.gaps.map((g) => g.what)).toContain('it0, on a part of robot');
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
    // Its own models are drawn on the first frame, from the sketches that came with them.
    const withModels = await drawFirstFrame(r.production, r.modelFiles, async () => null);
    const drawn = withModels.frames[0]!.sketches;
    expect(drawn.map((s) => s.item)).toEqual(['class/Quadruped/tiger', 'class/Biped/robot']);
    expect(drawn.every((s) => s.facing === 'front' && s.pose === null)).toBe(true);
    const withSounds = await addAliceSounds({ ...r, production: withModels }, async () => 1);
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

  it('uses somebody’s own model whatever its name is like', async () => {
    for (const name of ['My  Robot', 'R'.repeat(90)]) {
      const { scene, classes } = await prop('Robot');
      const model = await aliceModel({
        name,
        parentClass: 'Prop',
        creator: 'Sam',
        variants: ['Robot'],
      });
      const r = await opened(
        playerArchive({ scene, classes, entries: aliceModelEntries([model]) }),
      );
      expect(r.broughtModels).toHaveLength(1);
      expect(Object.values(cast(r))).toEqual([r.broughtModels[0]!.id]);
    }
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

  it('takes off Backstage’s move from its own model only: the file’s stand by Alice’s origin', async () => {
    const world = playerArchive(await prop('Boulder', { variants: ['BROWN', 'GRAY'] }));
    const brown = { id: 'Prop/Rocks/Boulder', height: 2, shift: [3, 1, 0] as const };
    const r = await opened(world, { models: new Map([['Prop/Boulder/BROWN', brown]]) });
    const { objects } = r.production.scenes[0]!.setup;
    const place = (id: string) => objects.find((o) => o.id === id)!.transform.position;
    expect(place('it0')).toMatchObject({ x: -3, y: -1 });
    expect(cast(r)['it1']).toMatch(/^class\//);
    expect(Object.values(place('it1')).map(Math.abs)).toEqual([0, 0, 0]);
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
      'Its 3D model isn’t in the Alice file. A labelled stand-in takes its place.',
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

  it('brings in Alice’s weapons, which the owner let in, like its other models', async () => {
    for (const name of ['Arrow', 'Arrows', 'Bow', 'Mjolnir', 'Quiver', 'Spear']) {
      const r = await opened(playerArchive(await prop(name, { creator: 'Matt Kline' })));
      expect(r.report.gaps).toEqual([]);
      expect(r.broughtModels).toMatchObject([{ origin: 'gallery' }]);
      expect(Object.values(cast(r))).toEqual([r.broughtModels[0]!.id]);
    }
  });

  it('swaps the cola bottle, which copies a brand, and keeps none of it in the film', async () => {
    const world = playerArchive(await prop('ColaBottle', { creator: 'Laura Paoletti' }));
    const water = {
      id: simsThing('Prop/ColaBottle', 'DEFAULT')!.models[0]!,
      height: 0.2,
      name: 'Water bottle',
    };
    const r = await opened(world, { models: new Map([[water.id, water]]) });
    expect(Object.values(cast(r))).toEqual([water.id]);
    expect(r.report.swaps).toEqual([{ what: 'cola bottle', model: 'Water bottle' }]);
    expect(r.report.gaps).toEqual([]);
    expect(r.modelFiles.size).toBe(0);
    // With no water bottle to hand, it's a stand-in: the file's own is still not used.
    const none = await opened(world);
    expect(Object.values(cast(none))).toEqual([{ standIn: expect.any(String) }]);
    expect(none.modelFiles.size).toBe(0);
    // A learner's own cola bottle is theirs.
    const sams = await opened(playerArchive(await prop('ColaBottle', { creator: 'Sam' })));
    expect(sams.broughtModels).toMatchObject([{ origin: 'own', maker: 'Sam' }]);
  });

  it('says nothing of a picture that nothing wears', async () => {
    const r = await opened(
      playerArchive({ resources: [{ name: 'my wall', file: 'resources/w.png', type: 'image' }] }),
    );
    expect(r.pictures).toEqual([]);
    expect(r.report.gaps).toEqual([]);
  });

  it('hands over a billboard’s picture, found by the name the code has, and not its name', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const r = await opened(
      playerArchive({
        resources: [{ name: 'ada at home', file: 'resources/ada.png', type: 'image' }],
        scene: {
          fields: '  SBillboard u_sign <- new SBillboard();',
          setUp: '    this.u_sign.setPaint(paint: new ImageSource(imageResource: "ada at home"));',
        },
        entries: new Map([['resources/ada.png', bytes]]),
      }),
    );
    expect(r.pictures).toEqual([{ object: 'sign', side: 'front', bytes }]);
    expect(JSON.stringify([r.production, r.report, r.pictures])).not.toMatch(/ada/i);
  });

  it('says how far through the models it is', async () => {
    const said: string[] = [];
    await opened(await smallPlayerWorld(), { onModel: (n, of) => void said.push(`${n}/${of}`) });
    expect(said).toEqual(['1/2', '2/2']);
  });
});

describe('The Sims 2’s models in an export (decision 0095, point 3)', () => {
  const sofa = { id: 'polypizza/Prop/sofa', height: 0.5, name: 'Sofa' };
  const models = new Map([[sofa.id, sofa]]);

  it('are swapped for Backstage’s closest, and nothing of theirs is in the film', async () => {
    const world = await prop('Sofa', { creator: 'EA', variants: ['SECRET_LOOK'] });
    const r = await opened(playerArchive(world), { models });
    expect(Object.values(cast(r))).toEqual([sofa.id]);
    expect(r.report.swaps).toEqual([{ what: 'sofa', model: 'Sofa' }]);
    expect(r.report.gaps).toEqual([]);
    expect(r.broughtModels).toEqual([]);
    expect([...r.modelFiles]).toEqual([]);
    expect(JSON.stringify(r.production)).not.toMatch(/Sofa_|SECRET_LOOK|"EA"/i);
    expect(openProduction(saveProduction(r.production)).status).toBe('ok');
  });

  it('are people too, made in the code from an age, a sex and a skin tone', async () => {
    // As Alice 3.9.1 writes them, with the getters it adds for its Player to move their faces.
    const person = (name: string, said: string) =>
      `  AdultPerson u_${name} <- new AdultPerson(resource: new PersonResource(name: "Person/${said}_Color(0.6,0.4,0.2)_BROWN_0.1_SECRET_LOOK"));`;
    const made = (cls: string, extends_: string, members = '') =>
      `class ${cls} extends ${extends_} models ${cls} {
  ${cls}(PersonResource resource) {
    super(resource: resource);
  }
${members}}`;
    const face = `  SJoint getMouth() {
    SJoint mouth <- super.getMouth();
    $SceneGraph.trackFacialJoint(joint: mouth, person: this);
    return mouth;
  }
`;
    const grace = { id: 'makehuman/Biped/p17', height: 1.79, name: 'Grace' };
    const r = await opened(
      playerArchive({
        scene: {
          fields: `${person('mum', 'ADULT_FEMALE_DARK')}\n${person('dad', 'ADULT_MALE_LIGHT')}`,
          code: '    this.u_mum.getMouth().turn(direction: TurnDirection.LEFT, amount: 0.1);',
        },
        classes: {
          Biped: modelClass('Biped', 'SBiped'),
          Person: made('Person', 'Biped', face),
          AdultPerson: made('AdultPerson', 'Person'),
        },
      }),
      { models: new Map([[grace.id, grace]]) },
    );
    expect(cast(r)).toEqual({ mum: grace.id, dad: { standIn: 'Man' } });
    expect(r.report.swaps).toEqual([{ what: 'woman', model: 'Grace' }]);
    expect(r.report.gaps.map((g) => g.what)).toEqual(['the man']);
    expect(r.production.program.types.map((t) => t.name)).toEqual(['Scene']);
    expect(JSON.stringify(r.production)).not.toContain('SECRET_LOOK');
  });

  it('are never unpacked: one damaged beyond reading makes no difference', async () => {
    const world = await prop('Sofa', { creator: 'EA' });
    const file = 'models/Sofa/Sofa_Default.glb';
    const bytes = playerArchive({
      ...world,
      entries: new Map([...world.entries, [file, new Uint8Array(4000).fill(7)]]),
    });
    const at = new TextDecoder('latin1').decode(bytes).indexOf(file);
    bytes[at + file.length + 2]! ^= 0xff;
    const unpack = new Map([['models/Sofa/', new Set(['Sofa_Default.glb'])]]);
    expect('code' in readA3wParts(bytes, unpack, new Set())).toBe(true);
    expect(Object.values(cast(await opened(bytes, { models })))).toEqual([sofa.id]);
  });

  it('are a stand-in where the table hasn’t got one, however its maker is written', async () => {
    const r = await opened(playerArchive(await prop('Rug', { creator: 'EA' })), { models });
    expect(Object.values(cast(r))).toEqual([{ standIn: 'Rug' }]);
    expect(r.report.gaps[0]!.why).toMatch(/one of The Sims 2’s models/);
    expect(r.report.swaps).toEqual([]);
  });

  it('leave Alice’s own bamboo, whose other looks wear their picture', async () => {
    const world = await prop('Bamboo', {
      creator: 'Matt Kline',
      variants: ['CLUSTER1', 'THICKET_DARK_GREEN'],
    });
    const r = await opened(playerArchive(world));
    expect(Object.values(cast(r))).toEqual(['class/Prop/bamboo', { standIn: 'Bamboo' }]);
    expect(r.broughtModels).toHaveLength(1);
  });

  it('don’t stop a learner’s own model of the same name', async () => {
    const r = await opened(playerArchive(await prop('Sofa', { creator: 'Sam' })), { models });
    expect(r.broughtModels).toMatchObject([{ origin: 'own', maker: 'Sam' }]);
    expect(r.report.swaps).toEqual([]);
  });

  it.each(['', 'EA', 'Matt Kline'])(
    'aren’t let in by a learner’s own of the same name, beside one made by "%s"',
    async (creator) => {
      const sam = await prop('Sofa', { creator: 'Sam' });
      const other = await prop('Sofa', { creator });
      const theirs = [...other.entries].map(
        ([name, bytes]) => [name.replace('models/Sofa/', 'models/A/'), bytes] as const,
      );
      const r = await opened(
        playerArchive({ ...sam, entries: new Map([...theirs, ...sam.entries]) }),
        { models },
      );
      expect(r.broughtModels).toEqual([]);
      expect(Object.values(cast(r))).toEqual([sofa.id]);
      expect(r.report.swaps).toEqual([{ what: 'sofa', model: 'Sofa' }]);
    },
  );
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

  it('keep how loud each one played, on the block that plays it (11.13)', async () => {
    const r = await opened(
      world(
        ['', ', volume: 0.5', ', volume: 0.0', ', volume: 0.999'].map((v) => play(v)).join('\n'),
      ),
    );
    expect(r.report.gaps).toEqual([]);
    const volumes = r.production.program.types[0]!.methods.flatMap((m) => m.body).map(
      (s) => (s as unknown as { details: { volume?: { value: number } } }).details.volume?.value,
    );
    expect(volumes).toEqual([undefined, 0.5, 0, undefined]);
    // One sound, however loud it plays.
    expect(r.sounds).toHaveLength(1);
  });

  it('say so when one played louder than it was recorded, which a block can’t', async () => {
    const r = await opened(world(play(', volume: 1.5')));
    expect(r.report.gaps).toMatchObject([
      { kind: 'value', what: 'the volume of the sound dog bark' },
    ]);
    expect(r.production.program.types[0]!.methods.flatMap((m) => m.body)).toMatchObject([
      { details: {} },
    ]);
    expect(JSON.stringify(r.production.program)).not.toContain('"volume"');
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
    expect(report.gaps[0]!.why).toContain('isn’t an MP3, WAV or M4A');
  });

  it('stay within the file’s length, whatever part Alice asked for', async () => {
    const r = await opened(world(play(', volume: 1.0, startTime: 5.0, stopTime: 9.0')));
    const { production } = await addAliceSounds(r, async () => 1);
    expect(production.manifest.sounds![0]!.trim).toEqual({ start: 0, end: 1 });
  });
});
