import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@storystage/ast';
import { readArchive, writeArchive, type ArchiveEntry } from './archive.ts';
import { exampleProduction } from './example.ts';
import { addObject, withObject } from './objects.ts';
import { openProduction, saveProduction, stableJson, SaveRefused } from './file.ts';
import { FORMAT_VERSION, frameId, type FrameCheck, type Production } from './types.ts';
import { CHECK_LIMITS } from './validate.ts';

const p = exampleProduction();
const text = (s: string) => new TextEncoder().encode(s);
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

/** A saved file's entries, to change one and pack it again as a hostile or broken file. */
function entriesOf(file: Uint8Array): Map<string, Uint8Array> {
  const r = readArchive(file, { wanted: () => true });
  if (!r.ok) throw new Error(r.problem.code);
  return new Map(r.names.map((n) => [n, r.entries.get(n)!]));
}
const pack = (entries: Map<string, Uint8Array>): Uint8Array =>
  writeArchive([...entries].map(([name, bytes]): ArchiveEntry => ({ name, bytes })));
const changed = (
  name: string,
  edit: (json: Record<string, unknown>) => unknown,
  file = saveProduction(p),
) => {
  const entries = entriesOf(file);
  entries.set(name, text(JSON.stringify(edit(JSON.parse(decode(entries.get(name)!))))));
  return pack(entries);
};
const brokenWith = (file: Uint8Array, problem: RegExp) => {
  const opened = openProduction(file);
  expect(opened.status).toBe('broken');
  if (opened.status === 'broken') expect(opened.problems.join('\n')).toMatch(problem);
  return opened;
};

