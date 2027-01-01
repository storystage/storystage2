import type { EditorHost } from '@storystage/editor-contract';
import { applyAll } from '@storystage/ast';
import type { BackstageItem } from '@storystage/backstage';
import {
  exampleProduction,
  isMarkerField,
  openProduction,
  saveProduction,
  type Production,
} from '@storystage/production';
import { inMemoryPorts, serve, type Timers } from '@storystage/runtime';
import { newTrack, type Stage } from '@storystage/stage';
import type { ModelSource } from '@storystage/stage/babylon';
import { FakeStage } from '@storystage/stage/testing';
import { withSetup } from '@storystage/staging';
import {
  CAMERA,
  STORY_LIBRARY,
  type ObjectId,
  type TrackSetup,
  type Transform,
} from '@storystage/story-api';
import { classFor } from '@storystage/story-api/editing';
import { ThemeRoot } from '@storystage/ui';
import { useState } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmPictures } from '../picture/filmPictures.ts';
import type { StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import { useStudio, type Studio } from '../studio.ts';
import { modelFields, sceneType } from './characters.ts';
import { ProductionStage } from './ProductionStage.tsx';
import { stageFolds } from './folds.ts';
import { withBackdrop } from './setup.ts';
import { addTrack } from './tracks.ts';

// Both cards beside the stage start rolled up; these tests use what's in them.
beforeEach(() => stageFolds.set({ objects: false, check: false }));

// Editing the set-up on the scene view (07-ux 7.2) with S3's FakeStage: edit mode while nothing
// runs, choosing on the stage or in the list, handle drags as undo steps, Look around and Move
// the camera here, and In this shot.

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
    highlight: () => {},
    focus: () => {},
    selection: () => [],
    command: () => false,
  }),
}));

const models: ModelSourceHandle = {
  source: {} as ModelSource,
  prepare: async () => undefined,
  item: () => undefined,
  refused: [],
  catalogue: [],
  thumbnail: () => null,
  sketch: () => null,
  shelf: [],
  shelfBytes: async () => null,
  credits: { models: [], sounds: [] },
};
const host = { program: () => exampleProduction().program } as unknown as EditorHost;
const example = exampleProduction();
const PENGUIN = 'penguin' as ObjectId;

async function stage(
  production: Production = example,
  source: ModelSourceHandle = models,
  /** Runs before the set-up has been shown. */
  loading?: () => Promise<void>,
  canAdd = true,
) {
  let fake: FakeStage | null = null;
  const files = new FilmPictures();
  let latest: Studio | null = null;
  const onAnnounce = vi.fn<(text: string) => void>();
  const makeStage: StageMaker = async () => (fake = new FakeStage()) as Stage;
  const startWorker = () => {
    const { main, worker } = inMemoryPorts();
    const timers: Timers = { now: () => 0, every: () => () => undefined };
    serve(worker, STORY_LIBRARY, timers);
    return { port: main, terminate: () => {} };
  };
  let goTo: (scene: Production['scenes'][number]['id']) => void = () => {};
  function View() {
    const [scene, setScene] = useState(production.scenes[0]!.id);
    goTo = setScene;
    const studio = useStudio(production);
    latest = studio;
    const p = studio.production;
    return (
      <ThemeRoot>
        <ProductionStage
          production={p}
          scene={scene}
          host={host}
          onGoToStoryboard={() => {}}
          announcement=""
          models={source}
          makeStage={makeStage}
          startWorker={startWorker}
          studio={studio}
          pictures={{ files, canAdd }}
          onAnnounce={onAnnounce}
        />
      </ThemeRoot>
    );
  }
  render(<View />);
  await loading?.();
  // The set-up has been shown once In this shot says something.
  await screen.findByText(/^In this shot:/, {}, { timeout: 5_000 });
  return {
    fake: () => fake!,
    studio: () => latest!,
    onAnnounce,
    goTo: (i: number) => goTo(production.scenes[i]!.id),
  };
}

const setupOf = (studio: Studio) => studio.production.scenes[0]!.setup;
const penguinOf = (studio: Studio) => setupOf(studio).objects.find((o) => o.id === PENGUIN)!;
const list = () => screen.getByRole('listbox', { name: 'Objects in this scene' });

const penguinModel = () => example.scenes[0]!.setup.objects.find((o) => o.id === PENGUIN)!.model;

/** A point of the view where the stage finds `object`. */
function pointOn(fake: FakeStage, object: string): { x: number; y: number } {
  for (let y = 0; y < 360; y += 5)
    for (let x = 0; x < 640; x += 5) {
      const target = fake.pick(x, y).target;
      if (target && 'object' in target && target.object === object) return { x, y };
    }
  throw new Error(`${object} isn't in view`);
}

const moved = (t: Transform, dx: number): Transform => ({
  ...t,
  position: { ...t.position, x: t.position.x + dx },
});

