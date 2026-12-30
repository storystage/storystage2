import { describe, expect, it } from 'vitest';
import {
  arg,
  field,
  invoke,
  javaMethod,
  javaType,
  method,
  n,
  num,
  on,
  statement,
  world,
} from './alice-testing.ts';
import type { AliceNode } from './decode.ts';
import { importAliceWorld } from './import.ts';
import { addAliceSounds } from './sounds.ts';
import { silentWav } from './testing-a3w.ts';
import { aliceArchive, type ArchiveResource } from './testing.ts';

// An `.a3p`'s own sounds: the code names each by its id in the file's list (spec 19, section 7).
// `import-a3w.test.ts` checks the rest of `addAliceSounds`.

const BARK = '48cd89db-2159-46f3-be0b-a4ce4ca28b8f';
const camera = field('camera', javaType('SCamera'));
const soundOf = (id: string, ...rest: AliceNode[]) =>
  n('InstanceCreation', {
    constructor: n(
      'JavaConstructor',
      {},
      {
        java: {
          kind: 'constructor',
          declaringClass: 'org.lgna.story.AudioSource',
          parameters: [],
        },
      },
    ),
    requiredArguments: [arg(n('ResourceExpression', { resource: id })), ...rest.map((v) => arg(v))],
  });
const play = (sound: AliceNode) =>
  statement(invoke(on(camera), javaMethod('SThing', 'playAudio'), [sound]));

const bark: ArchiveResource = {
  uuid: BARK,
  name: 'dog bark.wav',
  path: 'resources/dog bark.wav',
  bytes: silentWav(),
};
function opened(body: AliceNode[], resources: readonly ArchiveResource[] = [bark]) {
  const root = world([camera], [], [method('myFirstMethod', body)]);
  const r = importAliceWorld(aliceArchive(root, '3.9.0.0', resources));
  if (!r.ok) throw new Error(r.problem.message);
  return r;
}
const played = (r: { production: ReturnType<typeof opened>['production'] }) =>
  r.production.program.types[0]!.methods[0]!.body.map((s) => {
    const { args, details } = s as unknown as {
      args: { audioSource: { kind: string; value?: string } };
      details: { volume?: { value: number } };
    };
    return [args.audioSource.value ?? args.audioSource.kind, details.volume?.value];
  });

describe('the sounds in an Alice project', () => {
  it('come in with the blocks that play them, one for each part, as loud as they were', async () => {
    const r = opened([
      play(soundOf(BARK)),
      play(soundOf(BARK, num(0.5), num(0.25), num(0.75))),
      play(soundOf(BARK, num(0.5))),
    ]);
    const { production, files, report } = await addAliceSounds(r, async () => 1);
    expect(played({ production })).toEqual([
      ['sn1', undefined],
      ['sn2', 0.5],
      ['sn1', 0.5],
    ]);
    expect(production.manifest.sounds).toMatchObject([
      { id: 'sn1', trim: { start: 0, end: 1 }, licence: 'not-sure' },
      { id: 'sn2', trim: { start: 0.25, end: 0.75 }, licence: 'not-sure' },
    ]);
    expect(files.get('sounds/sn1.wav')).toEqual(silentWav());
    expect(report.gaps).toEqual([]);
  });

  it('are called by Alice’s name for them, not their id', () => {
    const { report } = opened([play(soundOf(BARK, num(1.5)))]);
    expect(report.gaps).toMatchObject([{ what: 'the volume of the sound dog bark.wav' }]);
  });

  it('need choosing again when the file hasn’t got them, or has a picture there', () => {
    for (const resources of [
      [],
      [{ uuid: BARK, name: bark.name, path: bark.path }],
      [{ ...bark, kind: 'Image' as const }],
    ]) {
      const r = opened([play(soundOf(BARK))], resources);
      expect(played(r)).toEqual([['none', undefined]]);
      expect(r.sounds).toEqual([]);
      expect(r.report.gaps).toMatchObject([
        { kind: 'value', why: expect.stringContaining('choosing again') },
      ]);
    }
  });

  it('come in when two have one name, as Alice puts the second in resources2', async () => {
    const other = { ...bark, uuid: 'b2', path: 'resources2/dog bark.wav', bytes: silentWav(2) };
    const r = opened([play(soundOf(BARK)), play(soundOf('b2'))], [bark, other]);
    const { files, report } = await addAliceSounds(r, async () => 1);
    expect(files.get('sounds/sn2.wav')).toEqual(silentWav(2));
    expect(report.gaps).toEqual([]);
  });

  it('that nothing plays stay out of the film', () => {
    expect(opened([]).sounds).toEqual([]);
  });
});
