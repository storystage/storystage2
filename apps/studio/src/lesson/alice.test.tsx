import { importAliceWorld, type ImportResult } from '@storystage/a3p-import';
import { importModel } from '@storystage/backstage-import';
import type { ImportWorker } from '@storystage/a3p-import/worker-client';
import { browserHost, type HostInterface } from '@storystage/host';
import { memoryClassFolders, memoryFilePicker, memoryStore } from '@storystage/host/testing';
import { addObject, exampleProduction, openProduction, withFilmKind } from '@storystage/production';
import { box, glbFromMesh } from '@storystage/sketches/testing';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';

// "Open an Alice world…" (spec 19, sections 7 and 8): S6's import in its worker, opened as a new
// film in the pupil's folder, and the report of what came across.

/** A worker that answers like S6's: with `answer`, or by running the real import here. */
function aliceWorker(answer?: ImportResult): () => ImportWorker {
  return () => {
    const listeners: ((event: { data: unknown }) => void)[] = [];
    return {
      postMessage(message: unknown) {
        const { request } = message as {
          request: { bytes: Uint8Array; fileName: string; models: ReadonlyMap<string, never> };
        };
        const result =
          answer ??
          importAliceWorld(request.bytes, { fileName: request.fileName, models: request.models });
        queueMicrotask(() =>
          listeners.forEach((l) => l({ data: { type: 'aliceResult', result } })),
        );
      },
      addEventListener(type: string, listener: (event: { data: unknown }) => void) {
        if (type === 'message') listeners.push(listener);
      },
      terminate() {},
    };
  };
}

function moonWalk(gaps: boolean): ImportResult {
  const p = exampleProduction();
  const production = {
    ...p,
    manifest: { ...p.manifest, title: 'Moon walk', origin: 'alice' as const },
  };
  const list = gaps
    ? [
        {
          kind: 'model' as const,
          what: 'the mango tree’s model',
          where: 'Scene, set-up',
          why: 'Not in Backstage yet: a labelled stand-in holds its place.',
        },
        {
          kind: 'block' as const,
          what: 'cat move toward',
          where: 'Scene.myFirstMethod, statement 3',
          why: 'StoryStage has no block for this yet; a note holds its place.',
        },
      ]
    : [];
  const counts = { model: 0, setUp: 0, class: 0, block: 0, value: 0, event: 0, unknown: 0 };
  for (const g of list) counts[g.kind]++;
  return {
    ok: true,
    production,
    report: { gaps: list, counts, swaps: [], waits: [] },
    poses: [],
    sizes: new Map(),
    modelFiles: new Map(),
    broughtModels: [],
    sounds: [],
    pictures: [],
  };
}

/** A whole PNG, 4 by 2, as its chunks. */
const tinyPng = new Uint8Array(
  [
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 4, 0, 0, 0, 2, 8, 6, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 0x49, 0x44, 0x41, 0x54, 1, 0, 0, 0, 0],
    [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0],
  ].flat(),
);

/** Moon walk with a model of a learner's own, really imported, as an .a3w brings one. */
async function withRocket(inScene = false): Promise<ImportResult> {
  const result = moonWalk(false);
  const made = await importModel(
    new Map([['rocket.glb', await glbFromMesh(box([0, 0, 0], [1, 1, 1]))]]),
    { section: 'props', class: 'Prop', name: 'Rocket', licence: { choice: 'not-sure' } },
    {
      encodeTexture: async (image) => image,
      encodeThumbnail: async () => ({ bytes: new Uint8Array([1, 2]), mimeType: 'image/webp' }),
    },
  );
  if (!result.ok || !made.ok) throw new Error('the rocket wasn’t made');
  let { production } = result;
  if (inScene) {
    const added = addObject(
      production,
      production.scenes[0]!.id,
      {
        name: 'rocket',
        class: 'Prop',
        model: made.item.id,
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: 1 },
      } as never,
      'Add rocket',
    );
    if (!added.ok) throw new Error('the rocket wasn’t added');
    production = added.step.production;
  }
  const models = [{ folder: 'rocket', item: made.item }];
  return {
    ...result,
    production: { ...production, manifest: { ...production.manifest, models } },
    modelFiles: new Map(
      [...made.files].map(({ path, bytes }) => [`models/rocket/${path}`, bytes] as const),
    ),
    broughtModels: [{ id: made.item.id, name: 'Rocket', origin: 'own', maker: 'Pip' }],
  };
}