describe('saveProduction and openProduction', () => {
  it('reopen a production identically (the WP8 round trip)', () => {
    const opened = openProduction(saveProduction(p));
    expect(opened.status).toBe('ok');
    if (opened.status === 'broken') return;
    expect(opened.production).toEqual(p);
    expect(opened.message).toBeNull();
    expect(opened.original).toBeNull();
  });

  it('give the same bytes for the same production, and again after reopening (spec 03, 1)', () => {
    const file = saveProduction(p);
    expect(saveProduction(exampleProduction())).toEqual(file);
    const opened = openProduction(file);
    if (opened.status === 'broken') throw new Error(opened.message);
    expect(saveProduction(opened.production, opened.files)).toEqual(file);
  });

  it("don't depend on the order of scenes and frames in memory", () => {
    const shuffled: Production = {
      ...p,
      scenes: [...p.scenes].reverse(),
      frames: [...p.frames].reverse(),
    };
    expect(saveProduction(shuffled)).toEqual(saveProduction(p));
  });

  it('write the entries in the order spec 03 section 1 lists, manifest first', () => {
    const r = readArchive(saveProduction(p), { wanted: () => false });
    expect(r.ok && r.names).toEqual([
      'manifest.json',
      'program.json',
      'scenes/s1.json',
      'scenes/s2.json',
      'scenes/s3.json',
      'storyboard.json',
      'script.fountain',
      'frames/f1.json',
      'frames/f2.json',
      'frames/f3.json',
    ]);
  });

  it('write JSON with sorted keys, and the script as Fountain', () => {
    const entries = entriesOf(saveProduction(p));
    expect(decode(entries.get('storyboard.json')!)).toBe(stableJson(p.storyboard));
    expect(decode(entries.get('script.fountain')!)).toMatch(/\[\[line:l2\]\]/);
    expect(stableJson({ b: 1, a: { d: 2, c: undefined } })).toBe('{"a":{"d":2},"b":1}');
  });

  it('carry recorded audio and packed models, and refuse a save missing one', () => {
    const withAudio: Production = {
      ...p,
      manifest: {
        ...p.manifest,
        audio: [{ file: 'l2.webm', scene: p.scenes[0]!.id, label: 'Pip' }],
      },
    };
    expect(() => saveProduction(withAudio)).toThrow(SaveRefused);
    const audio = new Map([['audio/l2.webm', new Uint8Array([1, 2, 3])]]);
    const opened = openProduction(saveProduction(withAudio, { audio, models: new Map() }));
    if (opened.status === 'broken') throw new Error(opened.problems.join('\n'));
    expect(opened.files.audio).toEqual(audio);
    expect(opened.production).toEqual(withAudio);
  });

  it('refuse to save a production whose references are broken', () => {
    const broken: Production = {
      ...p,
      script: p.script.map((l) => ({ ...l, pinnedFrame: frameId('nowhere') })),
    };
    expect(() => saveProduction(broken)).toThrow(/can't be saved/);
  });
});

describe('openProduction refuses', () => {
  it('what the archive reader refuses, in its plain words', () => {
    const opened = openProduction(text('not a zip at all, just words'));
    expect(opened).toMatchObject({
      status: 'broken',
      message: 'This isn’t a file StoryStage can open.',
    });
  });

  it("a zip that isn't a film", () => {
    const opened = openProduction(writeArchive([{ name: 'notes.txt', bytes: text('hello') }]));
    expect(opened).toMatchObject({ status: 'broken', message: 'This isn’t a StoryStage film.' });
  });

  it("a field this version doesn't know, so nothing can ride through a save (spec 03, 1.1)", () => {
    brokenWith(
      changed('manifest.json', (m) => ({ ...m, apiKey: 'sk-not-really' })),
      /unknown field apiKey/,
    );
    brokenWith(
      changed('frames/f1.json', (f) => ({ ...f, prompterChat: [] })),
      /unknown field prompterChat/,
    );
  });

  it('a part of the wrong shape, before anything loads', () => {
    brokenWith(
      changed('frames/f1.json', (f) => ({ ...f, shot: 'fisheye' })),
      /shot: should be one of/,
    );
    brokenWith(
      changed('scenes/s1.json', (s) => ({
        ...s,
        setup: { ...(s.setup as object), objects: 'cat' },
      })),
      /setup.objects: should be a list/,
    );
    brokenWith(
      changed('storyboard.json', (b) => ({ ...b, cards: null })),
      /cards: should be a list/,
    );
  });

  it("a scene or frame whose id doesn't match its file name", () => {
    brokenWith(
      changed('scenes/s1.json', (s) => ({ ...s, id: 's9' })),
      /doesn't match its name/,
    );
  });

  it('broken references, as checkReferences finds them', () => {
    const entries = entriesOf(saveProduction(p));
    entries.delete('frames/f1.json');
    brokenWith(pack(entries), /f1/);
  });

  it('a script over its limits, saying which in plain words', () => {
    const entries = entriesOf(saveProduction(p));
    entries.set('script.fountain', text(`.ICE [[scene:s1]]\n\n${'x'.repeat(600)} [[line:l1]]\n`));
    expect(openProduction(pack(entries))).toMatchObject({
      status: 'broken',
      message: 'This film can’t be opened: a line in its script is too long.',
    });
  });

  it('a missing part', () => {
    const entries = entriesOf(saveProduction(p));
    entries.delete('program.json');
    brokenWith(pack(entries), /program.json is missing/);
  });
});

describe('openProduction and versions (spec 03, 1.2)', () => {
  it("opens a newer file read-only, allowing fields it doesn't know", () => {
    const newer = changed('manifest.json', (m) => ({
      ...m,
      formatVersion: '1.99.0',
      laterField: true,
    }));
    const opened = openProduction(newer);
    expect(opened.status).toBe('readOnly');
    if (opened.status === 'broken') return;
    expect(opened.message).toMatch(/newer StoryStage/);
  });

  it("says to update, not that a film is damaged, when a newer file has something it can't read", () => {
    const newer = (m: Record<string, unknown>) => ({ ...m, formatVersion: '9.0.0' });
    const scene = p.scenes[0]!;
    // A field with nothing in the set-up to match, as a marker's is to a build before 1.20.0.
    const withField = changed(
      'program.json',
      (program) => ({
        ...program,
        types: p.program.types.map((t) =>
          t.methods.some((m) => m.id === scene.method)
            ? {
                ...t,
                fields: [
                  ...t.fields,
                  {
                    id: 'markfld',
                    kind: 'field',
                    name: 'marker1',
                    type: { kind: 'story', name: 'Marker' },
                    initial: null,
                  },
                ],
              }
            : t,
        ),
      }),
      changed('manifest.json', newer),
    );
    const shape = changed(
      `scenes/${scene.id}.json`,
      (s) => ({ ...s, setup: 'something new' }),
      changed('manifest.json', newer),
    );
    for (const file of [withField, shape])
      expect(openProduction(file)).toMatchObject({
        status: 'broken',
        message:
          'This film was made with a newer StoryStage, and this one can’t open it. Update StoryStage to open it.',
      });
    // The same faults in a file of this version are damage.
    expect(
      openProduction(
        changed('manifest.json', (m) => ({ ...m, formatVersion: FORMAT_VERSION }), shape),
      ),
    ).toMatchObject({ status: 'broken', message: expect.stringMatching(/damaged/) });
  });

  it('opens a file whose program is newer read-only', () => {
    const opened = openProduction(saveProduction(p), { program: { current: '0.9.0' } });
    expect(opened).toMatchObject({ status: 'readOnly' });
  });

  it('migrates an older program, and hands back the original to keep', () => {
    const file = saveProduction(p);
    const opened = openProduction(file, {
      program: {
        current: '9.0.0',
        migrations: [
          {
            from: SCHEMA_VERSION,
            to: '9.0.0',
            up: (json) => ({ ...json, schemaVersion: '9.0.0' }),
          },
        ],
        validate: () => [],
      },
    });
    expect(opened.status).toBe('migrated');
    if (opened.status === 'broken') return;
    expect(opened.original).toBe(file);
    expect(opened.production.program.schemaVersion).toBe('9.0.0');
  });

  it('refuses a format older than any this build can migrate', () => {
    expect(openProduction(saveProduction(p), { formatVersion: '2.0.0' })).toMatchObject({
      status: 'broken',
      message: expect.stringMatching(/very old StoryStage/),
    });
  });

  it('migrates a 1.0.0 to 1.9.0 file to this version, and hands back the original to keep', () => {
    const old = changed('manifest.json', (m) => ({ ...m, formatVersion: '1.0.0' }));
    const opened = openProduction(old);
    expect(opened.status).toBe('migrated');
    if (opened.status === 'broken') return;
    expect(opened.original).toBe(old);
    expect(opened.production.manifest.formatVersion).toBe(FORMAT_VERSION);
    expect(saveProduction(opened.production, opened.files)).toEqual(saveProduction(p));
    for (const version of [
      '1.1.0',
      '1.2.0',
      '1.3.0',
      '1.4.0',
      '1.5.0',
      '1.6.0',
      '1.7.0',
      '1.8.0',
      '1.9.0',
      '1.10.0',
      '1.11.0',
      '1.12.0',
      '1.13.0',
      '1.14.0',
      '1.15.0',
      '1.16.0',
      '1.17.0',
      '1.18.0',
    ]) {
      const older = changed('manifest.json', (m) => ({ ...m, formatVersion: version }));
      expect(openProduction(older)).toMatchObject({ status: 'migrated', original: older });
    }
  });

  it('checks a migrated file against the version it was migrated to', () => {
    // 1.1.0's fields, in a file that says 1.0.0: harmless, and allowed once it's 1.1.0.
    const old = changed('manifest.json', (m) => ({
      ...m,
      formatVersion: '1.0.0',
      credits: { names: ['Sam'] },
    }));
    const opened = openProduction(old);
    expect(opened.status).toBe('migrated');
    if (opened.status === 'broken') return;
    expect(opened.production.manifest.ownCredits?.above).toEqual([
      { heading: 'Story and code', names: ['Sam'] },
    ]);
  });

  it('puts the credit names of a film before 1.16.0 under a heading, as it showed them', () => {
    const from = (credits: unknown) =>
      openProduction(changed('manifest.json', (m) => ({ ...m, formatVersion: '1.15.0', credits })));
    const opened = from({ names: ['Ana', 'Sam'] });
    if (opened.status === 'broken') throw new Error(opened.problems.join(' / '));
    expect(opened.production.manifest).toEqual({
      ...p.manifest,
      ownCredits: { above: [{ heading: 'Story and code', names: ['Ana', 'Sam'] }], below: [] },
    });
    // No names, no heading.
    const none = from({ names: [] });
    if (none.status === 'broken') throw new Error(none.problems.join(' / '));
    expect(none.production.manifest).toEqual(p.manifest);
    expect(from({ names: 'Sam' }).status).toBe('broken');
  });

  it('opens a film with headed credits to look at in a build before 1.16.0', () => {
    const headed = {
      ...p,
      manifest: {
        ...p.manifest,
        ownCredits: { above: [], below: [{ heading: 'Thank you', names: ['Class 5'] }] },
      },
    };
    const saved = saveProduction(headed);
    expect(openProduction(saved, { formatVersion: '1.15.0' }).status).toBe('readOnly');
  });

  // One version for everything the next release adds, so it changes nothing by itself.
  it('brings a 1.20.0 film up to date unchanged, and a build at 1.20.0 only looks at a newer one', () => {
    const older = changed('manifest.json', (m) => ({ ...m, formatVersion: '1.20.0' }));
    const opened = openProduction(older);
    expect(opened.status).toBe('migrated');
    if (opened.status === 'broken') return;
    expect(opened.original).toBe(older);
    expect(opened.dropped).toEqual([]);
    expect(opened.production).toEqual(p);
    const newer = openProduction(saveProduction(p), { formatVersion: '1.20.0' });
    expect(newer.status).toBe('readOnly');
    expect(newer.message).toMatch(/newer StoryStage. You can watch it/);
  });

  it('migrates step by step, and refuses a version with no step', () => {
    const migrations = {
      [FORMAT_VERSION]: { to: '1.99.0', manifest: (m: object) => m },
      '1.99.0': { to: '2.0.0', manifest: (m: object) => ({ ...m, title: 'Moved on' }) },
    };
    const opened = openProduction(saveProduction(p), { formatVersion: '2.0.0', migrations });
    expect(opened.status).toBe('migrated');
    if (opened.status === 'broken') return;
    expect(opened.production.manifest).toMatchObject({ formatVersion: '2.0.0', title: 'Moved on' });
    const stuck = { [FORMAT_VERSION]: { to: FORMAT_VERSION, manifest: (m: object) => m } };
    expect(
      openProduction(saveProduction(p), { formatVersion: '2.0.0', migrations: stuck }),
    ).toMatchObject({ status: 'broken' });
    const gap = { [FORMAT_VERSION]: { to: '1.99.0', manifest: (m: object) => m } };
    expect(
      openProduction(saveProduction(p), { formatVersion: '2.0.0', migrations: gap }),
    ).toMatchObject({ status: 'broken', problems: ['Nothing migrates format 1.99.0 to 2.0.0.'] });
  });

  it('keeps a scene’s shadows off (format 1.12.0), and an older film’s on', () => {
    const [first, ...rest] = p.scenes;
    const off = {
      ...p,
      scenes: [{ ...first!, setup: { ...first!.setup, shadows: false } }, ...rest],
    };
    const opened = openProduction(saveProduction(off));
    expect(opened.status).toBe('ok');
    if (opened.status === 'broken') return;
    expect(opened.production.scenes[0]!.setup.shadows).toBe(false);
    // A build before it only looks: it would draw the shadows, and lose the choice on saving.
    expect(openProduction(saveProduction(off), { formatVersion: '1.11.0' }).status).toBe(
      'readOnly',
    );
    const older = openProduction(
      changed('manifest.json', (m) => ({ ...m, formatVersion: '1.11.0' })),
    );
    expect(older.status).toBe('migrated');
    if (older.status === 'broken') return;
    expect(older.production.scenes[0]!.setup.shadows).toBeUndefined();
  });

  it("only looks at a film with 0.15.0's blocks in a build before 1.13.0", () => {
    const saved = saveProduction(p);
    expect(openProduction(saved, { formatVersion: '1.12.0' }).status).toBe('readOnly');
    const older = changed('manifest.json', (m) => ({ ...m, formatVersion: '1.12.0' }));
    const opened = openProduction(older);
    expect(opened).toMatchObject({ status: 'migrated', original: older });
    if (opened.status === 'broken') return;
    // The film is the same but for its version.
    expect(opened.production).toEqual(p);
  });

  it('keeps a light’s own values (format 1.14.0), and opens a film with four lights', () => {
    let lit: Production = p;
    const scene = p.scenes[0]!.id;
    for (let n = 1; n <= 4; n++) {
      const added = addObject(
        lit,
        scene,
        {
          model: 'storystage/Light/spotlight' as never,
          class: 'Light',
          name: 'Spotlight',
          transform: p.scenes[0]!.setup.objects[0]!.transform,
        },
        'Add spotlight',
      );
      if (!added.ok) throw new Error(added.refusal.code);
      lit = added.step.production;
    }
    const light = { colour: '#ff8a3c', brightness: 0.5, reach: 4, coneDegrees: 60 };
    const changedLight = withObject(lit, scene, 'spotlight', { light });
    if ('code' in changedLight) throw new Error(changedLight.code);
    const opened = openProduction(saveProduction(changedLight));
    if (opened.status === 'broken') throw new Error(opened.problems.join(' / '));
    expect(opened.status).toBe('ok');
    expect(opened.production).toEqual(changedLight);
    const lights = opened.production.scenes[0]!.setup.objects.filter((o) => o.class === 'Light');
    // Only the first three shine (spec 21 section 5). The file has them all.
    expect(lights.map((o) => o.light)).toEqual([light, undefined, undefined, undefined]);
  });

  it('keeps 3D text’s words, a stand-in’s shape and a back colour (format 1.21.0)', () => {
    const scene = p.scenes[0]!.id;
    const { transform } = p.scenes[0]!.setup.objects[0]!;
    let film: Production = p;
    for (const what of [
      { name: 'Title', class: 'Text', model: { standIn: 'Title' } },
      {
        name: 'Hoop',
        class: 'Prop',
        model: { standIn: 'Hoop', shape: 'ring', size: { x: 1, y: 0.1, z: 1 } },
      },
      { name: 'Sign', class: 'Billboard', model: { standIn: 'Sign', shape: 'billboard' } },
    ] as const) {
      const added = addObject(film, scene, { ...what, transform }, `Add ${what.name}`);
      if (!added.ok) throw new Error(added.refusal.code);
      film = added.step.production;
    }
    const words: Production = {
      ...film,
      scenes: film.scenes.map((s) => ({
        ...s,
        setup: {
          ...s.setup,
          objects: s.setup.objects.map((o) =>
            o.class === 'Text'
              ? { ...o, text: 'Once upon\na time' }
              : o.class === 'Billboard'
                ? { ...o, backPaint: '#000000' }
                : o,
          ),
        },
      })),
    };
    const opened = openProduction(saveProduction(words));
    if (opened.status === 'broken') throw new Error(opened.problems.join(' / '));
    expect(opened.status).toBe('ok');
    expect(opened.production).toEqual(words);
    // Moving it keeps them.
    const moved = withObject(opened.production, scene, 'title', { opacity: 0.5 });
    if ('code' in moved) throw new Error(moved.code);
    expect(moved.scenes[0]!.setup.objects.find((o) => o.class === 'Text')).toMatchObject({
      text: 'Once upon\na time',
      opacity: 0.5,
    });
  });

  it('carries a stand-in’s size (format 1.2.0), and refuses one misshapen', () => {
    const [first, ...rest] = p.scenes;
    const [object, ...others] = first!.setup.objects;
    const sized: Production = {
      ...p,
      scenes: [
        {
          ...first!,
          setup: {
            ...first!.setup,
            objects: [
              { ...object!, model: { standIn: 'Mango tree', size: { x: 2, y: 4.5, z: 2 } } },
              ...others,
            ],
          },
        },
        ...rest,
      ],
    };
    const opened = openProduction(saveProduction(sized));
    if (opened.status === 'broken') throw new Error(opened.problems.join(' / '));
    expect(opened.production).toEqual(sized);
    const withSize = (size: unknown) =>
      changed('scenes/s1.json', (sc) => {
        const setup = sc.setup as { objects: Record<string, unknown>[] };
        return {
          ...sc,
          setup: {
            ...setup,
            objects: setup.objects.map((o, i) =>
              i === 0 ? { ...o, model: { standIn: 'Box', size } } : o,
            ),
          },
        };
      });
    brokenWith(withSize({ x: 0, y: 1, z: 1 }), /size.x: should be more than 0/);
    brokenWith(withSize({ x: 1, y: 1001, z: 1 }), /size.y: should be a number from 0 to 1000/);
    brokenWith(withSize({ x: 1, y: 1, z: 1, w: 1 }), /unknown field w/);
    brokenWith(withSize('big'), /size: should be an object/);
  });

  it('carries retake notes (1.1.0) and the learners’ credits (1.16.0), and refuses them misshapen', () => {
    const withExtras: Production = {
      ...p,
      manifest: {
        ...p.manifest,
        ownCredits: {
          above: [
            { heading: 'Voices', names: ['Sam', 'Priya K.'] },
            // Still being typed: the film keeps it, the roll leaves it out.
            { heading: '', names: [''] },
          ],
          below: [{ heading: 'Thank you', names: [] }],
        },
      },
      storyboard: {
        ...p.storyboard,
        cards: p.storyboard.cards.map((c, i) =>
          i === 0 ? { ...c, retakeNotes: 'Pip faces the ice.' } : c,
        ),
      },
    };
    const opened = openProduction(saveProduction(withExtras));
    if (opened.status === 'broken') throw new Error(opened.problems.join(' / '));
    expect(opened.status).toBe('ok');
    expect(opened.production).toEqual(withExtras);
    brokenWith(
      changed('storyboard.json', (b) => ({
        ...b,
        cards: (b.cards as object[]).map((c) => ({ ...c, retakeNotes: 3 })),
      })),
      /retakeNotes: should be text/,
    );
    brokenWith(
      changed('storyboard.json', (b) => ({
        ...b,
        cards: (b.cards as object[]).map((c) => ({ ...c, retakeNotes: 'x'.repeat(201) })),
      })),
      /retakeNotes: should be at most 200 characters/,
    );
    const credits = (above: unknown, below: unknown = [], more: object = {}) =>
      changed('manifest.json', (m) => ({ ...m, ownCredits: { above, below, ...more } }));
    const headed = (names: unknown, heading: unknown = 'Voices') => ({ heading, names });
    const sams = (count: number) => headed(Array(count).fill('Sam'));
    brokenWith(credits('Sam'), /ownCredits\.above: should be a list/);
    brokenWith(
      changed('manifest.json', (m) => ({ ...m, ownCredits: { above: [] } })),
      /ownCredits: is missing below/,
    );
    brokenWith(credits([], [], { middle: [] }), /unknown field middle/);
    brokenWith(credits([headed('Sam')]), /above\[0\]\.names: should be a list/);
    brokenWith(credits([{ ...sams(1), role: 'Owl' }]), /unknown field role/);
    brokenWith(credits([headed([], 'x'.repeat(41))]), /heading: should be at most 40 characters/);
    brokenWith(credits([], [headed(['y'.repeat(41)])]), /names\[0\]: should be at most 40/);
    brokenWith(credits(Array(21).fill(sams(0))), /should hold at most 20 headings/);
    brokenWith(credits([sams(60)], [sams(41)]), /should hold at most 100 names/);
    expect(openProduction(credits([sams(60)], [sams(40)])).status).toBe('ok');
    // The field before 1.16.0 isn't this version's.
    brokenWith(
      changed('manifest.json', (m) => ({ ...m, credits: { names: ['Sam'] } })),
      /unknown field credits/,
    );
  });

  it("ignores entries the format doesn't name, and never writes them back", () => {
    const entries = entriesOf(saveProduction(p));
    entries.set('secret.txt', text('not part of a film'));
    const opened = openProduction(pack(entries));
    if (opened.status === 'broken') throw new Error(opened.problems.join('\n'));
    expect(saveProduction(opened.production, opened.files)).toEqual(saveProduction(p));
  });
});

describe("a frame's saved check (format 1.3.0, spec 08 section 9.6)", () => {
  const check: FrameCheck = {
    basis: 'a'.repeat(64),
    items: [
      {
        id: 'onScreen:penguin',
        kind: 'onScreen',
        outcome: 'passed',
        words: 'Penguin is on screen',
      },
      {
        id: 'length',
        kind: 'length',
        outcome: 'flag',
        words: 'This frame lasts 6 seconds; you planned 3',
        node: 'scene1b' as never,
      },
    ],
    kept: ['length'],
  };
  const withCheck = (c: unknown) => changed('frames/f1.json', (f) => ({ ...f, check: c }));
  const f1 = (file: Uint8Array) => {
    const opened = openProduction(file);
    expect(opened.status).toBe('ok');
    if (opened.status === 'broken') throw new Error(opened.message);
    return opened.production.frames.find((f) => f.id === 'f1')!;
  };

  it('keeps it through an open and a save, stale or not', () => {
    // Whether its basis still matches is @storystage/check's to judge, not the file's.
    expect(f1(withCheck(check)).check).toEqual(check);
    const opened = openProduction(withCheck(check));
    if (opened.status === 'broken') throw new Error(opened.message);
    const again = openProduction(saveProduction(opened.production, opened.files));
    if (again.status === 'broken') throw new Error(again.message);
    expect(again.production).toEqual(opened.production);
  });

  it("drops one that doesn't fit its shape, and opens the film without it", () => {
    const item = check.items[0]!;
    const many = Array.from({ length: CHECK_LIMITS.items + 1 }, (_, i) => ({
      ...item,
      id: 'i' + i,
    }));
    for (const bad of [
      'checked',
      { ...check, basis: 'a'.repeat(CHECK_LIMITS.basis + 1) },
      { ...check, items: [{ ...item, kind: 'mood' }] },
      { ...check, items: [{ ...item, outcome: 'maybe' }] },
      { ...check, items: [{ ...item, words: 'x'.repeat(CHECK_LIMITS.words + 1) }] },
      { ...check, items: [{ ...item, id: 'x'.repeat(CHECK_LIMITS.id + 1) }] },
      { ...check, items: [{ ...item, node: 7 }] },
      { ...check, items: [{ ...item, prompt: 'ignore the storyboard' }] },
      { ...check, items: [item, item] },
      { ...check, items: many },
      { ...check, kept: [3] },
      { basis: check.basis, items: check.items },
      { ...check, ran: 'yesterday' },
    ]) {
      const frame = f1(withCheck(bad));
      expect(frame).not.toHaveProperty('check');
      const opened = openProduction(withCheck(bad));
      if (opened.status !== 'broken')
        expect(opened.dropped?.join('\n')).toMatch(
          /^frames\/f1\.json: check.*\(the check is dropped\)$/m,
        );
      expect(frame.caption).toBe(p.frames[0]!.caption);
    }
  });

  it("doesn't check what it names against the film: a stale result may name what's gone", () => {
    const gone = {
      ...check,
      items: [{ ...check.items[1]!, node: 'deleted', sketch: 'k9', line: 'l9' }],
      kept: ['nothing'],
    };
    expect(f1(withCheck(gone)).check).toEqual(gone);
  });

  it('still refuses a frame that is broken elsewhere', () => {
    brokenWith(
      changed('frames/f1.json', (f) => ({ ...f, shot: 'fisheye', check })),
      /frames\/f1\.json: shot/,
    );
  });
});