describe('editing the set-up on the scene view (07-ux 7.2)', () => {
  it('is in edit mode while nothing runs, and names what the camera sees', async () => {
    const { fake } = await stage();
    expect(fake().isEditingNow()).toBe(true);
    expect(screen.getByText('In this shot: penguin, fox')).toBeTruthy();
  });

  it('has the stage say an empty billboard’s best size only where a picture can be added', async () => {
    const said = (fake: FakeStage) =>
      fake.calls.filter((c) => c.method === 'emptyBoards').at(-1)?.args[0];
    const on = await stage();
    expect(said(on.fake())).toBe('Best size: about 2,000 pixels on the longer side');
    act(() => on.studio().open(example, 'You can look at this film.'));
    await waitFor(() => expect(said(on.fake())).toBeNull());
    cleanup();
    // A school can switch adding pictures off.
    const off = await stage(example, models, undefined, false);
    expect(said(off.fake())).toBeNull();
  });

  // A press before then threw "nothing called camera", and did nothing (27 Dec 2026).
  it('leaves the view’s buttons off until the set-up is on the stage', async () => {
    let arrive = () => {};
    const held = new Promise<void>((resolve) => (arrive = resolve));
    const prepared = vi.fn(() => held);
    const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
    const look = () => screen.getByRole<HTMLInputElement>('radio', { name: 'Look around' });
    await stage(example, { ...models, prepare: prepared }, async () => {
      // There before the stage is: coming later, it took a line of its own at some widths, and the
      // page moved under a press on the way (27 Dec 2026).
      expect(button('Add a marker here').disabled).toBe(true);
      // The stage is made, and still empty.
      await waitFor(() => expect(prepared).toHaveBeenCalled());
      expect(look().disabled).toBe(true);
      expect(button('Zoom in').disabled).toBe(true);
      expect(button('Add a marker here').disabled).toBe(true);
      arrive();
    });
    expect(look().disabled).toBe(false);
    expect(button('Zoom in').disabled).toBe(false);
    expect(button('Add a marker here').disabled).toBe(false);
  });

  // The stage still had the last scene's view, and put a marker there in the new one (S1, 27 Dec).
  it('leaves the view’s buttons off as another scene comes, until it’s on the stage', async () => {
    let arrive = () => {};
    let held: Promise<void> = Promise.resolve();
    const { studio, goTo } = await stage(example, { ...models, prepare: () => held });
    const add = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Add a marker here' });
    const look = () => screen.getByRole<HTMLInputElement>('radio', { name: 'Look around' });
    expect(add().disabled).toBe(false);
    held = new Promise<void>((resolve) => (arrive = resolve));
    act(() => goTo(1));
    expect(add().disabled).toBe(true);
    expect(look().disabled).toBe(true);
    await userEvent.setup().click(add());
    // React Aria clicks for itself 80 ms after a press that no click followed, as on a button
    // that's off: before the scene arrives here, or it would count as a press on the button once on.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(studio().production.scenes[1]!.setup.markers).toEqual(example.scenes[1]!.setup.markers);
    arrive();
    await waitFor(() => expect(add().disabled).toBe(false));
    // A change to the scene that's shown doesn't take them away while it's drawn again.
    held = new Promise<void>(() => {});
    await userEvent.setup().click(add());
    expect(studio().production.scenes[1]!.setup.markers).toHaveLength(
      example.scenes[1]!.setup.markers.length + 1,
    );
    expect(add().disabled).toBe(false);
  });

  // A slow scene left behind was drawn under the one the learner had gone to (S1, 27 Dec).
  it('leaves a scene that arrives late off the stage once the learner has gone to another', async () => {
    let arrive = () => {};
    let held: Promise<void> = Promise.resolve();
    const { fake, goTo } = await stage(example, { ...models, prepare: () => held });
    const add = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Add a marker here' });
    const load = vi.spyOn(fake(), 'load');
    held = new Promise<void>((resolve) => (arrive = resolve));
    act(() => goTo(1));
    held = Promise.resolve();
    act(() => goTo(0));
    await waitFor(() => expect(add().disabled).toBe(false));
    expect(load.mock.calls.map(([setup]) => setup)).toEqual([example.scenes[0]!.setup]);
    await act(async () => {
      arrive();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(load.mock.calls.map(([setup]) => setup)).toEqual([example.scenes[0]!.setup]);
    expect(screen.getByText('In this shot: penguin, fox')).toBeTruthy();
    expect(add().disabled).toBe(false);
  });

  it('says nothing about a scene that fails to load once the learner has gone to another', async () => {
    let fail: (problem: Error) => void = () => {};
    let held: Promise<void> = Promise.resolve();
    const { goTo } = await stage(example, { ...models, prepare: () => held });
    held = new Promise<void>((_, reject) => (fail = reject));
    act(() => goTo(1));
    held = Promise.resolve();
    act(() => goTo(0));
    await screen.findByText('In this shot: penguin, fox');
    await act(async () => {
      fail(new Error('gone'));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(
      screen.queryByText('The scene’s set-up couldn’t be shown. Try choosing the scene again.'),
    ).toBeNull();
  });

  it('adds a model from Backstage as of the class the learner made for it (0074)', async () => {
    const model = penguinModel();
    // Made under the model's old name, so only its objects find it (S6, #624).
    const made = classFor(
      example.program,
      { name: 'Old penguin', storyClass: 'Flyer' },
      modelFields(example, model),
    )!;
    const taught = { ...example, program: applyAll(example.program, made.edits).program };
    const item = {
      id: model,
      section: 'cast',
      class: 'Flyer',
      displayName: 'Emperor penguin',
      themes: [],
      defaultSize: { height: 1 },
    } as unknown as BackstageItem;
    const { studio } = await stage(taught, { ...models, catalogue: [item], item: () => item });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Cast' }));
    await user.click(screen.getByRole('button', { name: 'Add Emperor penguin to the scene' }));
    const added = setupOf(studio()).objects.at(-1)!;
    expect(added).toMatchObject({ model, class: 'Flyer' });
    const fields = studio().production.program.types.flatMap((t) => t.fields);
    expect(fields.find((f) => f.name === added.id)!.type).toEqual({
      kind: 'user',
      type: made.type,
    });
  });

  it('chooses an object clicked on the stage, in the list too, and nothing on the ground', async () => {
    const { fake } = await stage();
    const at = pointOn(fake(), 'penguin');
    act(() => fake().tap(at.x, at.y));
    await waitFor(() =>
      expect(
        within(list())
          .getByRole('option', { name: /^penguin/ })
          .getAttribute('aria-selected'),
      ).toBe('true'),
    );
    expect(fake().chosen()).toEqual({ object: PENGUIN });
    act(() => fake().tap(5, 5));
    await waitFor(() => expect(fake().chosen()).toBeNull());
  });

  it('gives an object chosen in the list the stage’s handles', async () => {
    const user = userEvent.setup();
    const { fake } = await stage();
    await user.click(within(list()).getByRole('option', { name: /^fox/ }));
    await waitFor(() => expect(fake().chosen()).toEqual({ object: 'fox' }));
  });

  it('writes a handle drag when it’s let go, as one undo step named for what it did', async () => {
    const { fake, studio } = await stage();
    const before = penguinOf(studio()).transform;
    act(() =>
      fake().drag({ target: { object: PENGUIN }, transform: moved(before, 0.5), final: false }),
    );
    expect(penguinOf(studio()).transform).toEqual(before);
    act(() =>
      fake().drag({ target: { object: PENGUIN }, transform: moved(before, 1), final: true }),
    );
    expect(penguinOf(studio()).transform.position.x).toBeCloseTo(before.position.x + 1);
    expect(studio().undoLabel).toBe('Move penguin');
    const bigger = { ...penguinOf(studio()).transform, scale: { x: 2, y: 2, z: 2 } };
    act(() => fake().drag({ target: { object: PENGUIN }, transform: bigger, final: true }));
    expect(studio().undoLabel).toBe('Resize penguin');
    act(() => studio().undo());
    act(() => studio().undo());
    expect(penguinOf(studio()).transform).toEqual(before);
  });

  it('turns the scene’s shadows off and on, one undo step each, and shows it (spec 21, 26.3)', async () => {
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    const load = vi.spyOn(fake(), 'load');
    const shadows = () =>
      screen.getByRole('switch', { name: 'Shadows in this scene' }) as HTMLInputElement;
    // On unless turned off: the film says nothing about them.
    expect(shadows().checked).toBe(true);
    expect('shadows' in setupOf(studio())).toBe(false);
    const before = studio().production;
    await user.click(shadows());
    expect(shadows().checked).toBe(false);
    expect(setupOf(studio()).shadows).toBe(false);
    expect(studio().undoLabel).toBe('Turn shadows off in scene 1');
    // Only this scene's, and the stage is given the set-up without them.
    expect(studio().production.scenes.slice(1)).toEqual(before.scenes.slice(1));
    await waitFor(() => expect(load.mock.lastCall?.[0]).toMatchObject({ shadows: false }));
    // On again leaves the field out, so the film is as if it had never been changed.
    await user.click(shadows());
    expect(studio().undoLabel).toBe('Turn shadows on in scene 1');
    expect(studio().production.scenes).toEqual(before.scenes);
    expect('shadows' in setupOf(studio())).toBe(false);
    act(() => studio().undo());
    expect(shadows().checked).toBe(false);
    act(() => studio().undo());
    expect(shadows().checked).toBe(true);
  });

  it('says whether the Room can be seen into, one undo step each, only while there is one', async () => {
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    const load = vi.spyOn(fake(), 'load');
    const open = () =>
      screen.queryByRole<HTMLInputElement>('switch', { name: 'See into the Room from outside' });
    const ground = (id: string) =>
      act(() =>
        studio().commit(
          'Choose a ground',
          withBackdrop(studio().production, studio().production.scenes[0]!.id, 'ground', id),
        ),
      );
    expect(open()).toBeNull();
    const shadows = screen.getByRole('switch', { name: 'Shadows in this scene' });
    shadows.focus();
    ground('storystage/Ground/room');
    // It comes without moving the keyboard.
    expect(document.activeElement).toBe(shadows);
    // Solid walls to begin with, and the film says nothing about them.
    expect(open()!.checked).toBe(false);
    expect('roomOpen' in setupOf(studio()).backdrop).toBe(false);
    expect(document.getElementById(open()!.getAttribute('aria-describedby')!)?.textContent).toBe(
      'If the camera is outside, any wall or ceiling in its way is left out, like a doll’s house with an open side.',
    );
    const before = studio().production;
    open()!.focus();
    await user.keyboard(' ');
    expect(open()!.checked).toBe(true);
    expect(document.activeElement).toBe(open());
    expect(setupOf(studio()).backdrop.roomOpen).toBe(true);
    expect(studio().undoLabel).toBe('Turn on seeing into the Room in scene 1');
    // Only this scene's, and the stage is given it.
    expect(studio().production.scenes.slice(1)).toEqual(before.scenes.slice(1));
    await waitFor(() =>
      expect(load.mock.lastCall?.[0]).toMatchObject({ backdrop: { roomOpen: true } }),
    );
    // Off leaves the field out, so the film is as if it had never been changed.
    await user.keyboard(' ');
    expect(studio().undoLabel).toBe('Turn off seeing into the Room in scene 1');
    expect(studio().production.scenes).toEqual(before.scenes);
    act(() => studio().undo());
    expect(open()!.checked).toBe(true);
    // Another ground has no walls: the switch goes, and what it said with it.
    ground('storystage/Ground/grass');
    expect(open()).toBeNull();
    expect('roomOpen' in setupOf(studio()).backdrop).toBe(false);
    ground('storystage/Ground/room');
    expect(open()!.checked).toBe(false);
    // The Room chosen again when it's the ground already starts it afresh, solid too.
    await user.click(open()!);
    act(() =>
      studio().commit(
        'See through the ground',
        withSetup(studio().production, studio().production.scenes[0]!.id, (setup) => ({
          ...setup,
          backdrop: { ...setup.backdrop, groundOpacity: 0.5 },
        })),
      ),
    );
    expect(setupOf(studio()).backdrop).toMatchObject({ roomOpen: true, groundOpacity: 0.5 });
    ground('storystage/Ground/room');
    expect(setupOf(studio()).backdrop).not.toHaveProperty('roomOpen');
    expect(setupOf(studio()).backdrop).not.toHaveProperty('groundOpacity');
  });

  it('shows whether the Room can be seen into, but can’t change it, in a film that can’t be', async () => {
    const { studio } = await stage();
    const [first, ...rest] = example.scenes;
    const backdrop = { ...first!.setup.backdrop, ground: 'storystage/Ground/room', roomOpen: true };
    const seen = {
      ...example,
      scenes: [{ ...first!, setup: { ...first!.setup, backdrop } }, ...rest],
    } as Production;
    act(() => studio().open(seen, 'This film is for looking at.'));
    const open = screen.getByRole<HTMLInputElement>('switch', {
      name: 'See into the Room from outside',
    });
    expect(open.checked).toBe(true);
    expect(open.disabled).toBe(true);
  });

  it('shows a film’s Shadows choice, but can’t change it, when the film can’t be changed', async () => {
    const { studio } = await stage();
    const [first, ...rest] = example.scenes;
    const off = {
      ...example,
      scenes: [{ ...first!, setup: { ...first!.setup, shadows: false } }, ...rest],
    };
    act(() => studio().open(off, 'This film is for looking at.'));
    const shadows = screen.getByRole('switch', {
      name: 'Shadows in this scene',
    }) as HTMLInputElement;
    expect(shadows.checked).toBe(false);
    expect(shadows.disabled).toBe(true);
  });

  it('picks an object up from the list by keyboard, as one undo step, saying where it is', async () => {
    const user = userEvent.setup();
    const { fake, studio, onAnnounce } = await stage();
    const before = penguinOf(studio()).transform;
    const penguin = () => within(list()).getByRole('option', { name: /^penguin/ });
    await user.click(penguin());
    await user.keyboard('{Enter}');
    expect(onAnnounce).toHaveBeenLastCalledWith(
      'Picked up penguin. Arrow keys move it, Page Up and Page Down raise and lower it, [ and ] turn it, plus and minus resize it, Enter puts it down.',
    );
    expect(penguin().hasAttribute('data-lifted')).toBe(true);
    // The example's camera looks along +Z: Up is away from it, Right is its right (-X).
    await user.keyboard('{ArrowUp}{Shift>}{ArrowRight}{/Shift}{PageUp}]+');
    const now = penguinOf(studio()).transform;
    expect(now.position.z).toBeCloseTo(before.position.z + 0.1);
    expect(now.position.x).toBeCloseTo(before.position.x - 1);
    expect(now.position.y).toBeCloseTo(before.position.y + 0.1);
    expect(now.scale.x).toBeCloseTo(before.scale.x * 1.1);
    // The keys moved the penguin, not the focus, and the stage shows it where it is.
    expect(document.activeElement).toBe(penguin());
    await waitFor(() => expect(fake().transform(PENGUIN)).toEqual(now));
    await user.keyboard('{Enter}');
    expect(penguin().hasAttribute('data-lifted')).toBe(false);
    expect(onAnnounce.mock.lastCall?.[0]).toMatch(/^Put down penguin at x -?[\d.]+, y 0\.1, z /);
    // One pick-up, one step, named for what it did first.
    expect(studio().undoLabel).toBe('Move penguin');
    act(() => studio().undo());
    expect(penguinOf(studio()).transform).toEqual(before);
  });

  it('puts an object down with Esc, or when focus leaves the list, and lists by arrow keys otherwise', async () => {
    const user = userEvent.setup();
    const { studio } = await stage();
    const option = (name: RegExp) => within(list()).getByRole('option', { name });
    await user.click(option(/^penguin/));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(option(/^fox/));
    await user.keyboard('{Enter}{ArrowUp}{Escape}');
    expect(option(/^fox/).hasAttribute('data-lifted')).toBe(false);
    await user.keyboard('{Enter}');
    expect(option(/^fox/).hasAttribute('data-lifted')).toBe(true);
    await user.tab();
    expect(option(/^fox/).hasAttribute('data-lifted')).toBe(false);
    // Two pick-ups, two steps.
    expect(studio().undoLabel).toBe('Move fox');
  });

  it('moves the scene’s camera to Look around’s view, as one undo step', async () => {
    const user = userEvent.setup();
    const { fake, studio, onAnnounce } = await stage();
    expect(screen.queryByRole('button', { name: 'Move the camera here' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Look around' }));
    const view = moved(fake().viewTransform(), 2);
    act(() => fake().moveView(view));
    await user.click(screen.getByRole('button', { name: 'Move the camera here' }));
    expect(setupOf(studio()).camera.transform).toEqual(view);
    expect(studio().undoLabel).toBe('Move the camera');
    expect(onAnnounce).toHaveBeenLastCalledWith('The scene’s camera is where the view is now.');
    // The camera's own handles write it too.
    const back = moved(view, -2);
    act(() => fake().drag({ target: { object: CAMERA }, transform: back, final: true }));
    expect(setupOf(studio()).camera.transform).toEqual(back);
  });

  it('moves Look around’s view by its buttons, and never the scene’s camera (07-ux 7.2)', async () => {
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    const camera = setupOf(studio()).camera.transform;
    await user.click(screen.getByRole('radio', { name: 'Look around' }));
    const before = fake().viewTransform();
    await user.click(screen.getByRole('button', { name: 'Slide left' }));
    await user.click(screen.getByRole('button', { name: 'Circle round to the left' }));
    expect(fake().viewTransform()).not.toEqual(before);
    expect(setupOf(studio()).camera.transform).toEqual(camera);
    expect(studio().undoLabel).toBeNull();
  });

  it('moves the scene’s camera by the buttons in Camera view, one undo step a press', async () => {
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    const camera = setupOf(studio()).camera.transform;
    const zoomed = fake().steppedCamera('zoomIn').transform;
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(setupOf(studio()).camera.transform).toEqual(zoomed);
    expect(studio().undoLabel).toBe('Zoom the camera in');
    await user.click(screen.getByRole('button', { name: 'Rise and look down' }));
    expect(studio().undoLabel).toBe('Raise the camera to look down');
    act(() => studio().undo());
    act(() => studio().undo());
    expect(setupOf(studio()).camera.transform).toEqual(camera);
  });

  it('keeps circling round the same point through presses one after another, until the camera moves otherwise', async () => {
    // S3's note 1 on #676, and #678: a run of steps carries `around`, so the camera doesn't
    // swing off round something far away when what was in shot leaves it.
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    const stepped = vi.spyOn(fake(), 'steppedCamera');
    const circle = screen.getByRole('button', { name: 'Circle round to the left' });
    await user.click(circle);
    await user.click(circle);
    expect(stepped.mock.calls[0]![1]).toBeUndefined();
    expect(stepped.mock.calls[1]![1]).toEqual(stepped.mock.results[0]!.value.around);
    // An undo moves the camera some other way: the next step finds its point afresh.
    act(() => studio().undo());
    await user.click(circle);
    expect(stepped.mock.calls[2]![1]).toBeUndefined();
  });

  it('rehearses in Camera view, with no handles, and edits again after Stop', async () => {
    const user = userEvent.setup();
    const { fake } = await stage();
    await user.click(screen.getByRole('radio', { name: 'Look around' }));
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    expect(fake().isEditingNow()).toBe(false);
    expect((screen.getByRole('radio', { name: 'Look around' }) as HTMLInputElement).disabled).toBe(
      true,
    );
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(fake().isEditingNow()).toBe(true));
    expect((screen.getByRole('radio', { name: 'Camera view' }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('adds a marker where the view is, chosen and listed, as one undo step', async () => {
    const user = userEvent.setup();
    const { fake, studio, onAnnounce } = await stage();
    // In Camera view, the view is the scene's camera.
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    expect(setupOf(studio()).markers).toEqual([
      { id: 'marker1', transform: setupOf(studio()).camera.transform },
    ]);
    expect(studio().undoLabel).toBe('Add marker1');
    expect(onAnnounce).toHaveBeenLastCalledWith(
      'marker1 is where the view is, in Objects in this scene.',
    );
    const marker1 = within(list()).getByRole('option', { name: /^marker1/ });
    expect(marker1.textContent).toBe('marker1Marker');
    await waitFor(() => expect(marker1.getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(fake().chosen()).toEqual({ marker: 'marker1' }));
    // In Look around, where the view is now.
    await user.click(screen.getByRole('radio', { name: 'Look around' }));
    const view = moved(fake().viewTransform(), 3);
    act(() => fake().moveView(view));
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    expect(setupOf(studio()).markers.map((m) => [m.id, m.transform])).toEqual([
      ['marker1', setupOf(studio()).camera.transform],
      ['marker2', view],
    ]);
    act(() => studio().undo());
    expect(setupOf(studio()).markers.map((m) => m.id)).toEqual(['marker1']);
  });

  it('keeps a marker added far back where it is, past the boxes’ limits (S3’s #1068)', async () => {
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    // Zoom out can now stand 1 km back from a life-size pyramid, and a marker keeps that view.
    await user.click(screen.getByRole('radio', { name: 'Look around' }));
    const far: Transform = { ...fake().viewTransform(), position: { x: 900, y: 300, z: -700 } };
    act(() => fake().moveView(far));
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    const at = () => setupOf(studio()).markers[0]!.transform.position;
    expect(at()).toEqual({ x: 900, y: 300, z: -700 });
    // Going through its boxes changes nothing: none is pulled back to its limit.
    await user.click(screen.getByRole('textbox', { name: 'x (m)' }));
    await user.tab();
    await user.tab();
    await user.tab();
    expect(at()).toEqual({ x: 900, y: 300, z: -700 });
    expect(studio().undoLabel).toBe('Add marker1');
    // A step goes on from where it is, not from the limit, so it can be brought in by steps; nothing
    // takes it further out, and a typed value still keeps within the limits.
    await user.click(screen.getByRole('textbox', { name: 'x (m)' }));
    await user.keyboard('{ArrowDown}');
    expect(at().x).toBeCloseTo(899.9, 6);
    await user.keyboard('{ArrowUp}');
    expect(at().x).toBeCloseTo(899.9, 6);
    await user.clear(screen.getByRole('textbox', { name: 'y (m)' }));
    await user.type(screen.getByRole('textbox', { name: 'y (m)' }), '4000');
    await user.tab();
    expect(at().y).toBe(300);
  });

  it('undoes and redoes the stage’s steps by its buttons and by Ctrl+Z, saying what (7.5)', async () => {
    const user = userEvent.setup();
    const { studio, onAnnounce } = await stage();
    const toolbar = screen.getByRole('toolbar', { name: 'Undo and redo' });
    const undo = within(toolbar).getByRole('button', { name: /^Undo/ });
    const redo = within(toolbar).getByRole('button', { name: /^Redo/ });
    expect(undo.hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    // The button names its step for screen readers.
    expect(undo.textContent).toBe('Undo: Add marker1');
    await user.click(undo);
    expect(setupOf(studio()).markers).toEqual([]);
    expect(onAnnounce).toHaveBeenLastCalledWith('Undone: Add marker1');
    await user.click(redo);
    expect(setupOf(studio()).markers.map((m) => m.id)).toEqual(['marker1']);
    expect(onAnnounce).toHaveBeenLastCalledWith('Redone: Add marker1');
    // The keys, outside text fields.
    await user.click(document.body);
    await user.keyboard('{Control>}z{/Control}');
    expect(setupOf(studio()).markers).toEqual([]);
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(setupOf(studio()).markers.map((m) => m.id)).toEqual(['marker1']);
    // In a text field, Ctrl+Z is the field's own.
    within(list())
      .getByRole('option', { name: /^marker1/ })
      .click();
    const x = await screen.findByRole('textbox', { name: 'x (m)' });
    await user.click(x);
    await user.keyboard('{Control>}z{/Control}');
    expect(setupOf(studio()).markers.map((m) => m.id)).toEqual(['marker1']);
  });

  it('moves a marker by its fields and by the keyboard, and removes it', async () => {
    const user = userEvent.setup();
    const { studio, onAnnounce } = await stage();
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    const fields = screen.getByRole('group', { name: 'Where marker1 is' });
    // A place and a turn, and no size.
    expect(within(fields).queryByRole('textbox', { name: 'Size' })).toBeNull();
    const x = within(fields).getByRole('textbox', { name: 'x (m)' });
    await user.clear(x);
    await user.type(x, '2');
    await user.tab();
    const marker = () => setupOf(studio()).markers[0]!;
    expect(marker().transform.position.x).toBe(2);
    expect(studio().undoLabel).toBe('Move marker1');
    await user.click(within(list()).getByRole('option', { name: /^marker1/ }));
    await user.keyboard('{Enter}{PageUp}+{Enter}');
    expect(marker().transform.position.y).toBeCloseTo(
      example.scenes[0]!.setup.camera.transform.position.y + 0.1,
    );
    expect(marker().transform.scale.x).toBe(1);
    expect(onAnnounce.mock.lastCall?.[0]).toMatch(/^Put down marker1 at x 2, y [\d.]+, z /);
    await user.click(screen.getByRole('button', { name: 'Remove marker1 from the scene' }));
    expect(setupOf(studio()).markers).toEqual([]);
    expect(studio().undoLabel).toBe('Remove marker1');
    expect(within(list()).queryByRole('option', { name: /^marker1/ })).toBeNull();
  });

  it('gives a marker its field in the code, which goes with it by Undo and Remove (7.21)', async () => {
    const user = userEvent.setup();
    const { studio } = await stage();
    const fields = () =>
      sceneType(studio().production, example.scenes[0]!.id)!.fields.filter(isMarkerField);
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    expect(fields().map((x) => x.name)).toEqual(['marker1']);
    act(() => studio().undo());
    expect(fields()).toEqual([]);
    act(() => studio().redo());
    expect(fields().map((x) => x.name)).toEqual(['marker1']);
    await user.click(within(list()).getByRole('option', { name: /^marker1/ }));
    await user.click(screen.getByRole('button', { name: 'Remove marker1 from the scene' }));
    expect(fields()).toEqual([]);
  });

  it('puts a marker on the ground, and says so if it’s there already (7.21)', async () => {
    const user = userEvent.setup();
    const { studio, onAnnounce } = await stage();
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    const at = () => setupOf(studio()).markers[0]!.transform;
    const { x, z } = at().position;
    await user.click(screen.getByRole('button', { name: 'Put on the ground' }));
    expect(at().position).toEqual({ x, y: 0, z });
    expect([at().rotation.x, at().rotation.z]).toEqual([0, 0]);
    expect(studio().undoLabel).toBe('Put marker1 on the ground');
    expect(onAnnounce).toHaveBeenLastCalledWith('marker1 is on the ground.');
    expect(screen.queryByText('marker1 is already on the ground.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Put on the ground' }));
    expect(screen.getByText('marker1 is already on the ground.')).toBeTruthy();
    act(() => studio().undo());
    expect(at().position.y).toBeGreaterThan(0);
    // An object has neither button.
    await user.click(within(list()).getByRole('option', { name: /^penguin/ }));
    expect(screen.queryByRole('button', { name: 'Put on the ground' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
  });

  it('renames a marker, keeping it chosen, and says why a name can’t be used (7.21)', async () => {
    const user = userEvent.setup();
    const { fake, studio, onAnnounce } = await stage();
    await user.click(screen.getByRole('button', { name: 'Add a marker here' }));
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename marker1' });
    const box = within(dialog).getByRole('textbox', { name: 'Name for this marker' });
    await user.clear(box);
    await user.type(box, 'penguin{Enter}');
    expect(
      within(dialog).getByText(/already something called penguin here\. Try another name\./),
    ).toBeTruthy();
    await user.clear(box);
    await user.type(box, 'by the door{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(setupOf(studio()).markers.map((m) => m.id)).toEqual(['byTheDoor']);
    expect(studio().undoLabel).toBe('Rename marker1');
    expect(onAnnounce).toHaveBeenLastCalledWith('marker1 is now called byTheDoor.');
    const row = within(list()).getByRole('option', { name: /^byTheDoor/ });
    expect(row.getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(fake().chosen()).toEqual({ marker: 'byTheDoor' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' })),
    );
    // Left as it is, or typed as words again, it's no step.
    for (const typed of ['', 'by the door']) {
      await user.click(screen.getByRole('button', { name: 'Rename' }));
      const again = await screen.findByRole('textbox', { name: 'Name for this marker' });
      if (typed) await user.clear(again);
      await user.type(again, `${typed}{Enter}`);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
    expect(onAnnounce).toHaveBeenLastCalledWith('marker1 is now called byTheDoor.');
    act(() => studio().undo());
    expect(setupOf(studio()).markers.map((m) => m.id)).toEqual(['marker1']);
  });

  it('has no handles or Move the camera here on a film that can’t be changed', async () => {
    const user = userEvent.setup();
    const { fake, studio } = await stage();
    await act(async () => studio().open(example, 'It’s handed in.'));
    await waitFor(() => expect(fake().isEditingNow()).toBe(false));
    expect(screen.queryByRole('button', { name: 'Add a marker here' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Look around' }));
    expect(screen.queryByRole('button', { name: 'Move the camera here' })).toBeNull();
  });
});

describe('tracks (spec 24, section 6)', () => {
  const tracks = (s: Studio) => setupOf(s).tracks ?? [];
  const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(screen.getByRole('button', { name }));
  /** Add a track, chosen by its shape. */
  async function add(user: ReturnType<typeof userEvent.setup>, shape: string, rails = true) {
    await press(user, 'Add a track');
    await user.click(screen.getByRole('radio', { name: shape }));
    if (!rails) await user.click(screen.getByRole('switch', { name: 'With rails' }));
    await press(user, 'Add track');
  }
  /** Chooses the whole track, or a point of it. */
  async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(screen.getByRole('button', { name: /What to change/ }));
    await user.click(await screen.findByRole('option', { name }));
  }

  it('adds a shape where they look, chosen and listed, as one undo step', async () => {
    const { fake, studio, onAnnounce } = await stage();
    const user = userEvent.setup();
    await add(user, 'Oval');
    expect(tracks(studio())).toMatchObject([
      { id: 'track1', looped: true, rails: { gauge: 2.02 }, points: { length: 6 } },
    ]);
    expect(studio().undoLabel).toBe('Add track1');
    expect(onAnnounce).toHaveBeenCalledWith(expect.stringMatching(/^track1 is on the ground/));
    expect(within(list()).getByRole('option', { name: /^track1/ }).textContent).toBe('track1Track');
    await waitFor(() => expect(fake().chosen()).toEqual({ track: 'track1' }));
    act(() => studio().undo());
    expect(tracks(studio())).toEqual([]);
  });

  it('by keyboard and buttons alone: a point added, raised and taken out, and the rails off', async () => {
    const { fake, studio, onAnnounce } = await stage();
    const user = userEvent.setup();
    await add(user, 'Circle', false);
    expect(tracks(studio())[0]).not.toHaveProperty('rails');
    await choose(user, 'Point 2 of 4');
    await waitFor(() => expect(fake().chosen()).toEqual({ track: 'track1', point: 1 }));
    await press(user, 'Add a point after this');
    expect(tracks(studio())[0]!.points).toHaveLength(5);
    expect(onAnnounce).toHaveBeenCalledWith('Added point 3 of 5.');
    await waitFor(() => expect(fake().chosen()).toEqual({ track: 'track1', point: 2 }));
    // The arrow keys and Page Up, from any of the buttons that move it.
    act(() => screen.getByRole('button', { name: 'Move up' }).focus());
    await user.keyboard('{PageUp}{PageUp}');
    expect(tracks(studio())[0]!.points[2]!.position.y).toBeCloseTo(0.2, 6);
    expect(studio().undoLabel).toBe('Move Point 3 of track1');
    await press(user, 'Put on the ground');
    expect(tracks(studio())[0]!.points[2]!.position.y).toBe(0);
    await press(user, 'Remove this point');
    expect(tracks(studio())[0]!.points).toHaveLength(4);
    expect(onAnnounce).toHaveBeenCalledWith('Removed point 3. 4 points are left.');
    await user.click(screen.getByRole('switch', { name: 'Show the rails' }));
    expect(tracks(studio())[0]!.rails).toEqual({ gauge: 2.02 });
    // Undone to where it began, one press at a time.
    for (let n = 0; n < 7; n++) act(() => studio().undo());
    expect(tracks(studio())).toEqual([]);
  });

  it('chooses the whole track when the chosen point is undone', async () => {
    const { fake, studio } = await stage();
    const user = userEvent.setup();
    await add(user, 'Straight line');
    await choose(user, 'Point 2 of 2');
    await press(user, 'Add a point after this');
    await waitFor(() => expect(fake().chosen()).toEqual({ track: 'track1', point: 2 }));
    act(() => studio().undo());
    await waitFor(() => expect(fake().chosen()).toEqual({ track: 'track1' }));
    expect(screen.getByRole('button', { name: /What to change/ }).textContent).toMatch(
      /The whole track/,
    );
  });

  it('says what stopped a change, and leaves the track as it was', async () => {
    const { studio } = await stage();
    const user = userEvent.setup();
    await add(user, 'Straight line');
    const before = tracks(studio());
    await user.click(screen.getByRole('switch', { name: 'Loop' }));
    expect(screen.getByText('A loop needs at least 3 points.').getAttribute('role')).toBe('status');
    await choose(user, 'Point 1 of 2');
    await press(user, 'Remove this point');
    expect(screen.getByText('A track needs at least 2 points.')).toBeTruthy();
    expect(tracks(studio())).toEqual(before);
    const y = screen.getByRole('textbox', { name: 'y (m)' });
    await user.clear(y);
    await user.type(y, '45{Enter}');
    expect(screen.getByText('That’s as steep as a track can be.')).toBeTruthy();
    expect(tracks(studio())[0]!.points[0]!.position.y).toBeGreaterThan(10);
  });

  it('writes a drag on the picture once it’s let go, and says what stopped it', async () => {
    const { fake, studio } = await stage();
    const user = userEvent.setup();
    await add(user, 'Straight line');
    const was = tracks(studio())[0]!;
    const track = {
      ...was,
      points: was.points.map((p, n) => (n === 1 ? { position: { ...p.position, z: 9 } } : p)),
    };
    const target = { track: 'track1', point: 1 };
    const drag = { did: 'movedPoint', target, track, stopped: null } as const;
    act(() => fake().dragTrack({ ...drag, final: false }));
    expect(tracks(studio())[0]).toEqual(was);
    act(() => fake().dragTrack({ ...drag, stopped: 'slope', final: true }));
    expect(tracks(studio())[0]).toEqual(track);
    expect(studio().undoLabel).toBe('Move a point of track1');
    expect(screen.getByText('That’s as steep as a track can be.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /What to change/ }).textContent).toMatch(/Point 2/);
    // A plus where there's no room for a point changes nothing, and is no step to undo.
    act(() =>
      fake().dragTrack({
        did: 'addedPoint',
        target: { track: 'track1' },
        track,
        stopped: 'close',
        final: true,
      }),
    );
    expect(studio().undoLabel).toBe('Move a point of track1');
    expect(
      screen.getByText(/^That would put two points less than 10 centimetres apart/),
    ).toBeTruthy();
  });

  // The stage's own drag has no edge (S3's find, 30 Dec).
  it('keeps a drag on the picture within the panel’s edges, in the film and on the picture', async () => {
    const { fake, studio } = await stage();
    const user = userEvent.setup();
    await press(user, 'Add a track');
    await user.click(screen.getByRole('radio', { name: 'Straight line' }));
    await press(user, 'Add track');
    const raised = (up: number, only?: number) => {
      const was = tracks(studio())[0]!;
      const points = was.points.map((p, n) =>
        only === undefined || n === only
          ? { position: { ...p.position, y: p.position.y + up } }
          : p,
      );
      return { ...was, points };
    };
    const drag = { target: { track: 'track1' }, stopped: null, final: true } as const;
    /** The heights on the picture, as the stage was last told. */
    const onPicture = () => {
      const told = fake().calls.findLast((c) => c.method === 'setTrack' || c.method === 'load')!;
      const track =
        told.method === 'load'
          ? (told.args[0] as Production['scenes'][number]['setup']).tracks![0]!
          : (told.args[1] as TrackSetup);
      return track.points.map((p) => p.position.y);
    };
    const inFilm = () => tracks(studio())[0]!.points.map((p) => p.position.y);

    act(() => fake().dragTrack({ ...drag, did: 'movedTrack', track: raised(60) }));
    expect(inFilm()).toEqual([50, 50]);
    await waitFor(() => expect(onPicture()).toEqual([50, 50]));
    expect(screen.getByText('track1 can’t go any further that way.')).toBeTruthy();
    // At the edge already: no step, and the picture goes back.
    const label = studio().undoLabel;
    const film = studio().production;
    act(() => fake().dragTrack({ ...drag, did: 'movedTrack', track: raised(5) }));
    expect(studio().production).toBe(film);
    expect(studio().undoLabel).toBe(label);
    await waitFor(() => expect(onPicture()).toEqual([50, 50]));

    const target = { track: 'track1', point: 1 };
    act(() => fake().dragTrack({ ...drag, target, did: 'movedPoint', track: raised(3, 1) }));
    expect(inFilm()).toEqual([50, 50]);
    await waitFor(() => expect(onPicture()).toEqual([50, 50]));
    expect(screen.getByText('Point 2 can’t go any further that way.')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'y (m)' }).value).toBe('50');
  });

  // Undo took back steps with nothing to see (S1's find, 30 Dec).
  it('makes no step of a press that a limit stops at once, in the panel or in the list', async () => {
    const line = newTrack('straight', { x: 0, y: 0, z: 0 }, { rails: false });
    const points = line.points.map((p) => ({ position: { ...p.position, y: 50 } }));
    const high = addTrack(example, example.scenes[0]!.id, { ...line, points }, false, (n) => n);
    if (!high.ok) throw new Error(high.refusal.code);
    const { studio, onAnnounce } = await stage(high.step.production);
    const user = userEvent.setup();
    await user.click(within(list()).getByRole('option', { name: /^track1/ }));
    await press(user, 'Move up');
    expect(screen.getByText('track1 can’t go any further that way.')).toBeTruthy();
    expect(studio().undoLabel).toBeNull();
    act(() =>
      within(list())
        .getByRole('option', { name: /^track1/ })
        .focus(),
    );
    await user.keyboard('{Enter}{PageUp}{Enter}');
    expect(onAnnounce).toHaveBeenLastCalledWith('Put down track1.');
    expect(studio().undoLabel).toBeNull();
  });

  it('keeps how far apart the rails were when they’re hidden and shown again', async () => {
    const { studio } = await stage();
    const user = userEvent.setup();
    await add(user, 'Circle');
    const gap = screen.getByRole('textbox', { name: 'Gap between rails (m)' });
    await user.clear(gap);
    await user.type(gap, '1.5{Enter}');
    const rails = screen.getByRole('switch', { name: 'Show the rails' });
    await user.click(rails);
    expect(tracks(studio())[0]).not.toHaveProperty('rails');
    await user.click(rails);
    expect(tracks(studio())[0]!.rails).toEqual({ gauge: 1.5 });
  });

  it('starts a direction of its own from the one worked out', async () => {
    const { studio } = await stage();
    const user = userEvent.setup();
    await add(user, 'Straight line');
    await choose(user, 'Point 1 of 2');
    expect(screen.queryByRole('textbox', { name: 'Turn (turns)' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'My own' }));
    const heading = tracks(studio())[0]!.points[0]!.heading!;
    expect([0, 0.25, 0.5, 0.75]).toContain(heading);
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Turn (turns)' }).value).toBe(
      String(heading),
    );
    await user.click(screen.getByRole('radio', { name: 'Automatic' }));
    expect(tracks(studio())[0]!.points[0]).not.toHaveProperty('heading');
  });

  it('picks all of it up from the list: moved, made bigger and put down as one step', async () => {
    const { studio, onAnnounce } = await stage();
    const user = userEvent.setup();
    await add(user, 'Circle');
    const before = tracks(studio())[0]!;
    act(() =>
      within(list())
        .getByRole('option', { name: /^track1/ })
        .focus(),
    );
    await user.keyboard('{Enter}{PageUp}{+}{Enter}');
    expect(onAnnounce).toHaveBeenCalledWith(expect.stringMatching(/^Picked up track1\./));
    expect(onAnnounce).toHaveBeenLastCalledWith('Put down track1.');
    const now = tracks(studio())[0]!;
    expect(now.points.every((p) => Math.abs(p.position.y - 0.1) < 1e-9)).toBe(true);
    const wide = (t: typeof now) =>
      Math.max(...t.points.map((p) => p.position.x)) -
      Math.min(...t.points.map((p) => p.position.x));
    expect(wide(now) / wide(before)).toBeCloseTo(1.1, 6);
    act(() => studio().undo());
    expect(tracks(studio())[0]).toEqual(before);
  });
});

describe('3D text and 3D shapes in an interactive film', () => {
  const interactive: Production = {
    ...example,
    manifest: { ...example.manifest, filmKind: 'interactive' },
  };

  it('puts a ball in the scene, on the ground and chosen, in a film that opens again', async () => {
    const { studio, onAnnounce } = await stage(interactive);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '3D shapes' }));
    await user.click(screen.getByRole('button', { name: 'Add a ball to the scene' }));
    const ball = setupOf(studio()).objects.at(-1)!;
    expect(ball).toMatchObject({
      id: 'ball',
      class: 'Prop',
      model: { standIn: 'Ball', shape: 'ball', size: { x: 1, y: 1, z: 1 } },
    });
    expect(ball.transform.position.y).toBe(0.5);
    expect(studio().undoLabel).toBe('Add ball');
    expect(onAnnounce).toHaveBeenCalledWith('ball is in the scene, in front of the camera.');
    expect(within(list()).getByRole('option', { selected: true }).textContent).toBe('ballBall');
    await user.click(screen.getByRole('button', { name: 'Add a ball to the scene' }));
    expect(setupOf(studio()).objects.at(-1)!.id).toBe('ball2');
    const opened = openProduction(saveProduction(studio().production));
    if (opened.status !== 'ok') throw new Error(opened.message ?? opened.status);
    expect(opened.production.scenes[0]!.setup.objects.at(-1)!.model).toEqual(ball.model);
  });

  it('puts 3D text in the scene with its words, on more than one line', async () => {
    const { studio, onAnnounce } = await stage(interactive);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '3D text' }));
    await user.type(
      screen.getByRole('textbox', { name: 'What should it say?' }),
      'Find{Enter}the key',
    );
    await user.click(screen.getByRole('button', { name: 'Add 3D text to the scene' }));
    expect(setupOf(studio()).objects.at(-1)).toMatchObject({
      id: 'text',
      class: 'Text',
      text: 'Find\nthe key',
      // Lines of 0.3 metres, and letters 8% as thick as they're tall.
      model: { standIn: '3D text', shape: 'text', size: { y: 0.3, z: 0.01875 } },
    });
    expect(onAnnounce).toHaveBeenCalledWith(
      'text is in the scene, in front of the camera. It says: Find\nthe key',
    );
    expect(openProduction(saveProduction(studio().production)).status).toBe('ok');
  });

  it('goes to 3D shapes from a search for one', async () => {
    await stage(interactive);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Props' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search Backstage' }), 'cone');
    await user.click(await screen.findByRole('button', { name: 'Go to 3D shapes' }));
    expect(screen.getByRole('button', { name: 'Add a cone to the scene' })).toBeTruthy();
  });
});
