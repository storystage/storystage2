import type { BackstageItem } from '@storystage/backstage';
import { nodeId, type Statement } from '@storystage/ast';
import {
  exampleProduction,
  withSceneCues,
  withSceneMusic,
  withSound,
  type FilmPicture,
  type MusicCue,
  type Production,
  type SoundClip,
} from '@storystage/production';
import type { BackstageId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  AAC_ENCODER_CREDITS,
  MADE_WITH,
  filmCredits,
  mandatoryCredits,
  usedModels,
  usedSounds,
  type FilmCreditable,
} from './credits.ts';

const item = (over: Partial<FilmCreditable> & Pick<FilmCreditable, 'id'>): FilmCreditable => ({
  section: 'cast',
  licence: 'CC0-1.0',
  credit: 'Something (CC0)',
  origin: 'shipped',
  ...over,
});
const id = (s: string) => s as BackstageId;

/** The example production, with these models in scene 1 and on its backdrop. */
function using(objects: readonly string[], backdrop: { ground?: string; sky?: string } = {}) {
  const p = exampleProduction();
  const [first, ...rest] = p.scenes;
  const setup = {
    ...first!.setup,
    backdrop: {
      ...(backdrop.ground ? { ground: id(backdrop.ground) } : {}),
      ...(backdrop.sky ? { sky: id(backdrop.sky) } : {}),
    },
    objects: objects.map((m, i) => ({
      ...first!.setup.objects[0]!,
      id: `o${i}` as never,
      model: m.startsWith('standIn:') ? { standIn: m.slice(8) } : id(m),
    })),
  };
  return {
    ...p,
    scenes: [
      { ...first!, setup },
      ...rest.map((s) => ({ ...s, setup: { ...s.setup, backdrop: {}, objects: [] } })),
    ],
  } satisfies Production;
}

const CAST: Readonly<Record<string, FilmCreditable>> = {
  owl: item({ id: id('sc/Flyer/owl'), credit: 'Owl from the StoryStage Cast (CC0)' }),
  cat: item({ id: id('sc/Quadruped/cat'), credit: 'Cat from the StoryStage Cast (CC0)' }),
  robot: item({ id: id('sc/Biped/robot'), credit: 'Robot from the StoryStage Cast (CC0)' }),
  knight: item({
    id: id('kk/Biped/knight'),
    credit: 'Knight by Kay Lousberg, KayKit (CC BY 4.0)',
    licence: 'CC-BY-4.0',
  }),
  mug: item({
    id: id('kk/Prop/mug'),
    section: 'props',
    credit: 'Mug by Kay Lousberg, KayKit (CC0)',
  }),
  grass: item({ id: id('bd/grass'), section: 'backdrops', credit: 'Grass by Poly Haven (CC0)' }),
  deer: item({
    id: id('sketchfab/Quadruped/deer'),
    credit: 'Low poly deer by Tin3D, CC BY 4.0, via Sketchfab, changed for StoryStage',
    licence: 'CC-BY-4.0',
  }),
  seed: item({
    id: id('vc/Biped/seed-san'),
    credit: 'Seed-san by VirtualCast, Inc. (VRM Public License 1.0)',
    licence: 'VRM-PL-1.0',
  }),
  alice: item({
    id: id('Quadruped/Cat/AbyssinianCat'),
    credit: 'Abyssinian cat, from Alice 3 (permission)',
    licence: 'permission',
  }),
};
const find = (i: BackstageId) => Object.values(CAST).find((c) => c.id === i);

describe('usedModels', () => {
  it('lists each model once, from every scene and backdrop, leaving out stand-ins', () => {
    const p = using(['sc/Flyer/owl', 'standIn:box', 'sc/Flyer/owl'], { ground: 'bd/grass' });
    expect(usedModels(p)).toEqual(['bd/grass', 'sc/Flyer/owl']);
  });
});