async function inStudio(startAlice: () => ImportWorker, more: Partial<HostInterface> = {}) {
  const store = memoryStore();
  const classes = memoryClassFolders(undefined, undefined, store);
  const sam = await classes.addPupil('Sam');
  await classes.addPupil('Ada');
  const host: HostInterface = {
    ...browserHost,
    // None to fetch: looking for one that isn't there can take longer than a test waits.
    backstageFolder: '',
    version: '1.0.0',
    classes,
    picker: memoryFilePicker(),
    storagePersistent: async () => true,
    ...more,
  };
  render(<App host={host} startAlice={startAlice} />);
  await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
  await screen.findByRole('textbox', { name: 'Title' });
  await userEvent.click(screen.getByRole('button', { name: /^Film:/ }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Open an Alice world…' }));
  return { folder: await classes.folder(sam.id), store };
}

const pick = (name: string, bytes: Uint8Array | string) =>
  userEvent.upload(
    screen.getByLabelText('An Alice world to open'),
    new File([typeof bytes === 'string' ? bytes : bytes.slice()], name),
  );

describe('Open an Alice world (spec 19)', () => {
  it('opens the world as a new film, saved at once, and reports what didn’t come across', async () => {
    const { folder } = await inStudio(aliceWorker(moonWalk(true)));
    await pick('moon walk.a3p', 'a world');
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    expect(within(report).getByRole('heading', { name: 'Models (1)' })).toBeTruthy();
    expect(within(report).getByRole('heading', { name: 'Blocks (1)' })).toBeTruthy();
    expect(within(report).getByText('cat move toward')).toBeTruthy();
    expect(within(report).getByText('Scene.myFirstMethod, statement 3')).toBeTruthy();
    expect(within(report).queryByRole('heading', { name: /Set-up/ })).toBeNull();
    await userEvent.click(within(report).getByRole('button', { name: 'Start working' }));
    expect(await screen.findByRole('button', { name: 'Film: Moon walk · Sam' })).toBeTruthy();
    // In My films straight away, as an Alice world.
    await waitFor(async () =>
      expect((await folder.list()).map((f) => f.name)).toEqual(['Moon walk']),
    );
    const [film] = await folder.list();
    const opened = openProduction(await folder.read(film!.key));
    expect(opened.status === 'ok' && opened.production.manifest.origin).toBe('alice');
  });

  // The other way a picture can get into a film (S8, 31 Dec 2026).
  it.each([
    [false, 'one picture from this world', /^Your school has switched off adding pictures/],
    // There's nothing here to draw it with, so it was tried.
    [true, 'the picture on the front of sign', /^StoryStage couldn’t read it/],
  ])('goes by the school’s setting for adding pictures: %s', async (add, what, why) => {
    const world = moonWalk(false);
    if (!world.ok) throw new Error('The world should open.');
    const sign = {
      name: 'sign',
      class: 'Billboard',
      model: { standIn: 'Sign', shape: 'billboard', size: { x: 1, y: 1, z: 0.01 } },
      transform: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 1, y: 1, z: 1 },
      },
    };
    const scene = world.production.scenes[0]!.id;
    const added = addObject(world.production, scene, sign as never, 'Add sign');
    if (!added.ok) throw new Error('The sign wasn’t added.');
    const { folder } = await inStudio(
      aliceWorker({
        ...world,
        production: added.step.production,
        pictures: [{ object: 'sign', side: 'front', bytes: tinyPng }],
      }),
      { policy: { ...browserHost.policy, source: 'file', trusted: true, pictures: { add } } },
    );
    await pick('moon walk.a3p', 'a world');
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    expect(within(report).getByText(what)).toBeTruthy();
    expect(within(report).getByText(why)).toBeTruthy();
    await waitFor(async () => expect(await folder.list()).toHaveLength(1));
    const [film] = await folder.list();
    const opened = openProduction(await folder.read(film!.key));
    if (opened.status !== 'ok') throw new Error('The film should open.');
    expect(opened.production.manifest).not.toHaveProperty('pictures');
    expect(opened.files.pictures?.size ?? 0).toBe(0);
  });

  // An Alice world is a zip, and some computers add that to its name (S6's find, 30 Dec 2026).
  it.each(['moon walk.a3p.zip', 'moon walk.a3w.ZIP'])('offers and opens %s', async (name) => {
    await inStudio(aliceWorker(moonWalk(false)));
    await pick(name, 'a world');
    expect(await screen.findByRole('dialog', { name: 'From Alice: Moon walk' })).toBeTruthy();
  });

  it('opens the same world again as another film, and leaves the first as it was', async () => {
    // The world has moved its camera by the second time, so one film can't pass for the other.
    const world = moonWalk(false);
    if (!world.ok) throw new Error('The world should open.');
    const [scene, ...others] = world.production.scenes;
    const { camera } = scene!.setup;
    const position = { x: 7, y: 7, z: 7 };
    const moved = { ...camera, transform: { ...camera.transform, position } };
    const setup = { ...scene!.setup, camera: moved };
    const scenes = [{ ...scene!, setup }, ...others];
    const answers = [world, { ...world, production: { ...world.production, scenes } }];
    const { folder } = await inStudio(() => aliceWorker(answers.shift())());
    const openIt = async () => {
      await pick('moon walk.a3p', 'a world');
      const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
      await userEvent.click(within(report).getByRole('button', { name: 'Start working' }));
    };
    await openIt();
    await waitFor(async () => expect(await folder.list()).toHaveLength(1));
    const [first] = await folder.list();
    const before = await folder.read(first!.key);
    await openIt();
    await waitFor(async () => expect(await folder.list()).toHaveLength(2));
    const again = (await folder.list()).find((film) => film.key !== first!.key);
    expect(await folder.read(first!.key)).toEqual(before);
    expect(await folder.read(again!.key)).not.toEqual(before);
  });

  it.each([
    [
      'interactive',
      'This is an interactive experience: some of its blocks wait for the viewer to click, press a key, move something or answer a question.',
    ],
    [
      'linear',
      'This film is linear: it plays straight through, and nothing in it waits for the viewer.',
    ],
  ] as const)('says when the world came in as %s, and where to change it', async (kind, line) => {
    const world = moonWalk(true);
    if (!world.ok) throw new Error('no world');
    const production = withFilmKind(world.production, kind);
    await inStudio(aliceWorker({ ...world, production }));
    await pick('moon walk.a3p', 'a world');
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    const said = within(report).getByText(line, { exact: false });
    expect(said.textContent).toBe(
      `${line} To change this, use Kind of production, next to the Arc in the Storyboard.`,
    );
    // Before the list of what didn't come across, however long that is.
    const list = within(report).getByRole('heading', { name: 'Models (1)' });
    expect(said.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says so in one line when everything came across', async () => {
    await inStudio(aliceWorker(moonWalk(false)));
    await pick('moon walk.a3p', 'a world');
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    expect(within(report).getByText('Everything in this world came across.')).toBeTruthy();
  });

  it('shows it’s opening, with nothing behind it to press, until Cancel stops it', async () => {
    const terminate = vi.fn();
    let tell: (data: unknown) => void = () => {};
    const { folder } = await inStudio(() => ({
      postMessage() {},
      addEventListener(type: string, listener: (event: { data: unknown }) => void) {
        if (type === 'message') tell = (data) => listener({ data });
      },
      terminate,
    }));
    const before = (await folder.list()).length;
    await pick('big.a3w', 'a big world');
    const opening = await screen.findByRole('dialog', { name: 'Opening the Alice world…' });
    // Twice, a moment later: a screen reader's own copy of it comes after the one on screen.
    expect(within(opening).getAllByText(/^This can take a minute/)[0]).toBeTruthy();
    // No film menu to change film or pupil with, while it's on its way.
    expect(screen.getByRole('button', { name: /^Film:/ }).closest('[inert]')).not.toBeNull();
    await waitFor(() => {
      tell({ type: 'aliceProgress', n: 2, total: 7 });
      expect(within(opening).getAllByText('Checking model 2 of 7.')[0]).toBeTruthy();
    });
    await userEvent.click(within(opening).getByRole('button', { name: 'Cancel' }));
    expect(terminate).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    // An answer already on its way changes nothing.
    tell({ type: 'aliceResult', result: moonWalk(false) });
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeTruthy();
    expect((await folder.list()).length).toBe(before);
  });

  it('asks where a learner’s own models came from before the film opens (0095)', async () => {
    const { folder } = await inStudio(aliceWorker(await withRocket()));
    await pick('moon walk.a3w', 'a world');
    const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
    expect((await folder.list()).map((f) => f.name)).not.toContain('Moon walk');
    await userEvent.click(within(asks).getByRole('radio', { name: /Made it myself/ }));
    await userEvent.click(within(asks).getByRole('button', { name: 'Open the film' }));
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    const came = within(report).getByRole('region', { name: 'Models that came across (1)' });
    expect(within(came).getByText('Rocket')).toBeTruthy();
    await waitFor(async () =>
      expect((await folder.list()).map((f) => f.name)).toEqual(['Moon walk']),
    );
    const [film] = await folder.list();
    const opened = openProduction(await folder.read(film!.key));
    expect(opened.status === 'ok' && opened.production.manifest.models[0]!.item.licence).toBe(
      'own-work',
    );
  });

  // A film's own models can only be told from the class's when the class's can be read.
  it.each([
    ['offers', true],
    ['doesn’t offer, when the class’s models can’t be read,', false],
  ])('%s to change where the film’s models came from', async (_, readable) => {
    const { store } = await inStudio(aliceWorker(await withRocket()));
    const { list } = store;
    vi.spyOn(store, 'list').mockImplementation(async (path) => {
      if (!readable && path[0] === 'backstage') throw new Error('unreadable');
      return list(path);
    });
    await pick('moon walk.a3w', 'a world');
    const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
    await userEvent.click(within(asks).getByRole('radio', { name: /Made it myself/ }));
    await userEvent.click(within(asks).getByRole('button', { name: 'Open the film' }));
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    await userEvent.click(within(report).getByRole('button', { name: 'Start working' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Film: Moon walk · Sam' }));
    await screen.findByRole('menuitem', { name: 'Open an Alice world…' });
    const item = screen.queryByRole('menuitem', { name: 'Where the models came from…' });
    expect(item !== null).toBe(readable);
  });

  it.each([
    ['says where to set', true],
    ['doesn’t point to a menu item that isn’t there for', false],
  ])('an export %s a model’s licence', async (_, readable) => {
    // The export's own words are S4's (#1292); the studio says which models the Film menu offers.
    const { store } = await inStudio(aliceWorker(await withRocket(true)));
    const { list } = store;
    vi.spyOn(store, 'list').mockImplementation(async (path) => {
      if (!readable && path[0] === 'backstage') throw new Error('unreadable');
      return list(path);
    });
    await pick('moon walk.a3w', 'a world');
    const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
    await userEvent.click(within(asks).getByRole('radio', { name: /Not sure/ }));
    await userEvent.click(within(asks).getByRole('button', { name: 'Open the film' }));
    const report = await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    await userEvent.click(within(report).getByRole('button', { name: 'Start working' }));
    await userEvent.click(screen.getByRole('tab', { name: /Screening room/ }));
    // The Screening room loads when it's opened, which takes longer on a busy computer.
    const slow = { timeout: 5_000 };
    await userEvent.click(await screen.findByRole('button', { name: 'Export film' }, slow));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await within(dialog).findByText(
      readable
        ? /Rocket .*choose Where the models came from in the Film menu/
        : /^Nobody has checked who made Rocket/,
    );
  });

  it('opens nothing when the questions are cancelled', async () => {
    const { folder } = await inStudio(aliceWorker(await withRocket()));
    await pick('moon walk.a3w', 'a world');
    const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
    await userEvent.click(within(asks).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeTruthy();
    expect((await folder.list()).map((f) => f.name)).not.toContain('Moon walk');
  });

  // An interrupted import keeps its answers (9.8).
  const answer = async () => {
    const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
    await userEvent.click(within(asks).getByRole('radio', { name: /Made it myself/ }));
    return asks;
  };
  const madeIt = (asks: HTMLElement) =>
    within(asks).getByRole<HTMLInputElement>('radio', { name: /Made it myself/ }).checked;

  it('goes back to the questions, with their answers, when the film open now can’t be saved', async () => {
    const { store } = await inStudio(aliceWorker(await withRocket()));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Kite');
    const writing = vi.spyOn(store, 'write').mockRejectedValue(new Error('no room'));
    await pick('moon walk.a3w', 'a world');
    await userEvent.click(within(await answer()).getByRole('button', { name: 'Open the film' }));
    // Why is said there too, as the header is behind the questions.
    await waitFor(() =>
      expect(
        within(screen.getByRole('dialog', { name: 'Where did this come from?' })).getByRole('alert')
          .textContent,
      ).toMatch(/save/),
    );
    const asks = screen.getByRole('dialog', { name: 'Where did this come from?' });
    expect(madeIt(asks)).toBe(true);
    // Once there's room, the same button opens it.
    writing.mockRestore();
    await userEvent.click(within(asks).getByRole('button', { name: 'Open the film' }));
    await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
  });

  it('has the answers again when the same file is opened after Cancel, and no other file does', async () => {
    await inStudio(aliceWorker(await withRocket()));
    await pick('moon walk.a3w', 'a world');
    await userEvent.click(within(await answer()).getByRole('button', { name: 'Cancel' }));
    // The same file, whatever it's called now.
    await pick('moon walk (1).a3w', 'a world');
    const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
    expect(madeIt(asks)).toBe(true);
    await userEvent.click(within(asks).getByRole('button', { name: 'Cancel' }));
    await pick('moon walk.a3w', 'another world');
    expect(madeIt(await screen.findByRole('dialog', { name: 'Where did this come from?' }))).toBe(
      false,
    );
  });

  it('never shows one pupil’s answers to another', async () => {
    await inStudio(aliceWorker(await withRocket()));
    await pick('moon walk.a3w', 'a world');
    await userEvent.click(within(await answer()).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: /^Film:/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Switch pupil' }));
    await userEvent.click(await screen.findByRole('row', { name: 'Ada' }));
    await screen.findByRole('textbox', { name: 'Title' });
    await pick('moon walk.a3w', 'a world');
    expect(madeIt(await screen.findByRole('dialog', { name: 'Where did this come from?' }))).toBe(
      false,
    );
  });

  it.each([
    ['with nothing to ask about', async () => moonWalk(false)],
    ['once its questions are answered', withRocket],
  ])('covers the studio until the new film is saved and open, %s', async (_, world) => {
    const { store } = await inStudio(aliceWorker(await world()));
    // A slow device: the new film's save waits here.
    let finish: () => void = () => {};
    const held = new Promise<void>((done) => (finish = done));
    const { write } = store;
    const writing = vi.spyOn(store, 'write').mockImplementation(async (...given) => {
      await held;
      return write(...given);
    });
    await pick('moon walk.a3w', 'a world');
    if (world === withRocket) {
      const asks = await screen.findByRole('dialog', { name: 'Where did this come from?' });
      await userEvent.click(within(asks).getByRole('radio', { name: /Made it myself/ }));
      await userEvent.click(within(asks).getByRole('button', { name: 'Open the film' }));
    }
    await waitFor(() => expect(writing).toHaveBeenCalled());
    const opening = screen.getByRole('dialog', { name: 'Opening the Alice world…' });
    // Part-way through a save there's nothing to cancel, and no pupil or film to change to.
    expect(within(opening).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: /^Film:/ }).closest('[inert]')).not.toBeNull();
    finish();
    await screen.findByRole('dialog', { name: 'From Alice: Moon walk' });
    expect(screen.getByRole('button', { name: 'Film: Moon walk · Sam' })).toBeTruthy();
  });

  it('gives the studio back when the film open now can’t be saved', async () => {
    const { store } = await inStudio(aliceWorker(moonWalk(false)));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Kite');
    const writing = vi.spyOn(store, 'write').mockRejectedValue(new Error('no room'));
    await pick('moon walk.a3p', 'a world');
    await waitFor(() => expect(writing).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', { name: /Moon walk/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Film:/ }).closest('[inert]')).toBeNull();
  });

  it('says why a file isn’t an Alice world, in S6’s words, and stays on the film', async () => {
    await inStudio(aliceWorker());
    await pick('notes.a3p', 'not a zip');
    expect(await screen.findByText('This isn’t a file StoryStage can open.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeTruthy();
  });
});
