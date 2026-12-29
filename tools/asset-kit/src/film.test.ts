/** The film tool's own steps, on the two examples the plugin ships. */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { APP_WORDS } from './film/app-words.ts';
import { STAND_INS, exactly } from './film/video.ts';
import { codeOf, gate, readReview } from './film/approval.ts';
import { NO_AI, withoutNoAi, type CatalogueItem } from './film/catalogue.ts';
import { AI_NOTE, SETTLE, codeFilm, vanishes, type FilmScript } from './film/code.ts';
import { draw, outsideRoom, rotationOf } from './film/layout.ts';
import { fetchFiles } from './film/models.ts';
import { mp4Problems, readMp4 } from './film/mp4.ts';
import { objectName, planFilm, readScript, type FilmPlan } from './film/plan.ts';
import { makeFilm } from './film/film.ts';
import { credits, inStoryStage } from './film/review.ts';
import { MARK_EVERY_PICTURE, REVIEW_MARK } from './film/review-mark.ts';

const example = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../plugin/examples/${path}`, import.meta.url)), 'utf8');
/** The examples' code is plain JavaScript, as Claude writes it. */
const codeIn = async (path: string) =>
  (
    (await import(new URL(`../plugin/examples/${path}`, import.meta.url).href)) as {
      default: FilmScript;
    }
  ).default;
const LINEAR = {
  plan: () => JSON.parse(example('linear/film.json')) as FilmPlan,
  words: example('linear/The Light on the Cliff.fountain'),
  code: await codeIn('linear/film.mjs'),
};
const PLAY = {
  plan: () => JSON.parse(example('interactive/film.json')) as FilmPlan,
  words: example('interactive/The Sleeping Cave.fountain'),
  code: await codeIn('interactive/film.mjs'),
};

const ARMS = ['neck', 'head', 'chest', 'spine', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot'];
const PAWS = ['frontLeft', 'frontRight', 'backLeft', 'backRight'].flatMap((leg) => [
  `${leg}${leg.startsWith('front') ? 'Shoulder' : 'Hip'}`,
  `${leg}Knee`,
]);
/** Backstage, as far as the examples need it. */
const find = (model: string): CatalogueItem | string => {
  const kind = /^osa\/|makehuman/.test(model)
    ? 'Biped'
    : ((
        [
          [/gull/, 'Flyer'],
          [/bear$/, 'Quadruped'],
          [/boat/, 'Transport'],
          [/(lamp|fire|spot)light$/, 'Light'],
        ] as const
      ).find(([like]) => like.test(model))?.[1] ?? null);
  if (/nothing/.test(model)) return `There's no "${model}" in Backstage.`;
  return {
    id: model,
    name: model.split('/').at(-1)!,
    section: kind === 'Biped' ? 'cast' : 'props',
    class: kind ?? 'Prop',
    size: { width: 0.5, height: 1.5, depth: 0.5 },
    poses: [],
    about: '',
    themes: [],
    credit: '',
    file: `${model}.glb`,
    joints: kind === 'Biped' ? ARMS : kind ? [...PAWS, 'neck', 'head', 'leftWingShoulder'] : null,
    ...(kind === 'Biped' ? { faces: ['happy', 'sad', 'angry', 'surprised'] } : {}),
  } as unknown as CatalogueItem;
};
const sounds = new Map(
  [...JSON.stringify([linearText(), playText()]).matchAll(/[\w-]+\/(Effect|Music)\/[\w-]+/g)].map(
    ([id]) => [id, /rain|sea$|\/fire$|Music/.test(id) ? 60 : 1] as const,
  ),
);
function linearText() {
  return example('linear/film.mjs');
}
function playText() {
  return example('interactive/film.mjs');
}

const planned = (e: { plan: () => FilmPlan; words: string }, change?: (p: FilmPlan) => void) => {
  const plan = e.plan();
  change?.(plan);
  return planFilm(plan, readScript(e.words).script!, find);
};
/** A plan's fields, for a test to change. */
type Open<T> = T extends readonly (infer U)[]
  ? Open<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Open<T[K]> }
    : T;
const open = (p: FilmPlan) => p as unknown as Open<FilmPlan>;