describe('filmCredits', () => {
  it('runs: the learners’ own above, the models by section, sound, notices, their own below, then StoryStage', () => {
    const p = using(['sc/Flyer/owl', 'kk/Prop/mug'], { ground: 'bd/grass' });
    const withNames: Production = {
      ...p,
      manifest: {
        ...p.manifest,
        ownCredits: {
          above: [{ heading: 'Story and code', names: ['Ana', ' ', 'Sam'] }],
          below: [{ heading: 'Thank you', names: ['Class 5'] }],
        },
        audio: [{ file: 'a.webm', scene: null, label: 'Rain on the window' }],
      },
    };
    const blocks = filmCredits(withNames, find, {
      notices: (i) => (i.licence === 'permission' ? 'CMU' : null),
    });
    expect(blocks.map((b) => b.heading)).toEqual([
      'Story and code',
      'Cast',
      'Props',
      'Backdrops',
      'Sound',
      'Thank you',
      null,
    ]);
    expect(blocks[0]!.lines.map((l) => l.text)).toEqual(['Ana', 'Sam']);
    expect(blocks[4]!.lines.map((l) => l.text)).toEqual(['Rain on the window']);
    expect(blocks.at(-1)!.lines.map((l) => l.text)).toEqual(['Made with StoryStage 2']);
  });

  it('credits the voices after the recordings and before the notices, when they speak lines (spec 06 section 4.6)', () => {
    const p = using(['sc/Flyer/owl']);
    const recorded: Production = {
      ...p,
      manifest: { ...p.manifest, audio: [{ file: 'a.webm', scene: null, label: 'Rain' }] },
    };
    const blocks = filmCredits(recorded, find, { voiced: true, notices: () => 'CMU' });
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Sound', 'Voices', 'Notices', null]);
    expect(blocks[2]!.lines).toEqual([
      {
        text: 'Kokoro-82M by hexgrad',
        licence: { name: 'Apache License 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' },
      },
      // Its CC BY training recordings (the owner's choice of 4 Dec 2026).
      {
        text: 'Trained in part on readings by TV Nishi-Nippon’s announcers, from Koniwa',
        licence: { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
        source: 'https://github.com/koniwa/koniwa',
      },
      {
        text:
          'Trained in part on the SIWIS French Speech Synthesis Database by Junichi Yamagishi, ' +
          'Pierre-Edouard Honnet, Philip Garner and Alexandros Lazaridis',
        licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
        // Shown as About's "Where it came from", not on a film's roll.
        source: 'https://doi.org/10.7488/ds/1705',
      },
    ]);
    expect(filmCredits(recorded, find, { voiced: false }).map((b) => b.heading)).not.toContain(
      'Voices',
    );
    expect(
      filmCredits(recorded, find, { voiced: true, headings: { voices: 'Voix' } }).map(
        (b) => b.heading,
      ),
    ).toContain('Voix');
  });

  it('leaves out story and code when there are no names, and sound when nothing was recorded', () => {
    const blocks = filmCredits(using(['sc/Flyer/owl']), find);
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', null]);
  });

  it('groups shipped models from one source', () => {
    const blocks = filmCredits(
      using(['sc/Quadruped/cat', 'sc/Flyer/owl', 'sc/Biped/robot', 'kk/Biped/knight']),
      find,
    );
    expect(blocks[0]!.lines.map((l) => l.text)).toEqual([
      'Cat, Owl and Robot from the StoryStage Cast (CC0)',
      'Knight by Kay Lousberg, KayKit (CC BY 4.0)',
    ]);
  });

  it("gives a Creative Commons licence's name and deed", () => {
    const blocks = filmCredits(using(['kk/Biped/knight']), find);
    expect(blocks[0]!.lines[0]).toEqual({
      text: 'Knight by Kay Lousberg, KayKit (CC BY 4.0)',
      licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    });
  });

  it("links each licence Backstage names in credit, and CC0's never (S4's #560)", () => {
    const blocks = filmCredits(using(['sketchfab/Quadruped/deer', 'sc/Flyer/owl']), find);
    expect(blocks[0]!.lines).toEqual([
      {
        text: 'Low poly deer by Tin3D, CC BY 4.0, via Sketchfab, changed for StoryStage',
        licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      },
      { text: 'Owl from the StoryStage Cast (CC0)' },
    ]);
  });

  it("gives the VRM licence's name and address, as Seed-san's credit asks (S4's #549)", () => {
    const blocks = filmCredits(using(['vc/Biped/seed-san']), find);
    expect(blocks[0]!.lines[0]).toEqual({
      text: 'Seed-san by VirtualCast, Inc. (VRM Public License 1.0)',
      licence: { name: 'VRM Public License 1.0', url: 'https://vrm.dev/licenses/1.0/' },
    });
  });

  it('links Alice 3’s licence for a model from an Alice Player export (decision 0095)', () => {
    const cat = item({
      id: id('class/Quadruped/cat'),
      credit: 'Cat by Laura Paoletti, 2011, from Alice 3, Carnegie Mellon University',
      licence: 'alice-gallery',
      origin: 'imported',
    });
    const [block] = filmCredits(using(['class/Quadruped/cat']), (i) =>
      i === cat.id ? cat : undefined,
    );
    expect(block!.lines[0]!.text).toContain(cat.credit);
    expect(block!.lines[0]!.licence).toEqual({
      name: 'Alice 3 licence',
      url: 'https://github.com/TheAliceProject/alice3/blob/develop/License.txt',
    });
  });

  it('marks a model the class imported, from the file, and never groups it', () => {
    const imported: BackstageItem = {
      ...(item({
        id: id('class/Biped/gran'),
        credit: 'Gran from the StoryStage Cast (CC0)',
        origin: 'imported',
      }) as BackstageItem),
    };
    const p = using(['sc/Flyer/owl', 'class/Biped/gran']);
    const packed: Production = {
      ...p,
      manifest: { ...p.manifest, models: [{ folder: 'gran', item: imported }] },
    };
    const blocks = filmCredits(packed, find);
    expect(blocks[0]!.lines).toEqual([
      { text: 'Gran from the StoryStage Cast (CC0)', imported: true },
      { text: 'Owl from the StoryStage Cast (CC0)' },
    ]);
  });

  it('adds each notice once, and leaves out a model nothing knows', () => {
    const blocks = filmCredits(
      using(['Quadruped/Cat/AbyssinianCat', 'Quadruped/Cat/AbyssinianCat', 'gone/model']),
      find,
      { notices: (i) => (i.licence === 'permission' ? 'Made with models from Alice, CMU.' : null) },
    );
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Notices', null]);
    expect(blocks[1]!.lines.map((l) => l.text)).toEqual(['Made with models from Alice, CMU.']);
  });

  it('takes the headings in another language, and keeps the rest as it is', () => {
    const blocks = filmCredits(using(['sc/Flyer/owl']), find, {
      headings: { cast: 'Reparto' },
    });
    expect(blocks[0]!.heading).toBe('Reparto');
    expect(blocks.at(-1)!.lines[0]!.text).toBe('Made with StoryStage 2');
  });
});

/** An imported clip, with the credit `licensedSound` would give it. */
const clip = (id: string, label: string, over: Partial<SoundClip> = {}): SoundClip => ({
  id,
  file: `${id}.wav`,
  label,
  length: 4,
  bytes: 1000,
  trim: { start: 0, end: 4 },
  licence: 'own-work',
  credit: `${label}, made for this film`,
  ...over,
});
const BIRDSONG = clip('sn1', 'Birdsong', {
  licence: 'CC-BY-4.0',
  credit: 'Birdsong by Ana Lee (CC BY 4.0)',
  source: { url: 'https://example.org/birdsong' },
});
const THEME = clip('sn2', 'Theme', { licence: 'CC0-1.0', credit: 'Theme by Sam Roe (CC0)' });
const DOOR = clip('sn3', 'Door');
const cue = (sound: string): MusicCue => ({
  sound,
  start: 0,
  from: 0,
  to: 4,
  fadeIn: 0,
  fadeOut: 0,
  loop: false,
  volume: 1,
  carriesOn: false,
});
const withClips = (...clips: SoundClip[]) =>
  clips.reduce<Production>((p, c) => withSound(p, c), using(['sc/Flyer/owl']));

describe('the learners’ own credits (WP11.8)', () => {
  const with_ = (credits: NonNullable<Production['manifest']['ownCredits']>): Production => {
    const p = using(['sc/Flyer/owl']);
    return { ...p, manifest: { ...p.manifest, ownCredits: credits } };
  };

  it('roll above and below the mandatory ones, in their order, with StoryStage’s line last', () => {
    const film = with_({
      above: [
        { heading: 'Written by', names: ['Ana', 'Sam'] },
        { heading: 'Music chosen by', names: ['Priya'] },
      ],
      below: [{ heading: 'Thanks to', names: ['Mr Khan'] }],
    });
    expect(filmCredits(film, find).map((b) => [b.heading, b.lines.map((l) => l.text)])).toEqual([
      ['Written by', ['Ana', 'Sam']],
      ['Music chosen by', ['Priya']],
      ['Cast', ['Owl from the StoryStage Cast (CC0)']],
      ['Thanks to', ['Mr Khan']],
      [null, [MADE_WITH]],
    ]);
  });

  it('can never replace or take away a mandatory line, whatever they’re called (S1)', () => {
    const plain = using(['sc/Flyer/owl']);
    const must = mandatoryCredits(plain, find);
    expect(must.length).toBeGreaterThan(0);
    // The same heading, the same words, and StoryStage's own last line.
    const copied = { heading: 'Cast', names: ['Owl from the StoryStage Cast (CC0)', MADE_WITH] };
    for (const credits of [
      { above: [copied], below: [] },
      { above: [], below: [copied] },
      { above: [{ heading: '', names: [''] }], below: [copied, copied] },
    ]) {
      const film = with_(credits);
      expect(mandatoryCredits(film, find)).toEqual(must);
      const roll = filmCredits(film, find);
      const own = roll.filter((b) => b.lines.length === 2);
      expect(roll.filter((b) => !own.includes(b))).toEqual([
        ...must,
        { heading: null, lines: [{ text: MADE_WITH }] },
      ]);
    }
  });

  it('leave out what’s empty: a name being started, and a heading with nothing in it', () => {
    const film = with_({
      above: [
        { heading: ' Written by ', names: ['Ana ', '', '  '] },
        { heading: ' ', names: [''] },
        { heading: '', names: ['Sam'] },
      ],
      below: [{ heading: 'The end', names: [] }],
    });
    expect(filmCredits(film, find).map((b) => [b.heading, b.lines.map((l) => l.text)])).toEqual([
      ['Written by', ['Ana']],
      [null, ['Sam']],
      ['Cast', ['Owl from the StoryStage Cast (CC0)']],
      ['The end', []],
      [null, [MADE_WITH]],
    ]);
  });
});

describe('mandatoryCredits (WP11.8)', () => {
  it('is the film’s credits without the learners’ own and StoryStage’s line, block for block', () => {
    const p = using(['sc/Flyer/owl', 'kk/Biped/knight', 'kk/Prop/mug'], { ground: 'bd/grass' });
    const film: Production = {
      ...p,
      manifest: {
        ...p.manifest,
        ownCredits: { above: [{ heading: 'Story and code', names: ['Ana'] }], below: [] },
        audio: [{ file: 'a.webm', scene: null, label: 'Rain on the window' }],
      },
    };
    const options = { voiced: true, notices: () => 'CMU' };
    const whole = filmCredits(film, find, options);
    expect(mandatoryCredits(film, find, options)).toEqual(whole.slice(1, -1));
    expect(whole[0]).toEqual({ heading: 'Story and code', lines: [{ text: 'Ana' }] });
    expect(whole.at(-1)).toEqual({ heading: null, lines: [{ text: MADE_WITH }] });
  });
});

describe('filmCredits: the sounds the film plays (spec 08 section 7)', () => {
  it('lists imported sounds under Music and Sound effects, A to Z, marked imported', () => {
    const p = withClips(DOOR, BIRDSONG, THEME);
    const blocks = filmCredits(p, find, {
      played: { music: ['sn2'], effects: ['sn3', 'sn1', 'kenney/fx/door'] },
    });
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Music', 'Sound effects', null]);
    expect(blocks[1]!.lines).toEqual([{ text: 'Theme by Sam Roe (CC0)', imported: true }]);
    // A CC BY sound's line names its licence and deed; one that needs none has no link. A shelf
    // sound isn't credited yet: its record comes with Backstage's sound shelf.
    expect(blocks[2]!.lines).toEqual([
      {
        text: 'Birdsong by Ana Lee (CC BY 4.0)',
        licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
        imported: true,
      },
      { text: 'Door, made for this film', imported: true },
    ]);
  });

  it('lists only what the film plays, after the models and before the recordings', () => {
    const p = withClips(DOOR, BIRDSONG);
    const recorded: Production = {
      ...p,
      manifest: { ...p.manifest, audio: [{ file: 'a.webm', scene: null, label: 'Rain' }] },
    };
    const blocks = filmCredits(recorded, find, { played: { music: [], effects: ['sn3'] } });
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Sound effects', 'Sound', null]);
    expect(blocks[1]!.lines.map((l) => l.text)).toEqual(['Door, made for this film']);
    // Without the sounds played, none are listed.
    expect(filmCredits(recorded, find).map((b) => b.heading)).toEqual(['Cast', 'Sound', null]);
  });

  it('gives the sound headings in the interface’s language', () => {
    const blocks = filmCredits(withClips(DOOR, THEME), find, {
      played: { music: ['sn2'], effects: ['sn3'] },
      headings: { music: 'Musique', effects: 'Bruitages' },
    });
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Musique', 'Bruitages', null]);
  });
});

describe('usedSounds', () => {
  it('gives the imported sounds a running-order scene’s cue or the code uses, in order', () => {
    const p = withClips(BIRDSONG, THEME, DOOR);
    const [s1] = p.manifest.runningOrder.map((r) => r.scene);
    const cued = withSceneMusic(p, s1!, [cue('sn2')]);
    const [type1, ...types] = cued.program.types;
    const [method, ...methods] = type1!.methods;
    const play: Statement = {
      id: nodeId('doorusb'),
      kind: 'call',
      target: { id: nodeId('doorust'), kind: 'this' },
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: { id: nodeId('doorusx'), kind: 'text', value: 'sn3' } },
      details: {},
    };
    const coded: Production = {
      ...cued,
      program: {
        ...cued.program,
        types: [
          { ...type1!, methods: [{ ...method!, body: [play, ...method!.body] }, ...methods] },
          ...types,
        ],
      },
    };
    expect(usedSounds(coded).map((c) => c.id)).toEqual(['sn2', 'sn3']);
    expect(usedSounds(p)).toEqual([]);
  });

  it('gives one a background cue plays, too', () => {
    const p = withClips(BIRDSONG, THEME);
    const s1 = p.manifest.runningOrder[0]!.scene;
    const both = withSceneCues(p, s1, 'background', [cue('sn2')]);
    expect(usedSounds(both).map((c) => c.id)).toEqual(['sn2']);
  });

  it('leaves out a cue in a scene the running order doesn’t play', () => {
    const p = withClips(THEME);
    const s1 = p.manifest.runningOrder[0]!.scene;
    const dropped: Production = {
      ...withSceneMusic(p, s1, [cue('sn2')]),
      manifest: { ...p.manifest, runningOrder: p.manifest.runningOrder.slice(1) },
    };
    expect(usedSounds(dropped)).toEqual([]);
  });
});

