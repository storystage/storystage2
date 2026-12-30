import { applyAll, nodeId, type Expression, type NodeId, type Statement } from '@storystage/ast';
import type { EditorHost, HighlightKind, HighlightMark } from '@storystage/editor-contract';
import {
  exampleProduction,
  withFilmKind,
  withMix,
  withSceneMusic,
  type Production,
} from '@storystage/production';
import { inMemoryPorts, serve, type Timers } from '@storystage/runtime';
import type { Stage } from '@storystage/stage';
import type { ModelSource } from '@storystage/stage/babylon';
import { FakeStage, type FakeStageOptions } from '@storystage/stage/testing';
import { micros, objectId, STORY_LIBRARY, type BackstageId } from '@storystage/story-api';
import { addSceneVariable } from '@storystage/story-api/editing';
import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LosingStage } from '../stage/losing-stage.ts';
import type { StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import type { Place } from '../storyboard/place.ts';
import { NONE_REHEARSED, type Rehearsed } from './frameProgress.ts';
import { ProductionStage } from './ProductionStage.tsx';
import type { Voices } from '../speech/voices.ts';

// The scene view and Rehearse (07-ux 7.2, 7.4) on a fake stage and a real runtime. Blockly can't
// draw here, so a stand-in Blocks editor records the highlights it's given.
const marks: { kind: HighlightKind; marks: readonly HighlightMark[] }[] = [];
let selected: NodeId[] = [];
vi.mock('@storystage/blocks', () => ({
  createBlocksEditor: () => ({
    id: 'blocks',
    displayName: 'Blocks',
    mount: (element: HTMLElement) => void (element.textContent = 'blocks'),
    unmount: () => ({ method: null, selection: [], focus: null }),
    openMethod: () => {},
    setPalette: () => {},
    foldPalette: () => {},
    setScriptLines: () => {},
    highlight: (m: readonly HighlightMark[], kind: HighlightKind) => marks.push({ kind, marks: m }),
    focus: () => {},
    selection: () => selected,
    command: () => false,
  }),
}));

/** Backstage's pictures, by model; none unless a test gives some. */
let pictures: (id: string) => string | null = () => null;

beforeEach(() => {
  marks.length = 0;
  selected = [];
  pictures = () => null;
});

let counter = 0;
const id = (): NodeId => nodeId(`v${(counter++).toString(36).padStart(5, '0')}`);
const self = (): Expression => ({ id: id(), kind: 'this' });
const say = (text: Expression): Statement => ({
  id: id(),
  kind: 'call',
  target: { id: id(), kind: 'fieldRef', target: self(), field: nodeId('scene1p') },
  callee: { kind: 'story', name: 'say' },
  args: { text },
  details: {},
});
const words = (value: string): Expression => ({ id: id(), kind: 'text', value });

function withSceneOne(body: readonly Statement[], p = exampleProduction()): Production {
  const [first, ...rest] = p.program.types;
  const method = { ...first!.methods[0]!, body };
  return {
    ...p,
    program: { ...p.program, types: [{ ...first!, methods: [method], listeners: [] }, ...rest] },
  };
}

const models: ModelSourceHandle = {
  source: {} as ModelSource,
  prepare: async () => undefined,
  item: () => undefined,
  refused: [],
  catalogue: [],
  thumbnail: (id) => pictures(id),
  sketch: () => null,
  shelf: [],
  shelfBytes: async () => null,
  credits: { models: [], sounds: [] },
};
const host = { program: () => exampleProduction().program } as unknown as EditorHost;

function harness(
  production: Production,
  options: FakeStageOptions = {},
  /**
   * Whether the device can make its nth stage, whether the set-up shows on it, and whether the App
   * can save the film.
   */
  {
    can = () => true,
    shows = () => true,
    saves = true,
    onReveal,
  }: {
    can?: (nth: number) => boolean;
    shows?: (nth: number) => boolean;
    saves?: boolean;
    onReveal?: (node: NodeId) => void;
  } = {},
) {
  const stages: LosingStage[] = [];
  let asked = 0;
  let workers = 0;
  let ended = 0;
  const makeStage: StageMaker = async () => {
    if (!can(++asked)) throw new Error('no graphics');
    const stage = new LosingStage(options);
    if (!shows(asked)) stage.load = () => Promise.reject(new Error('no set-up'));
    stages.push(stage);
    return stage.shown;
  };
  const startWorker = () => {
    workers++;
    const { main, worker } = inMemoryPorts();
    const timers: Timers = { now: () => 0, every: () => () => undefined };
    serve(worker, STORY_LIBRARY, timers);
    return { port: main, terminate: () => ended++ };
  };
  const onAnnounce = vi.fn<(text: string) => void>();
  const view = (p: Production) => (
    <ThemeRoot>
      <ProductionStage
        production={p}
        scene={p.scenes[0]!.id}
        host={host}
        onGoToStoryboard={() => {}}
        announcement=""
        models={models}
        onAnnounce={onAnnounce}
        saveFilm={async () => saves}
        makeStage={makeStage}
        startWorker={startWorker}
        {...(onReveal ? { onReveal } : {})}
      />
    </ThemeRoot>
  );
  const result = render(view(production));
  return {
    stages,
    onAnnounce,
    workers: () => workers,
    ended: () => ended,
    rerender: (p: Production) => result.rerender(view(p)),
  };
}

const said = (onAnnounce: ReturnType<typeof vi.fn>) => onAnnounce.mock.calls.map((c) => c[0]);

describe('the scene view (07-ux 7.2)', () => {
  it('shows the scene’s set-up on a stage of its own, titled with the scene', async () => {
    const p = exampleProduction();
    const { stages } = harness(p);
    expect(await screen.findByRole('region', { name: 'Scene view' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^Scene 1: / })).toBeTruthy();
    await waitFor(() =>
      expect(stages[0]?.calls.find((c) => c.method === 'load')?.args[0]).toEqual(
        p.scenes[0]!.setup,
      ),
    );
  });
});

describe('when the device’s graphics go', () => {
  const LOST =
    'The picture stopped working, but your film is still open. This can happen on a busy or older device, and it’s nothing you did.';
  const again = () => screen.getByRole('button', { name: 'Show the stage again' });
  const gone = () => screen.queryByRole('button', { name: 'Show the stage again' });
  const loads = (stage: LosingStage | undefined) =>
    stage?.calls.filter((c) => c.method === 'load').length ?? 0;
  const ready = (h: ReturnType<typeof harness>, nth = 0) =>
    waitFor(() => expect(h.stages[nth]?.calls.some((c) => c.method === 'seek')).toBe(true));

  it('says so and waits to be asked, then shows the set-up on a new stage and canvas', async () => {
    const p = exampleProduction();
    const h = harness(p);
    await ready(h);
    const canvas = document.querySelector('.pr-canvas canvas');
    act(() => h.stages[0]!.lose());
    expect(screen.getByText(LOST).getAttribute('role')).toBe('status');
    expect(h.stages).toHaveLength(1);
    await userEvent.click(again());
    await waitFor(() => expect(screen.getByText('The picture is back.')).toBeTruthy());
    expect(gone()).toBeNull();
    expect(h.stages).toHaveLength(2);
    expect(h.stages[0]!.calls.some((c) => c.method === 'dispose')).toBe(true);
    expect(h.stages[1]!.calls.find((c) => c.method === 'load')?.args[0]).toEqual(
      p.scenes[0]!.setup,
    );
    const canvases = [...document.querySelectorAll('.pr-canvas canvas')];
    expect(canvases).toHaveLength(1);
    expect(canvases[0]).not.toBe(canvas);
    // The button has gone, so the focus is on Rehearse.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rehearse' }));
  });

  it('stops a rehearsal, says it stopped, and rehearses again once it’s back', async () => {
    const h = harness(withSceneOne([say(words('Hello')), say(words('Bye'))]));
    await ready(h);
    await userEvent.click(screen.getByRole('button', { name: 'Rehearse' }));
    await screen.findByRole('button', { name: 'Stop' });
    act(() => h.stages[0]!.lose());
    expect(screen.getByText(`${LOST} What was playing has stopped.`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    await waitFor(() => expect(h.ended()).toBe(h.workers()));
    await userEvent.click(again());
    await screen.findByText('The picture is back. Press Rehearse to try it again.');
    // The code didn't change, and nothing says that it did.
    expect(said(h.onAnnounce).filter((s) => /changed|stopped/.test(s))).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Rehearse' }));
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeTruthy();
  });

  it('says once that the set-up can’t be shown, and no longer once it is', async () => {
    const h = harness(exampleProduction(), {}, { shows: (nth) => nth !== 2 });
    await ready(h);
    act(() => h.stages[0]!.lose());
    await userEvent.click(again());
    await screen.findByText(/^The picture still can’t be shown\./);
    const under = () => screen.queryByText(/^The scene’s set-up couldn’t be shown\./);
    expect(under()).toBeNull();
    await userEvent.click(again());
    await screen.findByText('The picture is back.');
    expect(under()).toBeNull();
  });

  it('leaves the focus where the learner was typing', async () => {
    const h = harness(exampleProduction());
    await ready(h);
    const typing = document.body.appendChild(document.createElement('input'));
    typing.focus();
    act(() => h.stages[0]!.lose());
    expect(document.activeElement).toBe(typing);
    typing.remove();
  });

  it('shows the note again after a later loss, and never tries by itself', async () => {
    const h = harness(exampleProduction());
    await ready(h);
    act(() => h.stages[0]!.lose());
    await userEvent.click(again());
    await screen.findByText('The picture is back.');
    act(() => h.stages[1]!.lose());
    expect(screen.getByText(LOST)).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(h.stages).toHaveLength(2);
    expect(loads(h.stages[1])).toBeGreaterThan(0);
  });

  it.each([
    [true, 'Your film is saved. Close this tab, then open StoryStage again.'],
    [false, 'Your film isn’t saved yet, so first choose Save a copy… in the Film menu. Close'],
  ])(
    'says what to do when it can’t come back, and whether the film is saved: %s',
    async (saves, words) => {
      // The first and the third are made, not the second.
      const h = harness(exampleProduction(), {}, { can: (nth) => nth !== 2, saves });
      await ready(h);
      act(() => h.stages[0]!.lose());
      await userEvent.click(again());
      const note = await screen.findByText(/^The picture still can’t be shown\./);
      expect(note.textContent).toContain(words);
      await userEvent.click(again());
      await screen.findByText('The picture is back.');
    },
  );
});

describe('what the scene names and this device can’t find', () => {
  const PENGUIN =
    'This device can’t find the model for penguin, so it shows as an outline. It can still move and speak.';
  const PLAIN =
    'This scene’s backdrop isn’t all here, so it shows plain ground and sky. Choose it again in Backstage.';
  const notes = () => screen.queryAllByText(/can’t find|isn’t all here|no joint/);

  it('is said as soon as the set-up shows, before any Rehearse (S4)', async () => {
    const { workers } = harness(exampleProduction(), { knownModels: [] });
    expect(await screen.findByText(PENGUIN)).toBeTruthy();
    expect(screen.getByText(PLAIN)).toBeTruthy();
    expect(workers()).toBe(0);
  });

  it('says nothing when everything is here', async () => {
    // The example's own backdrop is made up, so no stage has it.
    const p = exampleProduction();
    const [one, ...others] = p.scenes;
    const plain = { ...one!, setup: { ...one!.setup, backdrop: {} } };
    const { stages } = harness({ ...p, scenes: [plain, ...others] });
    await waitFor(() => expect(stages[0]?.calls.some((c) => c.method === 'seek')).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(notes()).toEqual([]);
  });

  const playing = (target: Expression): Statement => ({
    id: id(),
    kind: 'call',
    target,
    callee: { kind: 'story', name: 'playAnimation' },
    args: { clip: words('flap') },
    details: {},
  });
  const field = (name: string): Expression => ({
    id: id(),
    kind: 'fieldRef',
    target: self(),
    field: nodeId(name),
  });
  const WARNED =
    'This device can’t find the model for penguin, so it shows as an outline. It can still move and speak, but the film stops if a block plays one of its own animations.';

  it('warns that the film may stop, if a block here plays an animation of it (S4)', async () => {
    harness(withSceneOne([playing(field('scene1p'))]), { knownModels: [] });
    expect(await screen.findByText(WARNED)).toBeTruthy();
  });

  it('warns of one that might be it, such as a method’s own input', async () => {
    harness(withSceneOne([playing(self())]), { knownModels: [] });
    expect(await screen.findByText(WARNED)).toBeTruthy();
  });

  it('doesn’t warn of an animation that something else plays', async () => {
    harness(withSceneOne([playing(field('scene1f'))]), { knownModels: [] });
    expect(await screen.findByText(PENGUIN)).toBeTruthy();
  });

  it('stops warning once the block is switched off, or one it is inside', async () => {
    const block = playing(field('scene1p'));
    const film = (body: Statement) => withSceneOne([body]);
    const inside = (more: object): Statement => ({
      id: id(),
      kind: 'doInOrder',
      body: [block],
      ...more,
    });
    const { rerender } = harness(film({ ...block, enabled: false }), { knownModels: [] });
    expect(await screen.findByText(PENGUIN)).toBeTruthy();
    rerender(film(inside({})));
    expect(await screen.findByText(WARNED)).toBeTruthy();
    rerender(film(inside({ enabled: false })));
    expect(await screen.findByText(PENGUIN)).toBeTruthy();
  });

  it('leaves out a light, which still shows as one', async () => {
    const p = exampleProduction();
    const [one, ...others] = p.scenes;
    const [object, ...rest] = one!.setup.objects;
    const lamp = { ...object!, id: objectId('lamp'), class: 'Light' as const };
    const setup = { ...one!.setup, objects: [object!, lamp, ...rest] };
    harness({ ...p, scenes: [{ ...one!, setup }, ...others] }, { knownModels: [] });
    expect(await screen.findByText(PENGUIN)).toBeTruthy();
  });

  it('names four objects, or three and how many more', async () => {
    const p = exampleProduction();
    const [one, ...others] = p.scenes;
    const [object, ...rest] = one!.setup.objects;
    const flock = ['pip', 'pop', 'pup', 'pep', 'pap'].map((name) => ({
      ...object!,
      id: objectId(name),
    }));
    const film = (objects: typeof rest) => ({
      ...p,
      scenes: [{ ...one!, setup: { ...one!.setup, objects } }, ...others],
    });
    const { rerender } = harness(film([...flock, ...rest]), { knownModels: [] });
    expect(
      await screen.findByText(
        'This device can’t find the models for pip, pop, pup and 2 more, so they show as outlines. They can still move and speak.',
      ),
    ).toBeTruthy();
    rerender(film([...flock.slice(1), ...rest]));
    expect(await screen.findByText(/the models for pop, pup, pep and pap, so they/)).toBeTruthy();
  });

  it('names a joint the model hasn’t got', async () => {
    const p = exampleProduction();
    const [one, ...others] = p.scenes;
    const [object, ...rest] = one!.setup.objects;
    const posed = { ...object!, joints: { wing: { x: 0, y: 0, z: 0, w: 1 } } } as typeof object;
    harness({
      ...p,
      scenes: [{ ...one!, setup: { ...one!.setup, objects: [posed!, ...rest] } }, ...others],
    });
    expect(
      await screen.findByText(
        `${object!.id} has no joint called wing, so that part of its pose isn’t shown.`,
      ),
    ).toBeTruthy();
  });

  it('stays, once, through Rehearse and after Stop', async () => {
    const user = userEvent.setup();
    harness(exampleProduction(), { knownModels: [] });
    await screen.findByText(PENGUIN);
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(screen.getAllByText(PENGUIN)).toHaveLength(1);
    await screen.findByRole('button', { name: 'Rehearse' });
    expect(screen.getAllByText(PENGUIN)).toHaveLength(1);
  });
});

describe('Blocks for (spec 14 3a.1)', () => {
  it('shows each object’s picture beside its name, in the menu and on the button', async () => {
    const user = userEvent.setup();
    pictures = (id) => (id === 'example/Flyer/penguin' ? 'data:image/webp;base64,UklG' : null);
    harness(exampleProduction());
    const button = await screen.findByRole('button', { name: /Blocks for/ });
    const figure = (e: Element) => e.querySelector('.pr-picker-figure');
    // The scene's figure is a film, on the button while it's chosen.
    expect(figure(button)?.querySelector('[data-icon="movie"]')).toBeTruthy();
    await user.click(button);
    const options = screen.getAllByRole('option').filter((o) => o.matches('.pr-picker-item'));
    // The names are what's read, as before: a figure is only a picture.
    expect(options.map((o) => o.textContent)).toEqual(['the scene', 'camera', 'penguin', 'fox']);
    expect(options.every((o) => figure(o)?.getAttribute('aria-hidden') === 'true')).toBe(true);
    const penguin = options.find((o) => o.textContent === 'penguin')!;
    expect(figure(penguin)?.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/webp;base64,UklG',
    );
    expect(figure(penguin)?.querySelector('img')?.getAttribute('alt')).toBe('');
    // A stand-in has no picture: the Backstage rail's model icon stands for it.
    const fox = options.find((o) => o.textContent === 'fox')!;
    expect(figure(fox)?.querySelector('img')).toBeNull();
    expect(figure(fox)?.querySelector('[data-icon="view_in_ar"]')).toBeTruthy();
    const camera = options.find((o) => o.textContent === 'camera')!;
    expect(figure(camera)?.querySelector('[data-icon="photo_camera"]')).toBeTruthy();
    await user.click(penguin);
    expect(figure(button)?.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/webp;base64,UklG',
    );
    expect(button.textContent).toBe('penguin');
  });

  it('offers the scene’s objects, not its variables, which have no blocks of their own', async () => {
    const user = userEvent.setup();
    const p = exampleProduction();
    const scene = p.program.types[0]!;
    const added = addSceneVariable(p.program, scene.id, 'score', {
      kind: 'story',
      name: 'WholeNumber',
    })!;
    harness({ ...p, program: applyAll(p.program, added.edits).program });
    await user.click(await screen.findByRole('button', { name: /Blocks for/ }));
    const options = screen.getAllByRole('option').filter((o) => o.matches('.pr-picker-item'));
    expect(options.map((o) => o.textContent)).toEqual(['the scene', 'camera', 'penguin', 'fox']);
  });
});

describe('Rehearse (07-ux 7.4)', () => {
  it('plays the scene, highlights the blocks running, and Stop puts the set-up back', async () => {
    const user = userEvent.setup();
    const first = say(words('Hello there, fox.'));
    const p = withSceneOne([first]);
    const { stages, onAnnounce, ended } = harness(p);
    // The editor is loaded on demand, and its first load can take over a second on a busy computer:
    // it's there before the run starts, or the run's marks could come and go without it.
    await waitFor(() => expect(marks.length).toBeGreaterThan(0), { timeout: 5_000 });
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    // The marks are kept as they come, so a slow start on a busy computer only takes longer.
    await waitFor(
      () =>
        expect(marks.some((m) => m.kind === 'rehearse' && m.marks[0]?.node === first.id)).toBe(
          true,
        ),
      { timeout: 5_000 },
    );
    expect(screen.getByRole('radiogroup', { name: 'Speed' })).toBeTruthy();
    const loadsBefore = stages[0]!.calls.filter((c) => c.method === 'load').length;
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    await screen.findByRole('button', { name: 'Rehearse' });
    expect(stages[0]!.calls.filter((c) => c.method === 'load').length).toBe(loadsBefore + 1);
    expect(said(onAnnounce)).toContain('Stopped. The scene is back as it was set up.');
    expect(ended()).toBe(1);
    // Nothing running now: the editor's rehearse marks are cleared.
    expect(marks.filter((m) => m.kind === 'rehearse').at(-1)?.marks).toEqual([]);
  });

  it('puts what the scene asks under the picture, and goes on with the answer (spec 22 7)', async () => {
    const user = userEvent.setup();
    const ask: Expression = {
      id: id(),
      kind: 'functionCall',
      target: { id: id(), kind: 'fieldRef', target: self(), field: nodeId('scene1p') },
      callee: { kind: 'story', name: 'getStringFromUser' },
      args: { message: words('What is the magic word?') },
      details: {},
    };
    harness(withFilmKind(withSceneOne([say(ask)]), 'interactive'));
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    const box = await screen.findByRole('group', { name: 'Question' }, { timeout: 5_000 });
    expect(within(box).getByText('What is the magic word?')).toBeTruthy();
    // Pause and Stop work while it's open.
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    await user.type(within(box).getByRole('textbox'), 'sesame{Enter}');
    expect(screen.queryByRole('group', { name: 'Question' })).toBeNull();
    expect(await screen.findByText(/sesame/, { selector: '.pr-caption' })).toBeTruthy();
  });

  it('stops at an error, marks its block with the words, and says it', async () => {
    const user = userEvent.setup();
    const bad = say({ id: id(), kind: 'number', value: 3 });
    const { onAnnounce } = harness(withSceneOne([bad]));
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    expect(await screen.findByText(/^Rehearse stopped: /)).toBeTruthy();
    const error = marks.filter((m) => m.kind === 'error').at(-1)!;
    expect(error.marks[0]?.node).toBe(bad.id);
    expect(error.marks[0]?.message).toMatch(/\w/);
    expect(said(onAnnounce).some((s) => s.startsWith('Rehearse stopped: '))).toBe(true);
  });

  describe('an item that isn’t in a list (27.9)', () => {
    const SQUARES = nodeId('squares');
    const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
    const item = (index: number): Expression => ({
      id: id(),
      kind: 'arrayItem',
      array: { id: id(), kind: 'fieldRef', target: self(), field: SQUARES },
      index: whole(index),
    });
    const pause = (duration: Expression): Statement => ({
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'delay' },
      args: { duration },
      details: {},
    });
    /** The first scene with a list of two whole numbers, `squares`. */
    const withSquares = (body: readonly Statement[]): Production => {
      const p = withSceneOne(body);
      const [first, ...rest] = p.program.types;
      const of = { kind: 'story', name: 'WholeNumber' } as const;
      const squares = {
        id: SQUARES,
        kind: 'field',
        name: 'squares',
        type: { kind: 'array', of },
        initial: { id: id(), kind: 'arrayOf', of, items: [whole(1), whole(2)] },
      } as const;
      const types = [{ ...first!, fields: [...first!.fields, squares] }, ...rest];
      return { ...p, program: { ...p.program, types } };
    };
    const note = (index: number) =>
      `There’s no item ${index} in squares, so this block gave 0. Its items go from 0 to 1.`;
    const play = async (user: ReturnType<typeof userEvent.setup>) => {
      const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
      await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
      await user.click(rehearse);
    };

    it('is said once the scene isn’t playing, and leads to its block', async () => {
      const user = userEvent.setup();
      const ninth = item(9);
      const revealed = vi.fn<(node: NodeId) => void>();
      const film = withSquares([pause(ninth), say(words('Hello'))]);
      const { onAnnounce } = harness(film, {}, { onReveal: revealed });
      await play(user);
      // The film plays on, and the note waits: coming as it plays, it would push the code down.
      await screen.findByText(/Hello/, { selector: '.pr-caption' });
      expect(screen.queryByText(note(9))).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Pause' }));
      expect(await screen.findByText(note(9))).toBeTruthy();
      expect(said(onAnnounce)).toContain(note(9));
      await user.click(screen.getByRole('button', { name: `Go to the block: ${note(9)}` }));
      expect(revealed).toHaveBeenCalledWith(ninth.id);
      // Still there after Stop, for whoever mends it, and gone as the scene is played again.
      await user.click(screen.getByRole('button', { name: 'Stop' }));
      await screen.findByRole('button', { name: 'Rehearse' });
      expect(screen.getByText(note(9))).toBeTruthy();
      expect(said(onAnnounce).filter((s) => s.includes(note(9)))).toHaveLength(1);
      await user.click(screen.getByRole('button', { name: 'Rehearse' }));
      await waitFor(() => expect(screen.queryByText(note(9))).toBeNull());
    });

    it('is said for each block, and beside the error that follows', async () => {
      const user = userEvent.setup();
      const bad = say({ id: id(), kind: 'number', value: 3 });
      const film = withSquares([pause(item(9)), pause(item(12)), bad]);
      const { onAnnounce } = harness(film);
      await play(user);
      expect(await screen.findByText(/^Rehearse stopped: /)).toBeTruthy();
      expect(screen.getByText(note(9))).toBeTruthy();
      expect(screen.getByText(note(12))).toBeTruthy();
      // In one go, as the live region keeps only the last thing said.
      const all = said(onAnnounce).filter((s) => s.startsWith('Rehearse stopped: '));
      expect(all).toHaveLength(1);
      expect(all[0]).toContain(`${note(9)} ${note(12)}`);
    });
  });

  it('is unavailable while the stage is empty, and says why', async () => {
    const p = exampleProduction();
    const empty: Production = {
      ...p,
      scenes: p.scenes.map((s, i) => (i === 0 ? { ...s, setup: { ...s.setup, objects: [] } } : s)),
    };
    harness(empty);
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    expect(rehearse.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/^Nothing on the stage yet/)).toBeTruthy();
  });

  it('asks for a block before Rehearse to here, then pauses at the one chosen', async () => {
    const user = userEvent.setup();
    const last = say(words('Three'));
    const { onAnnounce } = harness(withSceneOne([say(words('One')), say(words('Two')), last]));
    const toHere = await screen.findByRole('button', { name: 'Rehearse to here' });
    await waitFor(() => expect(toHere.hasAttribute('disabled')).toBe(false));
    await user.click(toHere);
    expect(
      screen.getByText('Choose a block in the code first, then Rehearse to here.'),
    ).toBeTruthy();
    selected = [last.id];
    await user.click(toHere);
    await screen.findByRole('button', { name: 'Play' });
    expect(said(onAnnounce)).toContain('Paused at the block you chose.');
    expect(marks.filter((m) => m.kind === 'rehearse').at(-1)?.marks).toContainEqual({
      node: last.id,
    });
  });

  it('says rain is outside when the scene is in the Room backdrop, and stops when it isn’t', async () => {
    const rain: Statement = {
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'setWeather' },
      args: { weather: { id: id(), kind: 'enum', type: 'Weather', value: 'rain' } },
      details: {},
    };
    const inRoom = (body: readonly Statement[]): Production => {
      const p = withSceneOne(body);
      const [first, ...rest] = p.scenes;
      const backdrop = { ground: 'storystage/Ground/room' as BackstageId };
      return { ...p, scenes: [{ ...first!, setup: { ...first!.setup, backdrop } }, ...rest] };
    };
    const { rerender } = harness(inRoom([]));
    const line = await waitFor(() => {
      const status = document.querySelector('.pr-in-shot [role="status"]');
      expect(status).not.toBeNull();
      return status!;
    });
    expect(line.textContent).toBe('');
    rerender(inRoom([rain]));
    // The same element, so a screen reader says what comes into it.
    expect(document.querySelector('.pr-in-shot [role="status"]')).toBe(line);
    expect(line.textContent).toBe('Rain stays outside. You won’t see it in this room.');
    rerender(withSceneOne([rain]));
    expect(line.textContent).toBe('');
  });

  it('keeps In this shot’s line before the stage is ready, so nothing below moves', async () => {
    // A click on the Code switch was lost in CI as the line appeared and pushed it down (#739).
    const never: StageMaker = () => new Promise<never>(() => {});
    const p = exampleProduction();
    render(
      <ThemeRoot>
        <ProductionStage
          production={p}
          scene={p.scenes[0]!.id}
          host={host}
          onGoToStoryboard={() => {}}
          announcement=""
          models={models}
          onAnnounce={() => {}}
          makeStage={never}
        />
      </ThemeRoot>,
    );
    await screen.findByRole('radiogroup', { name: 'View' });
    const line = document.querySelector('.pr-in-shot');
    expect(line).not.toBeNull();
    expect(line!.textContent).toBe('');
  });

  it('stops when the code changes while it runs, and says so', async () => {
    const user = userEvent.setup();
    const p = withSceneOne([say(words('A long line, said slowly, for the fox to hear.'))]);
    const { onAnnounce, rerender, ended } = harness(p);
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    await screen.findByRole('button', { name: 'Stop' });
    rerender(withSceneOne([say(words('Changed.'))], p));
    await screen.findByRole('button', { name: 'Rehearse' });
    expect(said(onAnnounce)).toContain('Rehearse stopped because the code changed.');
    expect(ended()).toBe(1);
  });

  // The owner's choice, 28 Nov: the volumes change live; a change to the music stops it.
  it('plays on when the film’s volumes change while it runs', async () => {
    const user = userEvent.setup();
    const p = withSceneOne([say(words('A long line, said slowly, for the fox to hear.'))]);
    const { onAnnounce, rerender, ended } = harness(p);
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    await screen.findByRole('button', { name: 'Stop' });
    rerender(withMix(p, { speech: 1, music: 0.2, effects: 0.9 }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    expect(said(onAnnounce)).not.toContain('Rehearse stopped because the code changed.');
    expect(ended()).toBe(0);
  });

  it('says the music changed when a sound’s trim changes while it runs (S3’s review)', async () => {
    const user = userEvent.setup();
    const p = withSceneOne([say(words('A long line, said slowly, for the fox to hear.'))]);
    const clip = {
      id: 'sn1',
      label: 'Rain',
      file: 'sn1.wav',
      length: 4,
      bytes: 4,
      trim: { start: 0, end: 4 },
      licence: 'not-sure' as const,
      credit: 'Rain, source not checked',
    };
    const before: Production = { ...p, manifest: { ...p.manifest, sounds: [clip] } };
    const { onAnnounce, rerender, ended } = harness(before);
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    await screen.findByRole('button', { name: 'Stop' });
    const trimmed = { ...clip, trim: { start: 1, end: 3 } };
    rerender({ ...before, manifest: { ...before.manifest, sounds: [trimmed] } });
    await screen.findByRole('button', { name: 'Rehearse' });
    expect(said(onAnnounce)).toContain('Rehearse stopped because the scene’s sounds changed.');
    expect(ended()).toBe(1);
  });

  it('stops when the scene’s music changes while it runs, and says the music changed', async () => {
    const user = userEvent.setup();
    const p = withSceneOne([say(words('A long line, said slowly, for the fox to hear.'))]);
    const { onAnnounce, rerender, ended } = harness(p);
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    await screen.findByRole('button', { name: 'Stop' });
    const cue = {
      sound: 'sn1',
      start: 0,
      from: 0,
      to: 2,
      fadeIn: 0,
      fadeOut: 0,
      loop: false,
      volume: 1,
      carriesOn: false,
    };
    rerender(withSceneMusic(p, p.manifest.runningOrder[0]!.scene, [cue]));
    await screen.findByRole('button', { name: 'Rehearse' });
    expect(said(onAnnounce)).toContain('Rehearse stopped because the scene’s sounds changed.');
    expect(said(onAnnounce)).not.toContain('Rehearse stopped because the code changed.');
    expect(ended()).toBe(1);
  });
});

describe('moving things in Rehearse (spec 23)', () => {
  /** Scene 1 lets the viewer move the penguin and the fox, and waits for them to. */
  function withMoving(body: readonly Statement[]) {
    const p = withFilmKind(withSceneOne(body), 'interactive');
    const [first, ...rest] = p.program.types;
    const names = ['penguin', 'fox'].map((name): Expression => {
      const field = first!.fields.find((f) => f.name === name)!;
      return { id: id(), kind: 'fieldRef', target: self(), field: field.id };
    });
    const objects: Expression = {
      id: id(),
      kind: 'arrayOf',
      of: { kind: 'story', name: 'Model' },
      items: names,
    };
    const listener = {
      id: id(),
      kind: 'listener' as const,
      event: 'letViewerMove',
      args: { objects },
      details: {},
      params: [],
      body: [],
    };
    return {
      ...p,
      program: { ...p.program, types: [{ ...first!, listeners: [listener] }, ...rest] },
    };
  }
  const onScene = (name: string, args: Record<string, Expression>): Statement => ({
    id: id(),
    kind: 'call',
    target: self(),
    callee: { kind: 'story', name },
    args,
    details: {},
  });
  const button = () => screen.queryByRole('button', { name: 'Move things' });
  /** Rehearse, playing, with the two to move on the stage. */
  async function playing(body: readonly Statement[] = []) {
    const user = userEvent.setup();
    const shown = harness(withMoving(body));
    // The first to run loads the view and the editor, which can take over a second.
    const slow = { timeout: 5_000 };
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' }, slow);
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false), slow);
    expect(button()).toBeNull();
    expect(document.querySelector('.pr-move-room')).toBeTruthy();
    await user.click(rehearse);
    await screen.findByRole('button', { name: 'Pause' }, slow);
    const stage = shown.stages[0]!;
    const watch = () =>
      act(() => {
        stage.watch([{ kind: 'viewerMove', objects: [objectId('penguin'), objectId('fox')] }]);
        stage.seek(micros(1));
      });
    watch();
    return { ...shown, user, stage, watch };
  }
  const badges = () => document.querySelectorAll('.mv-badge').length;

  it('has the strip under the picture and the badges on it, as the scene plays', async () => {
    const { user, stage } = await playing();
    expect(document.querySelector('.pr-move-room')).toBeNull();
    expect(badges()).toBeGreaterThan(0);
    // Behind the captions, and over the picture.
    expect(document.querySelector('.pr-scene-view > .pr-canvas ~ .mv-badges')).toBeTruthy();
    expect(button()!.closest('.pr-scene-view')).toBeNull();
    await user.click(button()!);
    await user.click(screen.getByRole('button', { name: /^Move penguin/ }));
    expect(stage.viewer.held()).toBeNull();
    // The camera's own buttons, off during a run, have the same names.
    const strip = screen.getByRole('group', { name: 'Moving penguin' });
    await user.click(within(strip).getByRole('button', { name: 'Slide right' }));
    expect(stage.viewer.held()).toBe('penguin');
  });

  it('keeps the strip on a pause, switched off, and hides the badges', async () => {
    const { user } = await playing();
    await user.click(button()!);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(badges()).toBe(0);
    const penguin = screen.getByRole('button', { name: /^Move penguin/ });
    expect(penguin.getAttribute('aria-disabled')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(badges()).toBeGreaterThan(0);
  });

  it('puts focus back on the controls when the run ends with focus in the strip', async () => {
    const { user, onAnnounce } = await playing([
      onScene('delay', { duration: { id: id(), kind: 'number', value: 1.5 } }),
      onScene('goToScene', { scene: words(exampleProduction().scenes[1]!.id) }),
    ]);
    await user.click(button()!);
    const penguin = screen.getByRole('button', { name: /^Move penguin/ });
    penguin.focus();
    await waitFor(() => expect(said(onAnnounce).at(-1)).toMatch(/^Next: /), {
      timeout: 5_000,
    });
    expect(button()!.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement?.textContent).toBe('Restart');
  });

  it('is a new strip for each run, and gone after Stop, with its space kept', async () => {
    const { user, watch } = await playing();
    await user.click(button()!);
    expect(button()!.getAttribute('aria-expanded')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Restart' }));
    await screen.findByRole('button', { name: 'Pause' });
    watch();
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(button()).toBeNull();
    expect(badges()).toBe(0);
    expect(document.querySelector('.pr-move-room')).toBeTruthy();
  });

  it('isn’t there, nor its space, in a scene with nothing to move', async () => {
    harness(exampleProduction());
    await screen.findByRole('button', { name: 'Rehearse' });
    expect(document.querySelector('.pr-move-room')).toBeNull();
    expect(button()).toBeNull();
  });
});

describe('the frame strip (07-ux 7.1)', () => {
  function strip(production: Production) {
    let rehearsed: Rehearsed = NONE_REHEARSED;
    const onPlaceChange = vi.fn<(place: Place) => void>();
    const makeStage: StageMaker = async () => new FakeStage() as Stage;
    const startWorker = () => {
      const { main, worker } = inMemoryPorts();
      const timers: Timers = { now: () => 0, every: () => () => undefined };
      serve(worker, STORY_LIBRARY, timers);
      return { port: main, terminate: () => {} };
    };
    function View() {
      const [r, setR] = useState<Rehearsed>(NONE_REHEARSED);
      rehearsed = r;
      return (
        <ThemeRoot>
          <ProductionStage
            production={production}
            scene={production.scenes[0]!.id}
            frame={production.frames[0]!.id}
            host={host}
            onGoToStoryboard={() => {}}
            announcement=""
            models={models}
            makeStage={makeStage}
            startWorker={startWorker}
            onPlaceChange={onPlaceChange}
            rehearsed={r}
            onRehearsed={setR}
          />
        </ThemeRoot>
      );
    }
    render(<View />);
    return { onPlaceChange, rehearsed: () => rehearsed };
  }

  it('shows every frame by scene with its status, and choosing one moves the place', async () => {
    const user = userEvent.setup();
    const p = exampleProduction();
    const { onPlaceChange } = strip(p);
    const list = screen.getByRole('listbox', { name: 'Frames' });
    const cards = within(list).getAllByRole('option');
    expect(cards).toHaveLength(p.frames.length);
    expect(cards[0]!.textContent).toMatch(/1\.1\s*Coded/);
    await user.click(cards.at(-1)!);
    const last = p.frames.find((f) => f.id === cards.at(-1)!.getAttribute('data-key'))!;
    expect(onPlaceChange).toHaveBeenLastCalledWith({ scene: last.scene, frame: last.id });
  });

  it('marks the frames a rehearsal reaches as Rehearsed', async () => {
    const user = userEvent.setup();
    const p = exampleProduction();
    strip(p);
    const rehearse = await screen.findByRole('button', { name: 'Rehearse' });
    await waitFor(() => expect(rehearse.hasAttribute('disabled')).toBe(false));
    await user.click(rehearse);
    const list = screen.getByRole('listbox', { name: 'Frames' });
    await waitFor(
      () => expect(within(list).getAllByRole('option')[0]!.textContent).toMatch(/Rehearsed/),
      { timeout: 4000 },
    );
  });
});

describe('speak lines on the scene view (spec 06 section 4)', () => {
  it('says when the lines are silent on this device, with their captions still showing', async () => {
    const voices = {
      state: { status: 'unavailable', silent: 2 },
      subscribe: () => () => {},
      start: () => {},
      stop: () => {},
    } as unknown as Voices;
    render(
      <ThemeRoot>
        <ProductionStage
          production={exampleProduction()}
          scene={exampleProduction().scenes[0]!.id}
          host={host}
          onGoToStoryboard={() => {}}
          announcement=""
          models={models}
          makeStage={async () => new FakeStage() as Stage}
          voices={voices}
        />
      </ThemeRoot>,
    );
    expect(
      await screen.findByText(
        'Speak lines are silent on this device for now. Their captions still show.',
      ),
    ).toBeTruthy();
  });
});