describe('the storyboard', () => {
  test('both examples are planned with nothing wrong', () => {
    for (const e of [LINEAR, PLAY]) expect(planned(e).problems).toEqual([]);
  });
  test("the viewer's notes are read, and taken out of the script", () => {
    const { script, notes } = readScript(PLAY.words);
    expect(notes.map((n) => [n.scene, n.words])).toEqual([
      [0, 'clicks the bear to wake it gently'],
      [0, 'clicks the golden stone to look closer'],
    ]);
    expect(JSON.stringify(script)).not.toMatch(/Viewer/);
  });
  test('a line of speech on no frame, and a model that is not there, are named', () => {
    const { problems } = planned(LINEAR, (p) => {
      open(p).cast[3]!.model = 'nothing/here';
      open(p).scenes[0]!.frames[2]!.lines = [4];
    });
    expect(problems.join('\n')).toMatch(/There's no "nothing\/here"/);
    expect(problems.join('\n')).toMatch(/line 5 \(JUNO: "Then we'll make a light/);
  });
  test('what is hidden in a frame is left out of its drawing, and a wrong name is caught', () => {
    const hide = (name: string) => (p: FilmPlan) => {
      for (const f of open(p).scenes[0]!.frames) f.hidden = [name];
    };
    const fires = (change?: (p: FilmPlan) => void) => {
      const scene = planned(LINEAR, change).film!.scenes[0]!;
      return scene.frames
        .filter((f) => draw(scene, f).sketches.some((s) => s.id.endsWith('-flames')))
        .map((f) => f.plan.name);
    };
    const showAll = (p: FilmPlan) => {
      for (const f of open(p).scenes[0]!.frames) delete f.hidden;
    };
    // The example's fire is lit in 1.5.
    expect(fires()).toEqual(fires(showAll).filter((n) => n >= '1.5'));
    expect(fires(showAll)).toContain('1.1');
    expect(planned(LINEAR, hide('no such')).problems.join()).toMatch(/hides no such/);
    expect(planned(LINEAR, hide('Juno')).problems.join()).toMatch(
      /is a shot of Juno, who is hidden/,
    );
  });
  test('a narrator is heard, with no model and no place', () => {
    const narrated = (p: FilmPlan) => {
      open(p).cast[1] = { name: 'Nan', unseen: true, voice: { preset: 'woman' } };
      for (const s of open(p).scenes)
        for (const f of s.frames) {
          delete f.places?.Nan;
          f.on = f.on.filter((o) => o !== 'Nan');
          if (!f.on.length) f.on = ['Juno'];
          if (f.name === '3.1') delete f.places!.Juno;
        }
    };
    const { problems, film } = planned(LINEAR, narrated);
    expect(problems.filter((p) => /nan/i.test(p))).toEqual([]);
    expect(film?.scenes.map((s) => s.unseen)).toEqual([['nan'], [], ['nan']]);
  });
  test('a camera outside the room is caught, on the drawing and at the start of its move', () => {
    const indoors = (p: FilmPlan) => {
      open(p).scenes[0]!.ground = 'room';
    };
    const { film } = planned(LINEAR, indoors);
    const scene = film!.scenes[0]!;
    const at = (z: number) => ({
      position: { x: 0, y: 1.5, z },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      scale: { x: 1, y: 1, z: 1 },
    });
    expect(outsideRoom(scene, at(-4))).toBe(false);
    expect(outsideRoom(scene, at(-6))).toBe(true);
    const outdoors = planned(LINEAR).film!.scenes[0]!;
    expect(outsideRoom(outdoors, at(-6))).toBe(false);
  });
  test('a lean tips somebody the way they face, and what they wear goes with them', () => {
    const leaning = rotationOf(90, 30);
    // Up, turned by it: over to the picture's right, which is the stage's -x.
    const { x, y, z, w } = leaning;
    const up = { x: 2 * (x * y - z * w), y: 1 - 2 * (x * x + z * z) };
    expect(up.x).toBeCloseTo(-0.5);
    expect(up.y).toBeCloseTo(Math.cos(Math.PI / 6));
  });
  test('turning to somebody is worked out from where they both are', () => {
    const { film } = planned(LINEAR);
    const nan = film!.scenes[0]!.frames[4]!.places.get('nan')!;
    // From [2.5, 2] to the logs at [3.2, 1]: a little to the picture's right.
    expect(nan.turn).toBe(35);
  });
  test('names in the film', () => {
    expect(objectName('OLD TOM')).toBe('oldTom');
    expect(objectName('blueCrystals')).toBe('blueCrystals');
    expect(objectName('log 1')).toBe('log1');
  });
  test('a scene nobody can reach, an ending that runs on, and one click for two things', () => {
    const { problems } = planned(PLAY, (p) => {
      const cave = open(p).scenes[0]!.viewer!;
      cave[1]!.goes = 'friends';
      cave[1]!.event = { click: ['Bear'] };
      delete open(p).scenes[1]!.viewer;
    });
    const all = problems.join('\n');
    expect(all).toMatch(/Scene sneeze: no path leads to it/);
    expect(all).toMatch(/clicking bear is wake's already/);
    expect(all).toMatch(/is an ending with scenes after it/);
  });
});

test('the page for reviews credits every model once, and lights have no maker', () => {
  const made = { credit: 'A cat & a hat by Somebody (CC0)' };
  const html = credits([
    { name: 'Cat', ...made },
    { name: 'Hat', ...made },
    { name: 'Cat', ...made },
    { name: 'Lamplight', credit: '' },
  ]);
  expect(html).toContain('<b>Cat, Hat</b>: A cat &amp; a hat by Somebody (CC0)');
  expect(html.split('<li>').length - 1).toBe(1);
  expect(credits([])).toBe('');
});

describe('the finished film is made in StoryStage, by the person', () => {
  test('both pages send them there with the file, and the second says to export it there', () => {
    for (const kind of ['linear', 'interactive'] as const) {
      const board = inStoryStage({ stage: 'storyboard', kind, file: 'A & B.storystage' });
      const film = inStoryStage({ stage: 'film', kind, file: 'A & B.storystage' });
      for (const page of [board, film]) {
        expect(page).toContain('href="https://app.storystage.org/"');
        expect(page).toContain('A &amp; B.storystage');
      }
      expect(board).not.toContain('Export film');
      expect(film).toContain('<b>Export film</b>');
      expect(film).toContain(REVIEW_MARK);
    }
  });
  test("every picture of the kit's own video is marked in its top right corner", () => {
    const written: { words: string; x: number; y: number; align: string }[] = [];
    const encoded: unknown[] = [];
    class Pen {
      textAlign = '';
      drawn: unknown;
      drawImage(frame: unknown) {
        this.drawn = frame;
      }
      measureText = () => ({ width: 300 });
      fillRect() {}
      fillText(words: string, x: number, y: number) {
        written.push({ words, x, y, align: this.textAlign });
      }
    }
    const page = {
      __marked: -1,
      VideoEncoder: class {
        encode(frame: unknown, how: unknown) {
          encoded.push([frame, how]);
        }
      },
    };
    runInNewContext(MARK_EVERY_PICTURE, {
      window: page,
      OffscreenCanvas: class {
        pen = new Pen();
        width: number;
        height: number;
        constructor(width: number, height: number) {
          this.width = width;
          this.height = height;
        }
        getContext = () => this.pen;
      },
      VideoFrame: class {
        how: object;
        constructor(_: unknown, how: object) {
          this.how = how;
        }
        close() {}
      },
    });
    const encoder = new page.VideoEncoder();
    const frame = (timestamp: number) => ({ displayWidth: 1280, displayHeight: 720, timestamp });
    encoder.encode(frame(0), { keyFrame: true });
    encoder.encode(frame(33_333), { keyFrame: false });
    expect(page.__marked).toBe(2);
    expect(written).toHaveLength(2);
    for (const w of written) {
      expect(w.words).toBe(REVIEW_MARK);
      expect(w.align).toBe('right');
      expect(w.x).toBeGreaterThan(1200);
      expect(w.x).toBeLessThan(1280);
      expect(w.y).toBeLessThan(72);
    }
    // The marked copy is what's saved, at the same moment, never the picture it was made from.
    expect(encoded).toMatchObject([
      [{ how: { timestamp: 0 } }, { keyFrame: true }],
      [{ how: { timestamp: 33_333 } }, { keyFrame: false }],
    ]);
  });
});

describe('the approval', () => {
  const plan = LINEAR.plan();
  const code = codeOf(plan, LINEAR.words);
  const review = (decision: string) =>
    `My review of the storyboard: The Light on the Cliff\nCode: ${code}\nDECISION: ${decision}\nCOMMENT on 1.2: Closer, please\n`;
  test('is read from the page, with its comments', () => {
    expect(readReview(review('APPROVED'))).toEqual({
      stage: 'storyboard',
      code,
      approved: true,
      comments: [{ on: '1.2', words: 'Closer, please' }],
      recast: [],
    });
    const recast = readReview(`${review('APPROVED')}CAST Juno: use osa/leaf-boy\n`);
    expect(recast?.recast).toEqual(['Juno']);
    expect(readReview(review('NOT APPROVED yet'))?.approved).toBe(false);
    expect(readReview('Looks great, approved!')).toBeNull();
  });
  test('is taken back when they say something else of the same storyboard', () => {
    const said = (more: object) => gate({ ...readReview(review('APPROVED'))!, ...more }, code);
    expect(said({})).toMatchObject({ open: true, withdraw: false });
    expect(said({ approved: false })).toMatchObject({ open: false, withdraw: true });
    expect(said({ recast: ['Juno'] })).toMatchObject({ open: false, withdraw: true });
    // What they said of an older one changes nothing about this one.
    expect(said({ code: 'AAAA-AAAA' })).toMatchObject({ open: false, withdraw: false });
    expect(said({ code: 'AAAA-AAAA', approved: false })).toMatchObject({ withdraw: false });
  });
  test('holds when somebody stands elsewhere, and not when the story changes', () => {
    const other = (change: (p: Open<FilmPlan>) => void, words = LINEAR.words) => {
      const p = LINEAR.plan();
      change(open(p));
      return codeOf(p, words);
    };
    expect(other((p) => (p.scenes[0]!.frames[0]!.seconds = 9))).toBe(code);
    expect(other((p) => (p.scenes[0]!.frames[0]!.caption = 'Another'))).not.toBe(code);
    expect(other((p) => (p.scenes[0]!.frames[0]!.hidden = ['Juno']))).not.toBe(code);
    expect(other((p) => (p.cast[0]!.model = 'osa/other'))).not.toBe(code);
    expect(other(() => undefined, `${LINEAR.words}\nMore.`)).not.toBe(code);
  });
});

describe('what the kit offers', () => {
  test("leaves out what its maker doesn't want used with AI", () => {
    const items = [...NO_AI, 'osa/Biped/juanita'].map((id) => ({ id }));
    const kept = withoutNoAi({ items } as unknown as Parameters<typeof withoutNoAi>[0]);
    expect(kept.items.map((i) => i.id)).toEqual(['osa/Biped/juanita']);
  });
  test('says to wait when GitHub is busy, and never that the internet is missing', async () => {
    const busy = () => Promise.resolve(new Response('', { status: 429 }));
    const c = { repository: 'a/b', commit: 'c', items: [], sounds: [] };
    await expect(fetchFiles(['no/such.glb'], c, 'no such folder', busy)).rejects.toThrow(
      /Wait a few minutes/,
    );
  });
});

describe('the production', () => {
  const coded = (e: typeof LINEAR, code = e.code) => codeFilm(planned(e).film!, code, find, sounds);
  const scene = (name: string, more: object): FilmScript => ({
    ...PLAY.code,
    scenes: { ...PLAY.code.scenes, [name]: { ...PLAY.code.scenes[name]!, ...more } },
  });
  test('both examples are coded, and every frame moves', () => {
    for (const e of [LINEAR, PLAY]) {
      const { problems, rich } = coded(e);
      expect(problems).toEqual([]);
      for (const [name, r] of rich) expect(r.camera, name).not.toEqual([]);
    }
  });
  test('neither example uses one of Alice\u2019s models, since anyone may see them', () => {
    for (const e of [LINEAR, PLAY]) expect(JSON.stringify(e.plan())).not.toContain('alice/');
  });
  test('a starting place can leave out the spot, and give the height alone', () => {
    const { production } = makeFilm(planned(PLAY).film!, coded(PLAY));
    // The bear lies lower than it stands, and gets up in 2.1.
    expect(JSON.stringify(production)).toContain('-0.37');
  });
  test('somebody whose joints turn the other way gets the opposite word, and bends the same', () => {
    const words = { chest: [-1, -3, 2] as const };
    const turned = (model: string) => {
      const item = find(model);
      return typeof item === 'string' ? item : { ...item, words };
    };
    const made = (f: typeof find) => {
      const { film } = planFilm(LINEAR.plan(), readScript(LINEAR.words).script!, f);
      return JSON.stringify(makeFilm(film!, codeFilm(film!, LINEAR.code, f, sounds)).production);
    };
    const bends = (all: string) => all.match(/"value":"(forward|backward)"/g);
    // Nan bends down to the lamp in the example.
    expect(bends(made(find))![0]).toContain('forward');
    expect(bends(made(turned))![0]).toContain('backward');
  });
  test('a bird spreads its wings to fly, and folds them as it lands', () => {
    const { production } = makeFilm(planned(LINEAR).film!, coded(LINEAR));
    const all = JSON.stringify(production);
    // It lands in 3.1, and takes off again in 3.3.
    expect(all.split('"spreadWings"').length - 1).toBe(2);
    expect(all.split('"foldWings"').length - 1).toBe(1);
  });
  test('a cut stands for a moment before anybody walks in it', () => {
    const { production } = makeFilm(planned(LINEAR).film!, coded(LINEAR));
    const calls = [...JSON.stringify(production).matchAll(/"name":"(\w+)"|"value":([\d.]+)/g)].map(
      (m) => m[1] ?? m[2]!,
    );
    const waits = calls.flatMap((c, i) =>
      c === 'delay' && calls[i + 1] === `${SETTLE}` ? [i] : [],
    );
    // Juno and Nan run in 1.2 and 1.4: S4 saw one take no time at all, and the other 0.1 seconds.
    const runs = calls.flatMap((c, i) => (c === 'runTo' ? [i] : []));
    expect(runs).toHaveLength(3);
    expect(waits[0]).toBeLessThan(runs[0]!);
    expect(waits[1]).toBeLessThan(runs[1]!);
    expect(waits[1]).toBeGreaterThan(runs[0]!);
  });
  test('somebody who vanishes on purpose has not walked off by mistake', () => {
    const vanish = (write: (s: never) => unknown[]) => {
      const frames = { ...PLAY.code.scenes.cave!.frames, '1.1': write };
      return coded(PLAY, scene('cave', { frames })).rich.get('1.1')!.gone;
    };
    const gone = vanish((s) => [at(s).show('Bear', 0, 1)]);
    expect(vanishes('Bear walks off camera during this frame', gone)).toBe(true);
    expect(vanishes('Beard walks off camera during this frame', gone)).toBe(false);
    const back = vanish((s) => [at(s).show('Bear', 0, 1), at(s).show('Bear', 1, 1)]);
    expect(vanishes('Bear walks off camera during this frame', back)).toBe(false);
  });
  test('every scene and every answer to the viewer says it was made with AI', () => {
    const { production } = makeFilm(planned(PLAY).film!, coded(PLAY));
    // Three scenes, and the five things the viewer can do in them.
    expect(JSON.stringify(production).split(AI_NOTE).length - 1).toBe(8);
  });
  test.each([
    ['a face that cannot move', (s: never) => at(s).face('Bear', 'happy'), /showExpression|face/],
    [
      'an unknown name',
      (s: never) => at(s).effect('Ghost', 'smoke'),
      /Frame 1\.1: there's no Ghost/,
    ],
    ['an unknown sound', (s: never) => at(s).sound('none/Effect/none'), /no sound "none/],
    ['a brightness over 1', (s: never) => at(s).light('lantern', { brightness: 5 }), /brightness/],
  ])('%s is refused, with its frame', (_, write, words) => {
    const frames = { ...PLAY.code.scenes.cave!.frames, '1.1': (s: never) => [write(s)] };
    expect(coded(PLAY, scene('cave', { frames })).problems.join('\n')).toMatch(words);
  });
  test('a long sound under a scene that waits is refused', () => {
    const { problems } = coded(PLAY, scene('cave', { ambience: ['freesound/Effect/heavy-rain'] }));
    expect(problems.join('\n')).toMatch(/waits for the viewer, and .* lasts 60 seconds/);
  });
});
const at = (s: never) =>
  s as unknown as Record<
    'face' | 'effect' | 'sound' | 'light' | 'show',
    (...a: unknown[]) => never
  >;

describe('the words the video step finds its way by', () => {
  const file = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
  const strings = Object.fromEntries(
    ['apps/studio', 'packages/screening', 'packages/ui'].map((at) => [
      at.split('/')[1]!,
      JSON.parse(file(`${at}/src/strings/en-GB.json`)) as Record<string, string>,
    ]),
  );
  const starts = (words: string, message: string) => message.startsWith(words);
  const just = (words: string, message: string) => message === words;
  const has = (words: string, message: string) => message.replaceAll('\u2019', "'").includes(words);
  // Where the app keeps each, and how much of the message the video step looks for.
  // `chooseFolder` isn't among them: only a web app from before 11.11 has it, which asks once the
  // film is made. Kits up to 0.4.0 need it, so a kit that works with both is out before 11.11 is.
  const WHERE: Record<
    Exclude<keyof typeof APP_WORDS, 'chooseFolder'>,
    [how: (words: string, message: string) => boolean, ...messages: string[]]
  > = {
    filmMenu: [starts, 'studio film.menu', 'studio film.menuOf'],
    openCopy: [starts, 'studio film.openCopy'],
    production: [just, 'ui mode.production'],
    voices: [just, 'studio voices.download'],
    voicesComing: [starts, 'studio voices.downloading'],
    voicesNone: [starts, 'studio production.voices.unavailable'],
    screening: [just, 'ui mode.screening'],
    exportFilm: [
      just,
      'studio screening.export',
      'screening export.title',
      'screening export.start',
    ],
    titleCard: [starts, 'screening export.titleCard'],
    checkGood: [starts, 'screening export.noFlags'],
    checkFound: [starts, 'screening export.flags.one', 'screening export.flags.other'],
    checkFailed: [starts, 'screening export.checkFailed'],
    refused: [has, 'screening export.refused'],
    saved: [has, 'screening export.done'],
    untitled: [just, 'studio storyboard.untitled'],
    notNow: [just, 'studio production.fromStoryboard.notNow'],
    play: [just, 'studio screening.play', 'screening roughCut.play'],
    saveCopy: [just, 'studio film.saveCopy'],
    print: [just, 'studio storyboard.print'],
    exportScript: [just, 'studio storyboard.export'],
  };
  test.each(Object.entries(WHERE))(
    'the app still says its %s: every kit already downloaded depends on it',
    (word, [how, ...messages]) => {
      for (const message of messages) {
        const [at, key] = message.split(' ') as [string, string];
        const words = APP_WORDS[word as keyof typeof APP_WORDS];
        const now = strings[at]![key];
        expect(now, message).toBeDefined();
        expect(
          how(words, now!),
          `${message} is now \u201c${now}\u201d, not \u201c${words}\u201d`,
        ).toBe(true);
      }
    },
  );
  test('it knows the film is open by its title, whatever is in it', () => {
    for (const title of ['Who took the apple? (part 1)', 'A+B  [again]', 'C:\\ $5.00 ^ | {x}*', ''])
      expect(`Film: ${title.replace(/\s+/g, ' ')}`).toMatch(
        new RegExp(`^${APP_WORDS.filmMenu}${exactly(title)}`, 'i'),
      );
    expect('Film: Who took the appl').not.toMatch(
      new RegExp(`^${APP_WORDS.filmMenu}${exactly('Who took the apple?')}`, 'i'),
    );
  });
  test('its folder takes a film whole at the end, or in pieces that go back over the start', async () => {
    type Folder = {
      getFileHandle(
        name: string,
        options?: { create: boolean },
      ): Promise<{
        createWritable(): Promise<{ write(part: unknown): Promise<void>; close(): Promise<void> }>;
      }>;
    };
    const page = {} as { showDirectoryPicker(): Promise<Folder>; __saved: Map<string, Blob> };
    new Function('window', STAND_INS)(page);
    const folder = await page.showDirectoryPicker();
    await expect(folder.getFileHandle('Our film.mp4')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    const film = async (name: string, ...parts: unknown[]) => {
      const to = await (await folder.getFileHandle(name, { create: true })).createWritable();
      for (const part of parts) await to.write(part);
      await to.close();
      return [...new Uint8Array(await page.__saved.get('.mp4')!.arrayBuffer())];
    };
    const at = (position: number, ...data: number[]) => ({
      type: 'write',
      position,
      data: new Uint8Array(data),
    });
    expect(await film('Our film.mp4', new Uint8Array([1, 2]), new Uint8Array([3]))).toEqual([
      1, 2, 3,
    ]);
    expect(
      await film(
        'Our film (2).mp4',
        at(0, 0, 0, 3),
        at(3, 4, 0),
        at(0, 1, 2),
        at(4, 5, 6),
        at(6, 7),
      ),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
    await expect(folder.getFileHandle('Our film.mp4')).resolves.toBeTruthy();
  });
  test('it looks for no words of its own', () => {
    expect(file('tools/asset-kit/src/film/video.ts')).not.toMatch(/(press|find)\('\w+', ['"`]/);
  });
});

describe("a video's sound", () => {
  const box = (type: string, ...parts: Buffer[]) => {
    const body = Buffer.concat(parts);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length + 8);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const bytes = (n: number, write: (b: Buffer) => void = () => undefined) => {
    const b = Buffer.alloc(n);
    write(b);
    return b;
  };
  const track = (kind: 'vide' | 'soun', seconds: number, entry: Buffer) =>
    box(
      'trak',
      box(
        'mdia',
        box(
          'mdhd',
          bytes(24, (b) => {
            b.writeUInt32BE(1000, 12);
            b.writeUInt32BE(seconds * 1000, 16);
          }),
        ),
        box(
          'hdlr',
          bytes(24, (b) => b.write(kind, 8, 'latin1')),
        ),
        box('minf', box('stbl', box('stsd', bytes(8), entry))),
      ),
    );
  const picture = (seconds = 10) =>
    track(
      'vide',
      seconds,
      box(
        'avc1',
        bytes(78, (b) => {
          b.writeUInt16BE(1280, 24);
          b.writeUInt16BE(720, 26);
        }),
      ),
    );
  /** `config` is `AudioSpecificConfig`: 0x1188 is AAC-LC, 48 kHz, one channel. */
  const sound = (format = 'mp4a', config = [0x11, 0x88], rate = 48_000, seconds = 10) =>
    track(
      'soun',
      seconds,
      box(
        format,
        bytes(28, (b) => {
          b.writeUInt16BE(1, 16);
          b.writeUInt32BE(rate * 65536, 24);
        }),
        ...(format === 'mp4a'
          ? [
              box(
                'esds',
                Buffer.from([0, 0, 0, 0, 3, 22, 0, 1, 0, 4, 17, 0x40, 0x15]),
                bytes(11),
                Buffer.from([5, 2, ...config, 6, 1, 2]),
              ),
            ]
          : []),
      ),
    );
  const film = (...tracks: Buffer[]) =>
    readMp4(Buffer.concat([box('ftyp'), box('moov', ...tracks), box('mdat')]));

  test("StoryStage's own kind is right", () => {
    const f = film(picture(), sound());
    expect(f?.tracks).toEqual([
      { kind: 'picture', format: 'avc1', seconds: 10, width: 1280, height: 720 },
      { kind: 'sound', format: 'mp4a', seconds: 10, channels: 1, rate: 48_000, aac: 2 },
    ]);
    expect(mp4Problems(f)).toEqual([]);
  });
  test.each([
    ['no sound', [picture()], /no soundtrack/],
    ['Opus', [picture(), sound('Opus')], /Opus, not AAC-LC/],
    ['another AAC', [picture(), sound('mp4a', [0x2b, 0x8a])], /not AAC-LC/],
    ['a low rate', [picture(), sound('mp4a', [0x13, 0x08], 24_000)], /24000 Hz/],
    ['two sound tracks', [picture(), sound(), sound()], /2 sound tracks/],
    ['sound cut short', [picture(), sound('mp4a', [0x11, 0x88], 48_000, 6)], /lasts 10\.0/],
  ])('%s is said', (_, tracks, words) => {
    expect(mp4Problems(film(...tracks)).join('\n')).toMatch(words);
  });
  test('a file that is not a film', () => {
    expect(readMp4(Buffer.from('not a film at all'))).toBeNull();
    expect(mp4Problems(null)).toHaveLength(1);
  });
});