describe('filmCredits: shelf sounds (spec 17 section 2b, rule 7)', () => {
  const SHELF = [
    {
      id: 'kenney/Effect/door-creak',
      length: 1,
      licence: 'CC0-1.0' as const,
      credit: 'Door creak by Kenney (CC0)',
    },
    {
      id: 'incompetech/Music/carefree',
      length: 60,
      licence: 'CC-BY-4.0' as const,
      credit:
        'Carefree Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0, changed for StoryStage',
    },
  ];

  it('credits each shelf sound the film plays by its own line, beside the imported ones', () => {
    const p = withClips(DOOR);
    const blocks = filmCredits(p, find, {
      played: {
        music: ['incompetech/Music/carefree'],
        effects: ['kenney/Effect/door-creak', 'sn3', 'kenney/Effect/not-on-this-shelf'],
      },
      shelf: SHELF,
    });
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Music', 'Sound effects', null]);
    // A CC BY line links its deed; a shelf sound is shipped, so it isn't marked imported.
    expect(blocks[1]!.lines).toEqual([
      {
        text: SHELF[1]!.credit,
        licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      },
    ]);
    // A to Z with the imported clip; one the shelf hasn't got isn't credited.
    expect(blocks[2]!.lines).toEqual([
      { text: 'Door creak by Kenney (CC0)' },
      { text: 'Door, made for this film', imported: true },
    ]);
  });
});

describe('AAC_ENCODER_CREDITS (11.5, decision 0094)', () => {
  it('credits FFmpeg under the LGPL, with our copy of its source, as NOTICE does', () => {
    const ffmpeg = AAC_ENCODER_CREDITS[0]!;
    expect(ffmpeg.text).toContain('FFmpeg');
    expect(ffmpeg.licence?.url).toContain('lgpl-2.1');
    expect(ffmpeg.source).toBe('https://app.storystage.org/aac-encoder/SOURCE.txt');
    expect(AAC_ENCODER_CREDITS[1]!.licence?.name).toBe('MPL 2.0');
  });

  it('is never on a film’s roll, which credits what the film shows and plays', () => {
    const roll = JSON.stringify(
      filmCredits(exampleProduction(), () => undefined, { voiced: true }),
    );
    expect(roll).not.toContain('FFmpeg');
    expect(roll).not.toContain('Mediabunny');
  });
});

describe('pictures on billboards and shapes (format 1.21.0; the owner, 30 Dec 2026)', () => {
  const picture = (id: string, over: Partial<FilmPicture> = {}): FilmPicture => ({
    id,
    file: `${id}.png`,
    label: `Ana Smith's drawing ${id}`,
    width: 64,
    height: 64,
    bytes: 100,
    licence: 'own-work',
    credit: 'Picture, made for this film',
    ...over,
  });
  const BY = { licence: 'CC-BY-4.0', credit: 'Picture by Lee Moss (CC BY 4.0)' } as const;

  /** Scene 1 with a billboard and a box, showing pictures by their ids. */
  function showing(
    pictures: readonly FilmPicture[],
    front: string,
    back?: string,
    box?: string,
  ): Production {
    const p = using(['standIn:board', 'standIn:box']);
    const [first, ...rest] = p.scenes;
    const [board, shape] = first!.setup.objects;
    const objects = [
      {
        ...board!,
        class: 'Billboard',
        frontPicture: front,
        ...(back ? { backPicture: back } : {}),
      },
      { ...shape!, class: 'Prop', ...(box ? { frontPicture: box } : {}) },
    ] as Production['scenes'][number]['setup']['objects'];
    return {
      ...p,
      manifest: { ...p.manifest, pictures },
      scenes: [{ ...first!, setup: { ...first!.setup, objects } }, ...rest],
    };
  }
  const credited = (p: Production) => mandatoryCredits(p, () => undefined);

  it('credits each picture the film shows by its own line, and never says its description', () => {
    const p = showing([picture('p1'), picture('p2', BY)], 'p1', undefined, 'p2');
    expect(credited(p)).toEqual([
      {
        heading: 'Pictures',
        lines: [
          { text: 'Picture by Lee Moss (CC BY 4.0)', licence: expect.anything(), imported: true },
          { text: 'Picture, made for this film', imported: true },
        ],
      },
    ]);
    expect(JSON.stringify(filmCredits(p, () => undefined))).not.toMatch(/Ana|drawing|\.png/);
  });

  it('gives the same line once, and leaves out a picture nothing shows', () => {
    const all = [picture('p1'), picture('p2'), picture('p3', BY)];
    expect(credited(showing(all, 'p1', 'p2', 'p1'))).toEqual([
      { heading: 'Pictures', lines: [{ text: 'Picture, made for this film', imported: true }] },
    ]);
  });

  it('rolls them after the models and before the sounds', () => {
    const p = showing([picture('p1')], 'p1');
    const [first, ...rest] = p.scenes;
    const owl = { ...first!.setup.objects[1]!, model: CAST.owl!.id };
    const setup = { ...first!.setup, objects: [first!.setup.objects[0]!, owl] };
    const film = { ...p, scenes: [{ ...first!, setup }, ...rest] };
    const blocks = mandatoryCredits(film, () => CAST.owl, { voiced: true });
    expect(blocks.map((b) => b.heading)).toEqual(['Cast', 'Pictures', 'Voices']);
  });
});
