import { basisFor } from '@storystage/check';
import {
  browserHost,
  FileError,
  type FilePicker,
  type HostInterface,
  type Progress,
} from '@storystage/host';
import {
  SOUND_MIX_DEFAULT,
  addObject,
  exampleProduction,
  withFilmKind,
  withPicture,
  withSceneMusic,
  withSound,
  type Production,
  type ProductionFiles,
} from '@storystage/production';
import type { ImportWorker } from '@storystage/backstage-import/worker-client';
import type {
  EncoderBackend,
  FilmExport,
  FilmVoices,
  Frame,
  FramePart,
  VoicedLine,
} from '@storystage/export';
import { nodeId, type Expression, type Statement } from '@storystage/ast';
import {
  inMemoryPorts,
  serve,
  type FromRuntime,
  type Port,
  type Timers,
  type ToRuntime,
} from '@storystage/runtime';
import type { Stage } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import { filmPlaces } from '@storystage/progress';
import {
  IDENTITY,
  STARTING_SIZE,
  STORY_LIBRARY,
  micros,
  objectId,
  type BackstageId,
} from '@storystage/story-api';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_LENGTHS, lengthsOf, withLength } from '../lengths/sceneLengths.ts';
import { FilmPictures } from '../picture/filmPictures.ts';
import { LosingStage } from '../stage/losing-stage.ts';
import type { StageMaker } from '../stage/makeStage.ts';
import { ScreeningPlayer, type ExportJob } from '@storystage/screening';
import { useModelSource } from '../stage/useModelSource.ts';
import { useStudio } from '../studio.ts';
import { FakeAudioContext } from '@storystage/sound/fake-audio';
import { StudioSoundOut } from '../sound/rehearseSounds.ts';
import { exportSlot } from './exportSlot.ts';
import { writingFilm } from './testing.ts';
import { ScreeningTab, type ScreeningTabProps } from './ScreeningTab.tsx';
import { placeKeeper, type PlaceKeeper } from './useSavedPlace.ts';

/** No shipped Backstage folder and no class: stand-ins only, as in a test. */
const host: HostInterface = {
  ...browserHost,
  backstageFolder: '',
  classes: {
    ...browserHost.classes,
    backstage: () => {
      throw new Error('No class open.');
    },
  },
};

const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };

/** An encoder that keeps nothing, and a compositor with one frame-sized buffer. */
const FAKE_ENCODING = {
  backend: {
    canEncodeVideo: async () => true,
    canEncodeAudio: async () => true,
    open: async () => ({
      addFrame: async () => undefined,
      addAudio: async () => undefined,
      finish: async () => new ArrayBuffer(8),
      cancel: async () => undefined,
    }),
  } satisfies EncoderBackend,
  compositor: (size: { width: number; height: number }) => {
    const frame: Frame = {
      kind: 'rgba',
      width: size.width,
      height: size.height,
      data: new Uint8ClampedArray(size.width * size.height * 4),
    };
    return { frame: () => frame };
  },
};

/** An import worker that answers a film check with `result`. */
const checkingWorker = (result: unknown) => (): ImportWorker => {
  let answer: ((event: { data: unknown }) => void) | null = null;
  return {
    postMessage: () => queueMicrotask(() => answer?.({ data: { type: 'filmChecked', result } })),
    addEventListener: (type: string, listener: (event: { data: unknown }) => void) => {
      if (type === 'message') answer = listener;
    },
    terminate: () => undefined,
  } as ImportWorker;
};

const STILL_BUTTON = 'Show this frame’s still';

/** The example film, with a speak line at the end of its first scene. */
function withSpeakLine(): Production {
  const p = exampleProduction();
  const [type1, ...types] = p.program.types;
  const [method, ...methods] = type1!.methods;
  const speak: Statement = {
    id: nodeId('speaktbb'),
    kind: 'call',
    target: {
      id: nodeId('speaktbr'),
      kind: 'fieldRef',
      target: { id: nodeId('speaktbs'), kind: 'this' },
      field: nodeId('scene1p'),
    },
    callee: { kind: 'story', name: 'speakLine' },
    args: { text: { id: nodeId('speaktbx'), kind: 'text', value: 'Wait for me!' } },
    details: {},
  };
  return {
    ...p,
    program: {
      ...p.program,
      types: [
        { ...type1!, methods: [{ ...method!, body: [...method!.body, speak] }, ...methods] },
        ...types,
      ],
    },
  };
}

function harness(
  over: {
    stage?: StageMaker;
    production?: Production;
    files?: ProductionFiles;
    importWorker?: () => ImportWorker;
    saveFilm?: (film: FilmExport) => Promise<void>;
    /** The host asks where a film goes first, and writes it there as it's made (11.11). */
    startFilm?: FilePicker['startFilm'];
    voices?: FilmVoices;
    saveNow?: () => Promise<boolean>;
    /** The bytes of the pictures on the film's billboards. */
    pictures?: FilmPictures;
    sounds?: ScreeningTabProps['sounds'];
    soundOut?: StudioSoundOut;
    decodeSound?: ScreeningTabProps['decodeSound'];
    exportOptions?: ScreeningTabProps['exportOptions'];
    canMake4K?: ScreeningTabProps['canMake4K'];
    savedPlace?: PlaceKeeper;
    /** The shipped Backstage's sound shelf. */
    shelf?: ScreeningTabProps['models']['shelf'];
    /** Told as an export lets go of the film's files. */
    onRelease?: () => void;
    /** Whether the tab starts open; the App is there either way. */
    shown?: boolean;
  } = {},
) {
  const made: { hidden: boolean; stage: FakeStage }[] = [];
  let started = 0;
  let ended = 0;
  const makeStage: StageMaker =
    over.stage ??
    (async (_canvas, { hidden }) => {
      const stage = new FakeStage();
      made.push({ hidden, stage });
      return stage as Stage;
    });
  const startWorker = () => {
    started++;
    const { main, worker } = inMemoryPorts();
    const timers: Timers = { now: () => 0, every: () => () => undefined };
    serve(worker, STORY_LIBRARY, timers);
    const port: Port<ToRuntime, FromRuntime> = main;
    return { port, terminate: () => ended++ };
  };
  const onPlaceChange = vi.fn<ScreeningTabProps['onPlaceChange']>();
  const onPlayed = vi.fn<NonNullable<ScreeningTabProps['onPlayed']>>();
  const onOpenProductionStage = vi.fn<ScreeningTabProps['onOpenProductionStage']>();
  const slot = exportSlot<ExportJob>();
  const tabHost: HostInterface = over.startFilm
    ? { ...host, picker: { ...host.picker, saveFilm: undefined, startFilm: over.startFilm } }
    : host;
  let latest: ReturnType<typeof useStudio> | null = null;
  /** What the App holds for the tab: the studio, the one model source and the export slot. */
  function Tab({ active = true, shown = true }: { active?: boolean; shown?: boolean }) {
    const studio = useStudio(over.production ?? exampleProduction());
    latest = studio;
    // As the App does: it shows the export's progress wherever the learner is.
    useSyncExternalStore(
      (listener) => slot.subscribe(listener),
      () => slot.get()?.state ?? null,
    );
    const opened = useModelSource(host, studio.production, over.files ?? NO_FILES, {
      ...(over.importWorker ? { startWorker: over.importWorker } : {}),
      ...(over.pictures ? { pictures: over.pictures } : {}),
    });
    const hold = () => {
      const held = opened.hold();
      return { ...held, release: () => (over.onRelease?.(), held.release()) };
    };
    const models = { ...opened, hold, ...(over.shelf ? { shelf: over.shelf } : {}) };
    if (!shown) return null;
    return (
      <ScreeningTab
        studio={studio}
        host={tabHost}
        active={active}
        onPlaceChange={onPlaceChange}
        onPlayed={onPlayed}
        onOpenProductionStage={onOpenProductionStage}
        models={models}
        exports={slot}
        makeStage={makeStage}
        startWorker={startWorker}
        {...(over.saveFilm ? { saveFilm: over.saveFilm } : {})}
        {...(over.voices ? { voices: over.voices } : {})}
        {...(over.saveNow ? { saveNow: over.saveNow } : {})}
        {...(over.sounds ? { sounds: over.sounds } : {})}
        {...(over.soundOut ? { soundOut: over.soundOut } : {})}
        {...(over.canMake4K ? { canMake4K: over.canMake4K } : {})}
        {...(over.savedPlace ? { savedPlace: over.savedPlace } : {})}
        {...(over.decodeSound ? { decodeSound: over.decodeSound } : {})}
        exportOptions={over.exportOptions ?? FAKE_ENCODING}
      />
    );
  }
  const view = render(<Tab shown={over.shown ?? true} />);
  return {
    view,
    slot,
    /** The studio as the tab last saw it. */
    studio: () => latest!,
    /** Shows or hides the tab, as Learn or Settings opening over it does. */
    setActive: (active: boolean) => view.rerender(<Tab active={active} />),
    /** Leaves the tab for another, or comes back: the tab unmounts, the App doesn't. */
    setShown: (shown: boolean) => view.rerender(<Tab shown={shown} />),
    made,
    workers: () => ({ started, ended }),
    onPlaceChange,
    onPlayed,
    onOpenProductionStage,
  };
}

/** An encoder that writes its file, as the real one does, and stops if it can't. */
const WRITING = {
  ...FAKE_ENCODING,
  backend: {
    ...FAKE_ENCODING.backend,
    open: async ({ write }: Parameters<EncoderBackend['open']>[0]) => ({
      addFrame: async () => undefined,
      addAudio: async () => undefined,
      finish: async () => {
        await write?.(0, new Uint8Array(8));
        return new ArrayBuffer(0);
      },
      cancel: async () => undefined,
    }),
  } satisfies EncoderBackend,
};

describe('ScreeningTab', () => {
  it('keeps its export in the App’s slot after rendering, not while it renders (S5)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      // The App is there first, watching the slot; then the learner opens the tab.
      const { slot, setShown } = harness({ shown: false });
      setShown(true);
      expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
      expect(slot.get()).not.toBeNull();
      const said = errors.mock.calls.map((c) => c.map(String).join(' '));
      expect(said.filter((s) => s.includes('Cannot update a component'))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it('says it is getting the film ready, then shows the rough cut', async () => {
    harness();
    const said = screen.getAllByRole('status').map((s) => s.textContent);
    expect(said.filter((s) => s !== '')).toEqual(['Getting the film ready…']);
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Where the film is' })).toBeTruthy();
    expect(screen.getAllByText('1. Ice shelf, morning').length).toBeGreaterThan(0);
  });

  it('keeps a saved place as it was when the stage fails as the film carries on (S1)', async () => {
    const user = userEvent.setup();
    const production = withFilmKind(exampleProduction(), 'interactive');
    const place = (await filmPlaces(production)).place(production.scenes[1]!.id, {})!;
    const saveProgress = vi.fn(() => Promise.resolve(true));
    const clearProgress = vi.fn(() => Promise.resolve());
    const savedPlace = placeKeeper(
      { progress: () => Promise.resolve(place), saveProgress, clearProgress },
      () => 'film',
      { keptIn: 'browser', off: null, keepFilm: null },
    );
    const { made } = harness({ production, savedPlace });
    await user.click(await screen.findByRole('button', { name: 'Play' }));
    await screen.findByRole('group', { name: /^Somebody has played this/ });
    const { stage } = made.find((m) => !m.hidden)!;
    vi.stubGlobal('reportError', vi.fn());
    const broken = vi.spyOn(stage, 'load').mockRejectedValue(new TypeError('no'));
    try {
      await user.click(screen.getByRole('button', { name: 'Carry on' }));
      expect(await screen.findByText(/went wrong inside StoryStage/)).toBeTruthy();
    } finally {
      broken.mockRestore();
      vi.unstubAllGlobals();
    }
    // Play tries that place again, with no question in between.
    await user.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    expect(screen.queryByText(/went wrong inside StoryStage/)).toBeNull();
    expect(saveProgress).not.toHaveBeenCalled();
    expect(clearProgress).not.toHaveBeenCalled();
  });

  it('makes its own shown stage, and a hidden one only to measure, which it lets go', async () => {
    const { made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    const shown = made.filter((m) => !m.hidden);
    const hidden = made.filter((m) => m.hidden);
    expect(shown).toHaveLength(1);
    expect(hidden.length).toBeGreaterThan(0);
    for (const h of hidden) expect(h.stage.calls.some((c) => c.method === 'dispose')).toBe(true);
    expect(shown[0]!.stage.calls.some((c) => c.method === 'dispose')).toBe(false);
  });

  it('tells the App how long each scene is, from measuring the film (10.11)', async () => {
    const { onPlayed, studio } = harness();
    await screen.findByRole('button', { name: 'Play' });
    const played = onPlayed.mock.calls.map(([p]) => p);
    expect(played.map((p) => p.scene.scene)).toEqual(['s1', 's2', 's3']);
    for (const p of played) {
      expect(p.scene.own).toBeGreaterThan(0);
      expect(p.film.program).toBe(studio().production.program);
      expect(p.blocks.some((b) => b.scene === p.scene.scene)).toBe(true);
    }
  });

  it('gives none for scenes that are only storyboarded, each time the tab opens (S1)', async () => {
    const p = exampleProduction();
    const types = p.program.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => ({ ...m, body: [] })),
      listeners: [],
    }));
    const { onPlayed, studio } = harness({
      production: { ...p, program: { ...p.program, types } },
    });
    await screen.findByRole('button', { name: 'Play' });
    expect(onPlayed).toHaveBeenCalledTimes(3);
    const lengths = onPlayed.mock.calls.reduce((all, [s]) => withLength(all, s), NO_LENGTHS);
    for (const { scene } of p.manifest.runningOrder) {
      const { planned, now } = lengthsOf(lengths, studio().production, scene);
      expect(planned).toBeGreaterThan(0);
      expect(now).toBeNull();
    }
  });

  it('doesn’t from a film that stopped with an error: a scene may only seem to end there', async () => {
    const p = exampleProduction();
    const [first, ...rest] = p.program.types;
    const [method, ...others] = first!.methods;
    // Goes to a scene that isn't in the film.
    const nowhere: Statement = {
      id: nodeId('gonowhere'),
      kind: 'call',
      target: { id: nodeId('gonothis'), kind: 'this' },
      callee: { kind: 'story', name: 'goToScene' },
      args: { scene: { id: nodeId('gonotext'), kind: 'text', value: 's99' } },
      details: {},
    };
    const broken = { ...method!, body: [...method!.body, nowhere] };
    const { onPlayed } = harness({
      production: {
        ...p,
        program: { ...p.program, types: [{ ...first!, methods: [broken, ...others] }, ...rest] },
      },
    });
    await screen.findByRole('button', { name: 'Play' });
    expect(onPlayed).not.toHaveBeenCalled();
  });

  it('plays the film on the shown stage', async () => {
    const { made } = harness();
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeTruthy();
    const shown = made.find((m) => !m.hidden)!.stage;
    await waitFor(() => expect(shown.calls.some((c) => c.method === 'load')).toBe(true));
  });

  it('asks the viewer under the picture, inside the player, and goes on when answered (spec 22 7)', async () => {
    const base = withFilmKind(exampleProduction(), 'interactive');
    const [first, ...types] = base.program.types;
    const [method, ...methods] = first!.methods;
    const speak = withSpeakLine().program.types[0]!.methods[0]!.body.at(-1)!;
    if (speak.kind !== 'call') throw new Error('not a call');
    const ask = {
      ...speak,
      callee: { kind: 'story' as const, name: 'say' },
      args: {
        text: {
          id: nodeId('askingq'),
          kind: 'functionCall' as const,
          target: { id: nodeId('askingr'), kind: 'this' as const },
          callee: { kind: 'story' as const, name: 'getStringFromUser' },
          args: {
            message: { id: nodeId('askingm'), kind: 'text' as const, value: 'Who goes there?' },
          },
          details: {},
        },
      },
    };
    const program = {
      ...base.program,
      types: [{ ...first!, methods: [{ ...method!, body: [ask] }, ...methods] }, ...types],
    };
    harness({ production: { ...base, program } });
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    const box = await screen.findByRole('group', { name: 'Question' }, { timeout: 5_000 });
    expect(within(box).getByText('Who goes there?')).toBeTruthy();
    // In the player, so it's there in full screen, and not over the picture.
    expect(box.closest('.sr-player')).not.toBeNull();
    expect(box.closest('.sr-picture')).toBeNull();
    await userEvent.type(within(box).getByRole('textbox'), 'Only me{Enter}');
    expect(screen.queryByRole('group', { name: 'Question' })).toBeNull();
    expect(await screen.findByText(/Only me/, { selector: '.sr-caption' })).toBeTruthy();
  });

  it('tells the App the place it is at', async () => {
    const { onPlaceChange } = harness();
    await screen.findByRole('button', { name: 'Play' });
    expect(onPlaceChange).toHaveBeenCalledWith({ scene: 's1', frame: 'f1' });
  });

  it('lets every stage and worker go when the learner leaves the tab', async () => {
    const { view, made, workers } = harness();
    await screen.findByRole('button', { name: 'Play' });
    view.unmount();
    for (const m of made) expect(m.stage.calls.some((c) => c.method === 'dispose')).toBe(true);
    expect(workers().ended).toBe(workers().started);
  });

  it('says nothing of a still that fails because the tab closed or the film changed (S6)', async () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failed = 'Something went wrong getting the film ready.';
    try {
      for (const then of ['leave', 'edit', 'stay'] as const) {
        told.mockClear();
        /** Fails each still being taken, as the graphics card does once the player has gone. */
        const fail: ((e: Error) => void)[] = [];
        const stage: StageMaker = async (_canvas, { hidden }) => {
          const fake = new FakeStage();
          if (!hidden)
            fake.picture = () =>
              new Promise((_, reject) => {
                fail.push(reject);
              });
          return fake as Stage;
        };
        const { view, studio, setShown } = harness({
          stage,
          production: withFilmKind(exampleProduction(), 'interactive'),
        });
        await userEvent.click(
          await screen.findByRole('button', { name: STILL_BUTTON }, { timeout: 10_000 }),
        );
        await waitFor(() => expect(fail).toHaveLength(1), { timeout: 10_000 });
        if (then === 'leave') setShown(false);
        if (then === 'edit') {
          const p = studio().production;
          act(() => studio().commit('Edit', { ...p, scenes: p.scenes.map((s) => ({ ...s })) }));
        }
        await act(async () => {
          fail[0]!(new RangeError('Invalid typed array length: 2359296'));
          await new Promise((r) => setTimeout(r, 0));
        });
        const still = told.mock.calls.filter((c) =>
          String(c[0]).includes('could not draw a still'),
        );
        expect(still.length, then).toBe(then === 'stay' ? 1 : 0);
        expect(screen.queryAllByText(failed, { exact: false }).length > 0, then).toBe(
          then === 'stay',
        );
        view.unmount();
      }
    } finally {
      told.mockRestore();
    }
  });

  it('pauses and stops drawing while Learn or Settings is over it, and draws again after', async () => {
    const drawing: string[] = [];
    const { setActive } = harness({
      stage: async () =>
        Object.assign(new FakeStage(), {
          startLive: () => drawing.push('start'),
          stopLive: () => drawing.push('stop'),
        }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    setActive(false);
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
    expect(drawing.at(-1)).toBe('stop');
    setActive(true);
    expect(drawing.at(-1)).toBe('start');
  });

  it("names a film's packed models that didn't pass the check, which show as outlines", async () => {
    const p = exampleProduction();
    const gran = {
      folder: 'gran',
      item: { displayName: 'Gran' },
    } as unknown as Production['manifest']['models'][number];
    harness({
      production: { ...p, manifest: { ...p.manifest, models: [gran] } },
      importWorker: checkingWorker({
        checked: [],
        refused: [{ folder: 'gran', name: 'Gran', reason: 'Its model is missing from the film.' }],
      }),
    });
    expect(await screen.findByText('Gran: Its model is missing from the film.')).toBeTruthy();
    expect(screen.getByText('Some models this film carries show as outlines here:')).toBeTruthy();
  });

  it('exports the film from its dialog, on a hidden stage it lets go, and saves it', async () => {
    const saved: FilmExport[] = [];
    const { made, studio } = harness({ saveFilm: async (film) => void saved.push(film) });
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    expect(dialog).toBeTruthy();
    // Opening it checks the film first, on a hidden stage of its own.
    await waitFor(
      () => expect(studio().production.frames.every((f) => f.check !== undefined)).toBe(true),
      { timeout: 10_000 },
    );
    const before = made.length;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
    expect(
      await screen.findByText(
        'The Lost Penguin is saved, with its captions beside it.',
        {},
        { timeout: 10_000 },
      ),
    ).toBeTruthy();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.vtt).toContain('PIP: Oh no, the ice is moving!');
    const forExport = made.slice(before).filter((m) => m.hidden);
    expect(forExport).toHaveLength(1);
    expect(forExport[0]!.stage.calls.some((c) => c.method === 'dispose')).toBe(true);
  }, 20_000);

  describe('where a film is written as it’s made (11.11)', () => {
    const openDialog = async () => {
      await screen.findByRole('button', { name: 'Play' });
      await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
      return screen.findByRole('dialog', { name: 'Export film' });
    };
    const press = (dialog: HTMLElement, name = 'Export film') =>
      userEvent.click(within(dialog).getByRole('button', { name }));
    const slow = { timeout: 10_000 };

    it('asks for the place first, writes the film there, and says the name it was given', async () => {
      const { writer, pieces, captions, done } = writingFilm('The Lost Penguin (2)');
      const startFilm = vi.fn(async () => writer);
      harness({ startFilm, exportOptions: WRITING });
      const dialog = await openDialog();
      expect(
        within(dialog).getByText(/^When you press Export film, the browser asks where/),
      ).toBeTruthy();
      expect(startFilm).not.toHaveBeenCalled();
      await press(dialog);
      expect(startFilm).toHaveBeenCalledExactlyOnceWith('The Lost Penguin');
      await screen.findByText(
        'The Lost Penguin (2) is saved, with its captions beside it.',
        {},
        slow,
      );
      expect(pieces).toHaveLength(1);
      expect(captions.map((f) => f.file)).toEqual(['The Lost Penguin.vtt', 'The Lost Penguin.srt']);
      expect(done).toEqual(['finish']);
    }, 20_000);

    it('leaves the dialog as it was when the learner backs out of choosing', async () => {
      const startFilm = vi.fn(() => Promise.reject(new FileError('cancelled')));
      const { slot } = harness({ startFilm, exportOptions: WRITING });
      const dialog = await openDialog();
      await press(dialog);
      await waitFor(() => expect(startFilm).toHaveBeenCalledOnce());
      expect(slot.get()?.state).toEqual({ kind: 'idle' });
      expect(within(dialog).queryByRole('alert')).toBeNull();
      await press(dialog);
      expect(startFilm).toHaveBeenCalledTimes(2);
    });

    it('lets the film’s files go when the studio closes before a place is chosen (S2)', async () => {
      const { writer, done } = writingFilm('Ours');
      let choose = () => {};
      const chosen = new Promise<typeof writer>((resolve) => (choose = () => resolve(writer)));
      const startFilm = vi.fn(() => chosen);
      const onRelease = vi.fn();
      const { slot } = harness({ startFilm, onRelease, exportOptions: WRITING });
      await press(await openDialog());
      expect(startFilm).toHaveBeenCalledOnce();
      slot.get()!.stop();
      expect(onRelease).not.toHaveBeenCalled();
      choose();
      await waitFor(() => expect(done).toEqual(['discard']));
      expect(onRelease).toHaveBeenCalled();
    });

    it('says when the disk filled up, takes the part-film away, and can start again', async () => {
      const { writer, done } = writingFilm('The Lost Penguin', { write: 'full' });
      harness({ startFilm: async () => writer, exportOptions: WRITING });
      const dialog = await openDialog();
      await press(dialog);
      const said = await within(dialog).findByRole('alert', {}, slow);
      expect(said.textContent).toMatch(
        /^There’s no room left there, so the export stopped and the film wasn’t saved\./,
      );
      expect(done).toContain('discard');
      expect(done).not.toContain('finish');
      expect(within(dialog).getByRole('button', { name: 'Try again' })).toBeTruthy();
    }, 20_000);

    it('says when the place can’t be written to any more', async () => {
      const { writer, done } = writingFilm('The Lost Penguin', { write: 'unreadable' });
      harness({ startFilm: async () => writer, exportOptions: WRITING });
      const dialog = await openDialog();
      await press(dialog);
      const said = await within(dialog).findByRole('alert', {}, slow);
      expect(said.textContent).toMatch(
        /^The film couldn’t be saved there, so the export stopped\./,
      );
      expect(done).toContain('discard');
    }, 20_000);

    it('takes the file away when the film never begins', async () => {
      const { writer, done } = writingFilm('The Lost Penguin');
      let hiddenStages = 0;
      harness({
        startFilm: async () => writer,
        exportOptions: WRITING,
        stage: async (_canvas, { hidden }) => {
          // The dialog's check has the first of them.
          if (hidden && done.length === 0 && ++hiddenStages > 1) throw new Error('No WebGL');
          return new FakeStage() as Stage;
        },
      });
      const dialog = await openDialog();
      await waitFor(
        () =>
          expect(
            within(dialog).queryByText('Checking the film against its storyboard…'),
          ).toBeNull(),
        slow,
      );
      hiddenStages = 1;
      await press(dialog);
      await within(dialog).findByRole('alert', {}, slow);
      expect(done).toEqual(['discard']);
    }, 20_000);

    it('saves the captions by themselves when only they were lost', async () => {
      const { writer, captions, done } = writingFilm('The Lost Penguin', {
        finish: ['noCaptions'],
      });
      harness({ startFilm: async () => writer, exportOptions: WRITING });
      const dialog = await openDialog();
      await press(dialog);
      await within(dialog).findByText(
        'The Lost Penguin is saved, but its caption files aren’t.',
        {},
        slow,
      );
      await press(dialog, 'Save the captions');
      await within(dialog).findByText(
        'The Lost Penguin is saved, with its captions beside it.',
        {},
        slow,
      );
      expect(captions).toHaveLength(2);
      expect(done).toEqual(['finish', 'finish']);
    }, 20_000);
  });

  it('says nothing of 4K outside the Windows app (0103)', async () => {
    harness();
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await within(dialog).findByText(/^The file will be about/);
    expect(within(dialog).queryByText(/4K/)).toBeNull();
  });

  it('offers 4K where the computer can make it, asked once, and exports the film at that size', async () => {
    const sizes: string[] = [];
    const canMake4K = vi.fn(async () => true);
    const { made } = harness({
      canMake4K,
      saveFilm: async () => undefined,
      stage: async (canvas, { hidden }) => {
        const { width, height } = canvas;
        if (hidden) sizes.push(`${width}x${height}`);
        // Each frame says it's as big as was asked, as the export checks in 4K.
        return Object.assign(new FakeStage(), {
          renderFrame: async () => ({ width, height, data: new Uint8ClampedArray(4) }),
        }) as Stage;
      },
      exportOptions: {
        ...FAKE_ENCODING,
        compositor: () => ({ frame: () => ({ kind: 'canvas', canvas: {} as OffscreenCanvas }) }),
      },
    });
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    // Finding out takes the graphics card, so it waits for the dialog.
    expect(canMake4K).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await userEvent.click(await within(dialog).findByRole('radio', { name: '4K' }));
    await waitFor(
      () =>
        expect(within(dialog).queryByText('Checking the film against its storyboard…')).toBeNull(),
      { timeout: 10_000 },
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
    await screen.findByText(/is saved, with its captions/, {}, { timeout: 10_000 });
    expect(sizes.at(-1)).toBe('3840x2160');
    expect(canMake4K).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(0);
  }, 20_000);

  it('goes on exporting when the learner changes tab (Keep working), and shows it on coming back', async () => {
    let release = () => {};
    const saving = new Promise<void>((ok) => (release = ok));
    const saved: FilmExport[] = [];
    const { slot, setShown } = harness({
      saveFilm: async (film) => {
        await saving;
        saved.push(film);
      },
    });
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
    setShown(false);
    expect(slot.get()?.state.kind).toBe('running');
    release();
    await waitFor(() => expect(slot.get()?.state.kind).toBe('done'), { timeout: 10_000 });
    expect(saved).toHaveLength(1);
    setShown(true);
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    expect(
      await screen.findByText('The Lost Penguin is saved, with its captions beside it.'),
    ).toBeTruthy();
  }, 20_000);

  it('writes retake notes to the scene’s card as one undo step, without measuring the film again', async () => {
    const { studio, made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    const measured = made.filter((m) => m.hidden).length;
    const box = screen.getByRole('textbox', { name: 'Notes for scene 1' });
    await userEvent.type(box, 'Pip slower');
    await userEvent.tab();
    const card = studio().production.storyboard.cards.find((c) => c.id === 's1');
    expect(card?.retakeNotes).toBe('Pip slower');
    expect(studio().undoLabel).toBe('Retake notes for scene 1');
    expect(made.filter((m) => m.hidden).length).toBe(measured);
  });

  it('measures the film again when a switch changes what plays (S2, 10.12)', async () => {
    const base = withFilmKind(exampleProduction(), 'interactive');
    const [first, ...types] = base.program.types;
    const click = {
      id: nodeId('kindswitch'),
      kind: 'listener' as const,
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    const production = {
      ...base,
      program: { ...base.program, types: [{ ...first!, listeners: [click] }, ...types] },
    };
    const { studio, made } = harness({ production });
    await screen.findByRole('button', { name: 'Play' }, { timeout: 10_000 });
    const measured = made.filter((m) => m.hidden).length;
    act(() => studio().commit('Switch', withFilmKind(studio().production, 'linear')));
    await waitFor(() => expect(made.filter((m) => m.hidden).length).toBeGreaterThan(measured), {
      timeout: 10_000,
    });
  });

  it("compares a frame's sketch with a still drawn on the shown stage", async () => {
    const { made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    expect(screen.getByRole('heading', { name: 'Compare with storyboard' })).toBeTruthy();
    expect(screen.getByText('Frame 1.1')).toBeTruthy();
    const shown = made.find((m) => !m.hidden)!.stage;
    await userEvent.click(screen.getByRole('button', { name: 'Next frame' }));
    expect(await screen.findByText('Frame 2.1')).toBeTruthy();
    await waitFor(() => expect(shown.calls.some((c) => c.method === 'picture')).toBe(true));
    expect(screen.getByRole('textbox', { name: 'Notes for scene 2' })).toBeTruthy();
  });

  it('keeps the still with the sketch beside it when the arrows are pressed quickly', async () => {
    harness();
    await screen.findByRole('button', { name: 'Play' });
    const next = screen.getByRole('button', { name: 'Next frame' });
    await userEvent.click(next);
    await userEvent.click(next);
    expect(await screen.findByText('Frame 3.1')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('img', { name: /for frame 3.1$/ })).toBeTruthy());
    expect(screen.queryByRole('img', { name: /for frame 2.1$/ })).toBeNull();
  });

  it('offers the frame’s still while the film plays, never an earlier frame’s (D, S1)', async () => {
    const { made } = harness();
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    await screen.findByText('Frame 2.1', {}, { timeout: 10_000 });
    expect(screen.queryByRole('img', { name: /for frame/ })).toBeNull();
    const pictures = () =>
      made.flatMap((m) => m.stage.calls).filter((c) => c.method === 'picture').length;
    // Pausing part-way through the frame: still the button, not a picture of another moment.
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(screen.getByRole('button', { name: STILL_BUTTON })).toBeTruthy();
    expect(pictures()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    // Pressed while the film plays, it stops it.
    await userEvent.click(screen.getByRole('button', { name: STILL_BUTTON }));
    expect(await screen.findByRole('img', { name: /for frame/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  }, 20_000);

  it('opens with the button and no second stage, and a press gives the frame’s end (S1)', async () => {
    const { made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    const button = await screen.findByRole('button', { name: STILL_BUTTON });
    // Longer than the film rests before a still: the film's first picture never takes its place.
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    const pictures = () => made.flatMap((m) => m.stage.calls.filter((c) => c.method === 'picture'));
    expect(pictures()).toHaveLength(0);
    const stages = made.length;
    await userEvent.click(button);
    await screen.findByRole('img', { name: /for frame 1.1$/ });
    expect(pictures()).toHaveLength(1);
    expect(pictures()[0]!.args[0]).toBeGreaterThan(500_000);
    // On the stage shown: no other was made for it, before the press or after.
    expect(made.length).toBe(stages);
    const end = Number(bar.getAttribute('aria-valuenow'));
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeLessThan(end - 200);
  });

  it('shows the still with no press where the film has stopped past the frame’s end', async () => {
    const { made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    const loads = () =>
      made.find((m) => !m.hidden)!.stage.calls.filter((c) => c.method === 'load').length;
    fireEvent.keyDown(bar, { key: 'End' });
    await waitFor(() => expect(bar.getAttribute('aria-valuenow')).not.toBe('0'));
    const before = loads();
    expect(await screen.findByRole('img', { name: /for frame 3.1$/ })).toBeTruthy();
    // Taking it left the film where it was.
    expect(loads()).toBe(before);
  });

  it('follows the film again once the learner moves along it after pressing the button', async () => {
    harness();
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(await screen.findByRole('button', { name: STILL_BUTTON }));
    await screen.findByRole('img', { name: /for frame 1.1$/ });
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    fireEvent.keyDown(bar, { key: 'End' });
    expect(await screen.findByRole('img', { name: /for frame 3.1$/ })).toBeTruthy();
    // A frame chosen with the arrows stays, wherever the film goes.
    await userEvent.click(screen.getByRole('button', { name: 'Previous frame' }));
    await screen.findByRole('img', { name: /for frame 2.1$/ });
    const was = bar.getAttribute('aria-valuenow');
    fireEvent.keyDown(bar, { key: 'End' });
    await waitFor(() => expect(bar.getAttribute('aria-valuenow')).not.toBe(was));
    expect(screen.getByRole('img', { name: /for frame 2.1$/ })).toBeTruthy();
  });

  it('shows a scene the viewer’s click has changed as it is now, with its time in plain sight (S1)', async () => {
    const base = withFilmKind(exampleProduction(), 'interactive');
    const [first, ...types] = base.program.types;
    const click = {
      id: nodeId('stillclick'),
      kind: 'listener' as const,
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    const program = { ...base.program, types: [{ ...first!, listeners: [click] }, ...types] };
    const { made } = harness({ production: { ...base, program } });
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    const { stage } = made.find((m) => !m.hidden)!;
    const loads = () => stage.calls.filter((c) => c.method === 'load').length;
    const before = loads();
    act(() => stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: 0 } as never));
    // While it plays, the button: pressing it only stops the film where it is.
    await userEvent.click(await screen.findByRole('button', { name: STILL_BUTTON }));
    expect(await screen.findByText(/^Film still at 0:0\d$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    expect(loads()).toBe(before);
  }, 20_000);

  it('draws a frame’s still though it was chosen before the film was ready, and plays from it (S5)', async () => {
    let measure = () => {};
    const waiting = new Promise<void>((r) => (measure = r));
    harness({
      stage: async (_canvas, { hidden }) => {
        if (hidden) await waiting;
        return new FakeStage() as Stage;
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Next frame' }));
    expect(screen.getByText('Frame 2.1')).toBeTruthy();
    await act(async () => measure());
    expect(await screen.findByRole('img', { name: /for frame 2.1$/ })).toBeTruthy();
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    const end = Number(bar.getAttribute('aria-valuenow'));
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    const from = Number(bar.getAttribute('aria-valuenow'));
    expect(from).toBeGreaterThan(0);
    expect(from).toBeLessThan(end - 200);
  });

  it('draws the chosen frame’s still again when the film changes, never the old film’s (S5)', async () => {
    const { studio } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Next frame' }));
    const old = await screen.findByRole('img', { name: /for frame 2.1$/ });
    const p = studio().production;
    act(() => studio().commit('Edit', { ...p, scenes: p.scenes.map((s) => ({ ...s })) }));
    expect(old.isConnected).toBe(false);
    expect(await screen.findByRole('img', { name: /for frame 2.1$/ })).toBeTruthy();
    expect(screen.getByText('Frame 2.1')).toBeTruthy();
  });

  it('draws again if the film changes part-way through a jump, even if the new one fails (S1)', async () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      let drawing = true;
      let stuck = false;
      let broken = false;
      const { studio } = harness({
        stage: async (_canvas, { hidden }) => {
          if (hidden && broken) throw new Error('No room for another stage');
          const fake = new FakeStage();
          if (hidden) return fake as Stage;
          const load = fake.load.bind(fake);
          fake.load = (...args) => (stuck ? new Promise(() => undefined) : load(...args));
          return Object.assign(fake, {
            startLive: () => (drawing = true),
            stopLive: () => (drawing = false),
          });
        },
      });
      await screen.findByRole('button', { name: 'Play' });
      await screen.findByRole('button', { name: STILL_BUTTON });
      // The jump to the next frame's scene never finishes.
      stuck = true;
      await userEvent.click(screen.getByRole('button', { name: 'Next frame' }));
      await waitFor(() => expect(drawing).toBe(false));
      broken = true;
      const p = studio().production;
      act(() => studio().commit('Edit', { ...p, scenes: p.scenes.map((x) => ({ ...x })) }));
      await screen.findByText('Something went wrong getting the film ready.', { exact: false });
      expect(drawing).toBe(true);
    } finally {
      told.mockRestore();
    }
  });

  it('draws nothing and makes no audio while the film runs ahead, on opening and for an arrow (S1)', async () => {
    let drawing = true;
    let audio = 0;
    /** The film times the stage was sent to while it was drawing: each could be seen. */
    const seen: number[] = [];
    const stage: StageMaker = async (_canvas, { hidden }) => {
      const fake = new FakeStage();
      if (hidden) return fake as Stage;
      const to = fake.seek.bind(fake);
      fake.seek = (t) => {
        if (drawing) seen.push(t);
        to(t);
      };
      return Object.assign(fake, {
        startLive: () => (drawing = true),
        stopLive: () => (drawing = false),
      });
    };
    harness({
      stage,
      soundOut: new StudioSoundOut(SOUND_MIX_DEFAULT, () => {
        audio++;
        throw new Error('No audio before Play');
      }),
    });
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(await screen.findByRole('button', { name: STILL_BUTTON }));
    await screen.findByRole('img', { name: /for frame 1.1$/ });
    expect(seen.filter((t) => t > 0)).toEqual([]);
    expect(drawing).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Next frame' }));
    await screen.findByRole('img', { name: /for frame 2.1$/ });
    expect(seen.filter((t) => t > 0)).toEqual([]);
    expect([drawing, audio]).toEqual([true, 0]);
  });

  it('plays a chosen frame from its start, though its still is of its end', async () => {
    harness();
    await screen.findByRole('button', { name: 'Play' });
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    const next = screen.getByRole('button', { name: 'Next frame' });
    await userEvent.click(next);
    await userEvent.click(next);
    await screen.findByRole('img', { name: /for frame 3.1$/ });
    const end = Number(bar.getAttribute('aria-valuenow'));
    // The film's last frame: from its end there'd be nothing left to play.
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    const from = Number(bar.getAttribute('aria-valuenow'));
    expect(from).toBeGreaterThan(0);
    expect(from).toBeLessThan(end - 200);
  });

  it('draws one still, not one for every step, as the learner moves quickly along the film (S1)', async () => {
    const { made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    const stills = () =>
      made.flatMap((m) => m.stage.calls).filter((c) => c.method === 'picture').length;
    const before = stills();
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    // Each step lands before the next, as with a key held down, so none is skipped as out of date.
    for (let i = 0; i < 10; i++) {
      const was = bar.getAttribute('aria-valuenow');
      fireEvent.keyDown(bar, { key: i % 2 ? 'Home' : 'End' });
      await waitFor(() => expect(bar.getAttribute('aria-valuenow')).not.toBe(was));
    }
    fireEvent.keyDown(bar, { key: 'End' });
    await screen.findByRole('img', { name: /for frame 3.1$/ });
    expect(stills() - before).toBeLessThanOrEqual(2);
  });

  it('pauses the film for an arrow, and follows the film again on Play', async () => {
    harness();
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    await userEvent.click(screen.getByRole('button', { name: 'Next frame' }));
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
    expect(screen.getByText('Frame 2.1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    // Compare follows the film again: the frame playing, not the one chosen.
    await waitFor(() => expect(screen.queryByText('Frame 2.1')).toBeNull(), { timeout: 5_000 });
  });

  it('checks the whole film on a hidden stage it lets go, and saves the results with no undo step', async () => {
    const { studio, made } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    const undo = studio().undoLabel;
    const before = made.length;
    expect(screen.getByText(/frames haven’t been checked/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Check the whole film' }));
    await waitFor(
      () => expect(studio().production.frames.every((f) => f.check !== undefined)).toBe(true),
      { timeout: 10_000 },
    );
    await waitFor(() => expect(screen.queryByText(/haven’t been checked/)).toBeNull());
    expect(studio().undoLabel).toBe(undo);
    const forCheck = made.slice(before).filter((m) => m.hidden);
    expect(forCheck).toHaveLength(1);
    expect(forCheck[0]!.stage.calls.some((c) => c.method === 'dispose')).toBe(true);
  }, 20_000);

  it('gives way to the film while it plays, and finishes once it’s paused (S1, 30 Dec)', async () => {
    // A game, so it plays on until it's paused.
    const film = withFilmKind(exampleProduction(), 'interactive');
    const click = {
      id: nodeId('playson'),
      kind: 'listener' as const,
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    const types = film.program.types.map((t, i) => (i > 0 ? t : { ...t, listeners: [click] }));
    const production = { ...film, program: { ...film.program, types } };
    const { studio } = harness({ production });
    await screen.findByRole('button', { name: STILL_BUTTON });
    const checked = () => studio().production.frames.filter((f) => f.check !== undefined).length;
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    await userEvent.click(screen.getByRole('button', { name: 'Check the whole film' }));
    await screen.findByText(/^Checking frame/);
    // Far longer than this film's check takes by itself.
    const until = Date.now() + 2_500;
    await waitFor(() => expect(Date.now()).toBeGreaterThan(until), { timeout: 5_000 });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(checked()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(checked()).toBe(studio().production.frames.length), {
      timeout: 10_000,
    });
  }, 20_000);

  it('pauses the film as Export film opens, so the check there can finish', async () => {
    const { studio } = harness();
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    await screen.findByRole('button', { name: 'Pause' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    await screen.findByRole('dialog', { name: 'Export film' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Pause', hidden: true })).toBeNull(),
    );
    await waitFor(
      () => expect(studio().production.frames.every((f) => f.check !== undefined)).toBe(true),
      { timeout: 10_000 },
    );
  }, 20_000);

  it('keeps a flag as the learner’s own undo step', async () => {
    const p = exampleProduction();
    const flagged: Production = {
      ...p,
      frames: p.frames.map((f) => ({
        ...f,
        check: {
          basis: basisFor(p, f),
          items:
            f.id === 'f1'
              ? [{ id: 'a', kind: 'onScreen', outcome: 'flag', words: 'Pip isn’t there' }]
              : [],
          kept: [],
        },
      })),
    };
    const { studio } = harness({ production: flagged });
    await screen.findByRole('button', { name: 'Play' });
    expect(screen.getByText('Frame 1.1: Pip isn’t there')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Keep this flag on frame 1.1' }));
    expect(studio().production.frames.find((f) => f.id === 'f1')?.check?.kept).toEqual(['a']);
    expect(studio().undoLabel).toBe('Keep the flag on frame 1.1');
    expect(
      await screen.findByRole('button', { name: 'Kept on frame 1.1. Let it go' }),
    ).toBeTruthy();
  });

  it('checks the film first when Export film opens, and lists what it found', async () => {
    const { studio } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await waitFor(
      () => expect(studio().production.frames.every((f) => f.check !== undefined)).toBe(true),
      { timeout: 10_000 },
    );
    await waitFor(() => expect(within(dialog).queryByText(/storyboard|look at/)).toBeTruthy());
    expect(within(dialog).queryByText('Checking the film against its storyboard…')).toBeNull();
  }, 20_000);

  it('stops a check that is running when the learner leaves the tab', async () => {
    // The check's hidden stage arrives only when let through, so the check is still running.
    let hold = false;
    let letThrough = () => {};
    const held = new Promise<void>((ok) => (letThrough = ok));
    const forCheck: FakeStage[] = [];
    const { setShown, studio } = harness({
      stage: async (_canvas, { hidden }) => {
        const stage = new FakeStage();
        if (hidden && hold) {
          await held;
          forCheck.push(stage);
        }
        return stage as Stage;
      },
    });
    await screen.findByRole('button', { name: 'Play' });
    hold = true;
    await userEvent.click(screen.getByRole('button', { name: 'Check the whole film' }));
    await screen.findByText(/Checking frame/);
    setShown(false);
    letThrough();
    await waitFor(() => expect(forCheck).toHaveLength(1));
    await waitFor(() => expect(forCheck[0]!.calls.some((c) => c.method === 'dispose')).toBe(true));
    expect(studio().production.frames.some((f) => f.check !== undefined)).toBe(false);
  });

  it("says when the check couldn't finish, in the panel and in Export film, and checks again", async () => {
    // Hidden stages fail once the film is measured, so the check can't start; then they work.
    let failing = false;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { studio } = harness({
      stage: async (_canvas, { hidden }) => {
        if (hidden && failing) throw new Error('no stage for the check');
        return new FakeStage() as Stage;
      },
    });
    await screen.findByRole('button', { name: 'Play' });
    failing = true;
    await userEvent.click(screen.getByRole('button', { name: 'Check the whole film' }));
    expect(await screen.findByText('The check couldn’t finish. You can try again.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    expect(
      await within(dialog).findByText(
        'The check couldn’t finish. You can export anyway, or check again.',
      ),
    ).toBeTruthy();
    failing = false;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check again' }));
    await waitFor(
      () => expect(studio().production.frames.every((f) => f.check !== undefined)).toBe(true),
      { timeout: 10_000 },
    );
    expect(screen.queryByText(/couldn’t finish/)).toBeNull();
    quiet.mockRestore();
  }, 20_000);

  it('says before the export that this device can’t put sound into a film, asked once', async () => {
    const canEncodeAudio = vi.fn(async () => false);
    const exportOptions = {
      ...FAKE_ENCODING,
      backend: { ...FAKE_ENCODING.backend, canEncodeAudio },
    };
    harness({ production: withSpeakLine(), exportOptions });
    await screen.findByRole('button', { name: 'Play' });
    expect(canEncodeAudio).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    expect(await within(dialog).findByText(/so this film will be silent/)).toBeTruthy();
    expect(canEncodeAudio).toHaveBeenCalledTimes(1);
  }, 15_000);

  it('doesn’t ask about sound for a film with nothing to hear', async () => {
    const canEncodeAudio = vi.fn(async () => false);
    const exportOptions = {
      ...FAKE_ENCODING,
      backend: { ...FAKE_ENCODING.backend, canEncodeAudio },
    };
    harness({ exportOptions });
    await screen.findByRole('button', { name: 'Play' });
    await screen.findByRole('button', { name: STILL_BUTTON });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    // The film is measured by now, as its size is known.
    expect(await within(dialog).findByText(/The file will be about/)).toBeTruthy();
    expect(canEncodeAudio).not.toHaveBeenCalled();
    expect(within(dialog).queryByText(/will be silent/)).toBeNull();
  }, 15_000);

  it('voices an exported film’s speak lines with the studio’s voices, prepared first', async () => {
    const production = withSpeakLine();
    const prepared: VoicedLine[] = [];
    const voices: FilmVoices = {
      sampleRate: 24_000,
      prepare: async (lines) => void prepared.push(...lines),
      sound: (l) => new Float32Array(Math.round(l.seconds * 24_000)).fill(0.5),
    };
    const saved: FilmExport[] = [];
    harness({ production, voices, saveFilm: async (film) => void saved.push(film) });
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    // The Credits section and the film each ask; the studio's cache makes a line once.
    expect([...new Set(prepared.map((l) => l.text))]).toEqual(['Wait for me!']);
    expect(saved[0]!.sound).toEqual({ voiced: 1, silent: 0, unencoded: false, unplayed: 0 });
  }, 30_000);

  it('plays an exported film’s imported sounds from the film’s files, decoded first', async () => {
    const clip = {
      id: 'sn1',
      file: 'sn1.wav',
      label: 'Knock',
      length: 2,
      bytes: 4,
      trim: { start: 0, end: 1 },
      licence: 'own-work' as const,
      credit: 'A sound, source not checked',
    };
    const p = withSound(exampleProduction(), clip);
    const [type1, ...types] = p.program.types;
    const [method, ...methods] = type1!.methods;
    const play: Statement = {
      id: nodeId('knocktbb'),
      kind: 'call',
      target: { id: nodeId('knocktbs'), kind: 'this' },
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: { id: nodeId('knocktbx'), kind: 'text', value: 'sn1' } },
      details: {},
    };
    const production: Production = {
      ...p,
      program: {
        ...p.program,
        types: [
          { ...type1!, methods: [{ ...method!, body: [play, ...method!.body] }, ...methods] },
          ...types,
        ],
      },
    };
    const file = new Uint8Array([7, 7, 7, 7]);
    const decoded: Uint8Array[] = [];
    const saved: FilmExport[] = [];
    harness({
      production,
      sounds: { bytes: (c) => (c.id === 'sn1' ? file : null) },
      decodeSound: async (bytes) => {
        decoded.push(bytes);
        return { channels: [new Float32Array(48_000).fill(0.5)], sampleRate: 48_000 };
      },
      saveFilm: async (film) => void saved.push(film),
    });
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    expect(decoded).toEqual([file]);
    expect(saved[0]!.sound).toEqual({ voiced: 0, silent: 0, unencoded: false, unplayed: 0 });
  }, 30_000);

  it('plays the film’s music on Play, through the studio’s output, and goes quiet on Pause', async () => {
    const clip = {
      id: 'sn1',
      file: 'sn1.wav',
      label: 'Rain',
      length: 10,
      bytes: 4,
      trim: { start: 2, end: 6 },
      licence: 'not-sure' as const,
      credit: 'A sound, source not checked',
    };
    const p = withSound(exampleProduction(), clip);
    const cue = {
      sound: 'sn1',
      start: 0,
      from: 0,
      to: 4,
      fadeIn: 0,
      fadeOut: 0,
      loop: true,
      volume: 1,
      carriesOn: false,
    };
    const production = withSceneMusic(p, p.manifest.runningOrder[0]!.scene, [cue]);
    const ctx = new FakeAudioContext();
    let made = 0;
    const soundOut = new StudioSoundOut(SOUND_MIX_DEFAULT, () => (made++, ctx));
    harness({
      production,
      sounds: { bytes: (c) => (c.id === 'sn1' ? new Uint8Array(40) : null) },
      soundOut,
    });
    await screen.findByRole('button', { name: 'Play' });
    // No audio before the learner presses Play.
    expect(made).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(ctx.sources).toHaveLength(1));
    const [rain] = ctx.sources;
    // From its trim, as the measured film places it, where the picture is (a moment in).
    expect(rain!.started!.when).toBe(0);
    expect(rain!.started!.offset).toBeCloseTo(2, 1);
    expect(rain!.stopsAt).toBeLessThan(Infinity);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    expect(rain!.stopsAt).toBeCloseTo(0.01, 5);
  });

  it('speaks the rough cut’s lines in the studio’s voices, on Speech, from the first Play', async () => {
    const p = exampleProduction();
    const [type1, ...types] = p.program.types;
    const [method, ...methods] = type1!.methods;
    const speak: Statement = {
      id: nodeId('roughsbb'),
      kind: 'call',
      target: {
        id: nodeId('roughsbr'),
        kind: 'fieldRef',
        target: { id: nodeId('roughsbs'), kind: 'this' },
        field: nodeId('scene1p'),
      },
      callee: { kind: 'story', name: 'speakLine' },
      args: { text: { id: nodeId('roughsbx'), kind: 'text', value: 'Wait for me!' } },
      details: {},
    };
    const production: Production = {
      ...p,
      program: {
        ...p.program,
        types: [
          { ...type1!, methods: [{ ...method!, body: [speak, ...method!.body] }, ...methods] },
          ...types,
        ],
      },
    };
    const prepared: VoicedLine[] = [];
    let ready = () => {};
    const making = new Promise<void>((r) => (ready = r));
    const voices: FilmVoices = {
      sampleRate: 24_000,
      prepare: (lines) => (prepared.push(...lines), making),
      sound: (l) => new Float32Array(Math.round(l.seconds * 24_000)).fill(0.5),
    };
    const ctx = new FakeAudioContext();
    let made = 0;
    const soundOut = new StudioSoundOut(SOUND_MIX_DEFAULT, () => (made++, ctx));
    harness({ production, voices, soundOut });
    await screen.findByRole('button', { name: 'Play' });
    expect(made).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    // While the voices are made it's Pause already, which stops the film from starting.
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(ctx.sources).toHaveLength(0);
    ready();
    await waitFor(() => expect(ctx.sources).toHaveLength(1));
    // The Credits section and the film each ask; the studio's cache makes a line once.
    expect([...new Set(prepared.map((l) => l.text))]).toEqual(['Wait for me!']);
    const [said] = ctx.sources;
    // From the line's start, as the film starts with it.
    expect(said!.started!.offset).toBeCloseTo(0, 1);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    expect(said!.stopsAt).toBeCloseTo(0.01, 5);
  });

  const DOOR = {
    id: 'kenney/Effect/door-creak',
    length: 0.5,
    licence: 'CC0-1.0',
    credit: 'Door creak by Kenney (CC0)',
  } as unknown as ScreeningTabProps['models']['shelf'][number];
  /** A film with everything the credits can hold, whose first scene waits for a click. */
  function everything(): Production {
    const clip = {
      id: 'sn1',
      file: 'sn1.wav',
      label: 'Waves',
      length: 4,
      bytes: 4,
      trim: { start: 0, end: 4 },
      licence: 'CC-BY-4.0' as const,
      credit: 'Waves by Jo Bell (CC BY 4.0)',
    };
    const base = withSound(exampleProduction(), clip);
    // Its music starts after the last block of the scene that waits, so only the export's own
    // measuring run, which goes on up to the scene's length, reaches it.
    const p = withSceneMusic(base, base.scenes[0]!.id, [
      {
        sound: 'sn1',
        start: 0,
        from: 0,
        to: 4,
        fadeIn: 0,
        fadeOut: 0,
        loop: false,
        volume: 1,
        carriesOn: false,
      },
    ]);
    const [type1, ...types] = p.program.types;
    const [method, ...methods] = type1!.methods;
    const speak: Statement = {
      id: nodeId('credsbb'),
      kind: 'call',
      target: {
        id: nodeId('credsbr'),
        kind: 'fieldRef',
        target: { id: nodeId('credsbs'), kind: 'this' },
        field: nodeId('scene1p'),
      },
      callee: { kind: 'story', name: 'speakLine' },
      args: { text: { id: nodeId('credsbx'), kind: 'text', value: 'Wait for me!' } },
      details: { duration: { id: nodeId('credsbd'), kind: 'number', value: 2 } },
    };
    const click = {
      id: nodeId('credsbl'),
      kind: 'listener' as const,
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    // A shelf sound on a timer, first after the last block and before the scene's 8 seconds.
    const creak: Statement = {
      id: nodeId('credscb'),
      kind: 'call',
      target: { id: nodeId('credscs'), kind: 'this' },
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: { id: nodeId('credscx'), kind: 'text', value: DOOR.id } },
      details: {},
    };
    const timer = {
      ...click,
      id: nodeId('credsbt'),
      event: 'timer',
      args: { seconds: { id: nodeId('credsbn'), kind: 'number' as const, value: 6 } },
      body: [creak],
    };
    const gran = {
      id: 'class/Biped/gran',
      class: 'Biped',
      displayName: 'Gran',
      section: 'cast',
      origin: 'imported',
      licence: 'CC-BY-4.0',
      credit: 'Gran by Lee Moss (CC BY 4.0)',
    };
    return {
      ...p,
      frames: p.frames.map((f) => (f.scene === 's1' ? { ...f, lengthSeconds: 8 } : f)),
      scenes: p.scenes.map((s, i) =>
        i > 0
          ? s
          : {
              ...s,
              setup: {
                ...s.setup,
                objects: s.setup.objects.map((o, n) =>
                  n > 0 ? o : { ...o, model: gran.id as typeof o.model },
                ),
              },
            },
      ),
      manifest: {
        ...p.manifest,
        filmKind: 'interactive',
        models: [
          { folder: 'gran', item: gran } as unknown as Production['manifest']['models'][number],
        ],
        audio: [{ file: 'a.webm', scene: null, label: 'Rain on the window' }],
        ownCredits: {
          above: [{ heading: 'Written by', names: ['Ana', 'Sam'] }],
          below: [{ heading: 'Thanks to', names: ['Mr Khan'] }],
        },
      },
      program: {
        ...p.program,
        types: [
          {
            ...type1!,
            listeners: [click, timer],
            methods: [{ ...method!, body: [speak] }, ...methods],
          },
          ...types,
        ],
      },
    };
  }
  const SPOKEN: FilmVoices = {
    sampleRate: 24_000,
    prepare: async () => undefined,
    sound: (l) => new Float32Array(Math.round(l.seconds * 24_000)).fill(0.5),
  };

  it.each([
    ['with voices', SPOKEN, 1],
    ['with the voices not downloaded', { ...SPOKEN, sound: () => undefined }, 1],
    // Music at 3 s, in a scene whose last block ends at 2 s.
    ['with music only the export reaches', SPOKEN, 3],
  ] as const)(
    'lists in Credits exactly what the exported film rolls, %s (WP11.8)',
    async (_name, voices, start) => {
      const film = everything();
      const production: Production = {
        ...film,
        scenes: film.scenes.map((s) =>
          s.music ? { ...s, music: s.music.map((c) => ({ ...c, start })) } : s,
        ),
      };
      const parts: FramePart[] = [];
      const saved: FilmExport[] = [];
      harness({
        production,
        voices,
        shelf: [DOOR],
        importWorker: checkingWorker({ checked: ['gran'], refused: [] }),
        saveFilm: async (f) => void saved.push(f),
        exportOptions: {
          ...FAKE_ENCODING,
          compositor: (size) => {
            const inner = FAKE_ENCODING.compositor(size);
            return {
              frame: (part) => {
                parts.push(part);
                return inner.frame();
              },
            };
          },
        },
      });
      const must = await screen.findByRole('region', { name: 'StoryStage’s credits' });
      await waitFor(() => expect(within(must).queryAllByRole('term').length).toBeGreaterThan(0), {
        timeout: 10_000,
      });
      const listed = [...must.querySelectorAll('dl > div')].map((block) => [
        block.querySelector('dt')!.textContent,
        [...block.querySelectorAll('dd')].map((d) => d.firstChild!.textContent),
      ]);
      await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
      const dialog = await screen.findByRole('dialog', { name: 'Export film' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
      await waitFor(() => expect(saved).toHaveLength(1), { timeout: 20_000 });
      const roll = parts.find((p) => p.kind === 'credits')!;
      const rolled = (roll.kind === 'credits' ? roll.blocks : []).map((b) => [
        b.heading,
        b.lines.map((l) => (l.imported ? `${l.text} · Imported` : l.text)),
      ]);
      expect(rolled[0]).toEqual(['Written by', ['Ana', 'Sam']]);
      expect(rolled.at(-2)).toEqual(['Thanks to', ['Mr Khan']]);
      expect(rolled.at(-1)).toEqual([null, ['Made with StoryStage 2']]);
      expect(listed).toEqual(rolled.slice(1, -2));
      const headings = listed.map(([heading]) => heading);
      expect(headings).toEqual(
        ['Cast', 'Music', 'Sound effects', 'Sound', 'Voices'].filter(
          (h) => h !== 'Voices' || voices === SPOKEN,
        ),
      );
      expect(listed[0]![1]).toContain('Gran by Lee Moss (CC BY 4.0) · Imported');
      expect(listed[2]![1]).toEqual(['Door creak by Kenney (CC0)']);
    },
    // It took over 40 seconds twice on a busy computer (S1).
    90_000,
  );

  it.each([
    ['held in memory until it’s made', false],
    ['written to the disk, from before its place is chosen', true],
  ])(
    'keeps an exported film’s own models, sounds and pictures when another film is opened meanwhile: %s',
    async (_, toDisk) => {
      const film = everything();
      const crate = 'class/Prop/crate' as BackstageId;
      const item = {
        id: crate,
        section: 'props',
        class: 'Prop',
        displayName: 'Crate',
        themes: [],
        files: { model: 'model.glb', thumbnail: 'thumb.webp' },
        joints: 'prop-only',
        defaultSize: { height: 1 },
        budget: { triangles: 12, textureMaxPx: 0 },
        licence: 'own-work',
        credit: 'Crate, made by our class',
        source: { author: 'our class' },
        origin: 'imported',
        sketches: [],
      };
      const boarded = addObject(
        film,
        film.scenes[0]!.id,
        {
          model: { standIn: 'Billboard', shape: 'billboard', size: STARTING_SIZE.billboard },
          class: 'Billboard',
          name: 'sign',
          transform: IDENTITY,
        },
        'Add sign',
      );
      if (!boarded.ok) throw new Error(boarded.refusal.code);
      const sea = 'picture1';
      const pictured = withPicture(boarded.step.production, film.scenes[0]!.id, 'sign', 'front', {
        ...{ id: sea, file: `${sea}.png`, label: 'The sea', bytes: 1, width: 2, height: 1 },
        ...{ licence: 'own-work', credit: 'Our class' },
      });
      if ('code' in pictured) throw new Error(pictured.code);
      const pictures = new FilmPictures();
      pictures.reset(new Map([[`pictures/${sea}.png`, new Uint8Array([9])]]));
      const production = {
        ...pictured,
        manifest: {
          ...pictured.manifest,
          models: [...film.manifest.models, { folder: 'crate', item }],
        },
      } as unknown as Production;
      let goOn = () => {};
      const opened = new Promise<void>((resolve) => (goOn = resolve));
      const voicing = vi.fn(() => opened);
      /** Whether the export's own stage could find the crate, asked as each scene loads. Others stop. */
      const found: boolean[] = [];
      /** What it got for the billboard's picture, each time it loaded the billboard. */
      const seen: unknown[] = [];
      let asking = false;
      let shared: object | undefined;
      let bytes: Uint8Array | null = new Uint8Array([7]);
      const decoded: Uint8Array[] = [];
      const saved: FilmExport[] = [];
      const { writer, done } = writingFilm('Ours');
      let choose = () => {};
      const chosen = new Promise<typeof writer>((resolve) => (choose = () => resolve(writer)));
      const startFilm = vi.fn(() => chosen);
      const { studio, setShown, slot } = harness({
        production,
        files: {
          audio: new Map(),
          models: new Map([['models/crate/model.glb', new Uint8Array([1])]]),
        },
        importWorker: checkingWorker({ checked: ['crate'], refused: [] }),
        stage: async (_canvas, { models }) => {
          const stage = new FakeStage();
          shared ??= models;
          if (models === shared) return stage as Stage;
          const load = stage.load.bind(stage);
          stage.load = async (setup, options) => {
            if (asking) {
              found.push(models!.find(crate) !== null);
              for (const o of setup.objects)
                if (o.frontPicture) seen.push(await models!.picture?.(o.frontPicture));
            }
            await load(setup, options);
          };
          return stage as Stage;
        },
        voices: { ...SPOKEN, prepare: () => (asking ? voicing() : Promise.resolve()) },
        pictures,
        sounds: { bytes: () => bytes },
        decodeSound: async (b) => {
          if (asking) decoded.push(b);
          return { channels: [new Float32Array(48_000)], sampleRate: 48_000 };
        },
        ...(toDisk
          ? { startFilm, exportOptions: WRITING }
          : { saveFilm: async (f: FilmExport) => void saved.push(f) }),
      });
      await screen.findByRole('button', { name: 'Play' }, { timeout: 10_000 });
      await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
      const dialog = await screen.findByRole('dialog', { name: 'Export film' });
      asking = true;
      await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
      // As the App does: the tab closes, and the last film's sounds and pictures go.
      const openAnother = () => {
        setShown(false);
        act(() => studio().open(exampleProduction()));
        bytes = null;
        pictures.reset(undefined);
      };
      if (toDisk) {
        // Somebody can open a film from its icon while the app's Save window is open.
        await waitFor(() => expect(startFilm).toHaveBeenCalled());
        openAnother();
        choose();
      } else {
        await waitFor(() => expect(voicing).toHaveBeenCalled(), { timeout: 20_000 });
        expect(found).toContain(true);
        expect(seen).toContainEqual(new Uint8Array([9]));
      }
      const measured = found.length;
      const looked = seen.length;
      if (!toDisk) openAnother();
      goOn();
      await waitFor(() => expect(slot.get()?.state.kind).toMatch(/done|failed|refused/), {
        timeout: 30_000,
      });
      expect(slot.get()?.state.kind).toBe('done');
      expect(saved).toHaveLength(toDisk ? 0 : 1);
      expect(done).toEqual(toDisk ? ['finish'] : []);
      expect(found.length).toBeGreaterThan(measured);
      expect(found.every(Boolean)).toBe(true);
      expect(decoded.map((b) => b[0])).toEqual([7]);
      expect(seen.length).toBeGreaterThan(looked);
      expect(seen.every((b) => b instanceof Uint8Array && b[0] === 9)).toBe(true);
    },
    90_000,
  );

  it('offers 720p alone in Safari on an iPad, which says it’s a Mac (the owner, 1 Jan 2027)', async () => {
    const mac =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
    vi.stubGlobal(
      'navigator',
      new Proxy(navigator, {
        get: (real, name) => {
          if (name === 'userAgent') return mac;
          if (name === 'maxTouchPoints') return 5;
          const value: unknown = Reflect.get(real, name, real);
          return typeof value === 'function' ? value.bind(real) : value;
        },
      }),
    );
    try {
      harness();
      await userEvent.click(await screen.findByRole('button', { name: 'Export film' }));
      const dialog = await screen.findByRole('dialog', { name: 'Export film' });
      expect(within(dialog).getByText('Size of the picture: 720p')).toBeTruthy();
      expect(within(dialog).queryByRole('radio', { name: '1080p' })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('measures a film that waits again only while nothing else runs it (S1, WP11.8)', async () => {
    let hiddenMade = 0;
    let letThrough = () => {};
    const held = new Promise<void>((resolve) => (letThrough = resolve));
    const again: FakeStage[] = [];
    harness({
      production: everything(),
      voices: SPOKEN,
      shelf: [DOOR],
      importWorker: checkingWorker({ checked: ['gran'], refused: [] }),
      stage: async (_canvas, { hidden }) => {
        const stage = new FakeStage();
        // The first hidden stage measures the rough cut; the next would measure for the credits.
        if (hidden && ++hiddenMade > 1) {
          if (hiddenMade === 2) await held;
          again.push(stage);
        }
        return stage as Stage;
      },
    });
    await screen.findByRole('button', { name: 'Play' });
    await waitFor(() => expect(hiddenMade).toBe(2), { timeout: 10_000 });
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    letThrough();
    await waitFor(() => expect(again[0]?.calls.some((c) => c.method === 'dispose')).toBe(true));
    // It came too late to be wanted, so it's let go before it has the film to load.
    expect(again[0]!.calls.some((c) => c.method === 'load')).toBe(false);
    expect(hiddenMade).toBe(2);
    expect(screen.getByText('Finding out what your film uses…')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(
      await screen.findByText('Door creak by Kenney (CC0)', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    expect(hiddenMade).toBe(3);
  }, 30_000);

  it('never measures a film again while its first picture is on its way (S3 and S6)', async () => {
    let hiddenMade = 0;
    let drawn = () => {};
    const first = new Promise<void>((resolve) => (drawn = resolve));
    harness({
      production: everything(),
      voices: SPOKEN,
      shelf: [DOOR],
      importWorker: checkingWorker({ checked: ['gran'], refused: [] }),
      stage: async (_canvas, { hidden }) => {
        const stage = new FakeStage();
        if (hidden) hiddenMade++;
        else {
          const load = stage.load.bind(stage);
          stage.load = async (setup, options) => {
            await first;
            await load(setup, options);
          };
        }
        return stage as Stage;
      },
    });
    // A big scene: Play is there before the picture is, and it's pressed at once.
    await screen.findByRole('button', { name: 'Play' });
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    expect(hiddenMade).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    drawn();
    await waitFor(() =>
      expect(screen.getByRole('slider').getAttribute('aria-valuenow')).not.toBe('0'),
    );
    expect(hiddenMade).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(
      await screen.findByText('Door creak by Kenney (CC0)', {}, { timeout: 10_000 }),
    ).toBeTruthy();
    expect(hiddenMade).toBe(2);
  }, 30_000);

  it('exports the full credits straight after Play and Pause, before they’re listed here (S1)', async () => {
    const saved: FilmExport[] = [];
    const parts: FramePart[] = [];
    harness({
      production: everything(),
      voices: SPOKEN,
      shelf: [DOOR],
      importWorker: checkingWorker({ checked: ['gran'], refused: [] }),
      saveFilm: async (film) => void saved.push(film),
      exportOptions: {
        ...FAKE_ENCODING,
        compositor: (size) => {
          const inner = FAKE_ENCODING.compositor(size);
          return { frame: (part) => (parts.push(part), inner.frame()) };
        },
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export film' });
    expect(screen.getByText('Finding out what your film uses…')).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Export film' }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 20_000 });
    const roll = parts.find((p) => p.kind === 'credits')!;
    const rolled = roll.kind === 'credits' ? roll.blocks : [];
    expect(rolled.map((b) => b.heading)).toEqual([
      'Written by',
      ...['Cast', 'Music', 'Sound effects', 'Sound', 'Voices'],
      'Thanks to',
      null,
    ]);
  }, 60_000);

  it('undoes and redoes here, with its keys and its buttons (WP11.8)', async () => {
    const { studio } = harness();
    await screen.findByRole('button', { name: 'Play' });
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true);
    const add = screen.getByRole('button', { name: 'Add a heading above StoryStage’s credits' });
    await userEvent.click(add);
    await userEvent.keyboard('Puppets by');
    await userEvent.tab();
    await userEvent.keyboard('Ana{Enter}Sam');
    const above = () => studio().production.manifest.ownCredits?.above;
    // Removed by mistake: Ctrl+Z brings the heading back with its names, and says so.
    await userEvent.click(screen.getByRole('button', { name: /^Remove/ }));
    expect(above()).toEqual([]);
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(above()).toEqual([{ heading: 'Puppets by', names: ['Ana', 'Sam'] }]);
    expect(screen.getByText(/^Undone:/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /^Redo/ }));
    expect(above()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(above()).toEqual([{ heading: 'Puppets by', names: ['Ana', 'Sam'] }]);
    // In a field, Ctrl+Z is the field's own.
    await userEvent.click(screen.getByRole('textbox', { name: 'Heading' }));
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(above()).toEqual([{ heading: 'Puppets by', names: ['Ana', 'Sam'] }]);
  });

  it('keeps the learner’s credits in the film, a step for each change, and undoes them (WP11.8)', async () => {
    const { studio } = harness();
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Add a heading above StoryStage’s credits' }),
    );
    await userEvent.keyboard('Written by');
    await userEvent.tab();
    await userEvent.keyboard('Ana{Enter}Sam');
    await userEvent.tab();
    expect(studio().production.manifest.ownCredits).toEqual({
      above: [{ heading: 'Written by', names: ['Ana', 'Sam'] }],
      below: [],
    });
    expect(studio().undoLabel).toBe('Write names in the credits');
    act(() => studio().undo());
    expect(studio().production.manifest.ownCredits?.above).toEqual([
      { heading: 'Written by', names: [] },
    ]);
    // Typing credits never plays the film again to measure it.
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('says once that a name was cut short, not at each key (D)', async () => {
    harness();
    await screen.findByRole('button', { name: 'Play' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Add a heading above StoryStage’s credits' }),
    );
    const names = screen.getByRole('textbox', { name: 'Names, one on each line' });
    await userEvent.click(names);
    await userEvent.keyboard('a'.repeat(40));
    const cut = 'A name can have 40 letters and spaces at most, so a longer one was cut short.';
    expect(screen.queryByText(cut)).toBeNull();
    // Every change to the words on the page that a screen reader could read out.
    let said = 0;
    const watch = new MutationObserver((changes) => {
      if (changes.some((c) => c.target.textContent?.includes('cut short'))) said++;
    });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    await userEvent.keyboard('bcde');
    watch.disconnect();
    expect(said).toBe(1);
    // In one place, a status beside the box, and not in the box's own description as well.
    expect(screen.getByText(cut).getAttribute('role')).toBe('status');
    const described = document.getElementById(names.getAttribute('aria-describedby')!)!;
    expect(described.textContent).not.toContain('cut short');
    expect(names).toHaveProperty('value', 'a'.repeat(40));
    await userEvent.keyboard('{Backspace}');
    expect(screen.queryByText(cut)).toBeNull();
  });

  describe('moving things (spec 23)', () => {
    /** The example with a first scene where the viewer can move the penguin and the fox. */
    function withMoving(): Production {
      const p = withFilmKind(exampleProduction(), 'interactive');
      const [first, ...rest] = p.program.types;
      const items = ['penguin', 'fox'].map((name, i): Expression => {
        const target = { id: nodeId(`movth${i}`), kind: 'this' as const };
        const field = first!.fields.find((f) => f.name === name)!.id;
        return { id: nodeId(`movfi${i}`), kind: 'fieldRef', target, field };
      });
      const of = { kind: 'story' as const, name: 'Model' as const };
      const listener = {
        id: nodeId('movlis'),
        kind: 'listener' as const,
        event: 'letViewerMove',
        args: { objects: { id: nodeId('movarr'), kind: 'arrayOf' as const, of, items } },
        details: {},
        params: [],
        body: [],
      };
      const types = [{ ...first!, listeners: [listener] }, ...rest];
      return { ...p, program: { ...p.program, types } };
    }
    const button = () => screen.queryByRole('button', { name: 'Move things' });
    const badges = () => document.querySelectorAll('.mv-badge').length;
    /** The film playing, with the two to move on its stage. */
    async function playing(before?: (user: UserEvent) => Promise<unknown>) {
      const user = userEvent.setup();
      const shown = harness({ production: withMoving() });
      const play = await screen.findByRole('button', { name: 'Play' });
      await before?.(user);
      expect(button()).toBeNull();
      // Its space is there before a run.
      expect(document.querySelector('.sr-player .sr-below')).toBeTruthy();
      await user.click(play);
      await screen.findByRole('button', { name: 'Pause' });
      const stage = shown.made.find((m) => !m.hidden)!.stage;
      const watch = () =>
        act(() => {
          stage.watch([{ kind: 'viewerMove', objects: [objectId('penguin'), objectId('fox')] }]);
          stage.seek(micros(1));
        });
      watch();
      return { ...shown, user, stage, watch };
    }

    it('has the strip in the player under the picture, and the badges behind the captions', async () => {
      const { user, stage } = await playing();
      expect(badges()).toBeGreaterThan(0);
      expect(document.querySelector('.sr-picture > .sr-canvas ~ .mv-badges')).toBeTruthy();
      expect(button()!.closest('.sr-player')).toBeTruthy();
      expect(button()!.closest('.sr-picture, .sr-controls')).toBeNull();
      await user.click(button()!);
      await user.click(screen.getByRole('button', { name: /^Move penguin/ }));
      await user.click(screen.getByRole('button', { name: 'Slide right' }));
      expect(stage.viewer.held()).toBe('penguin');
    });

    it('stays open on a pause, switched off, with no badges, and for the rest of the run', async () => {
      const { user } = await playing();
      await user.click(button()!);
      await user.click(screen.getByRole('button', { name: 'Pause' }));
      expect(badges()).toBe(0);
      const penguin = screen.getByRole('button', { name: /^Move penguin/ });
      expect(penguin.getAttribute('aria-disabled')).toBe('true');
      await user.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByRole('button', { name: 'Pause' });
      expect(button()!.getAttribute('aria-expanded')).toBe('true');
    });

    // S1's find, 29 Dec 2026: only a run from the start counted as one.
    it.each([
      [
        'a click along the bar',
        async () => {
          const bar = screen.getByRole('slider', { name: /film/i });
          bar.getBoundingClientRect = () => new DOMRect(0, 0, 100, 20);
          fireEvent.click(bar, { clientX: 20 });
          await waitFor(() => expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0));
        },
      ],
      [
        'choosing a later frame',
        async (user: UserEvent) =>
          user.click(await screen.findByRole('button', { name: 'Next frame' })),
      ],
    ])('is there when the first Play is from part-way in, after %s', async (_, before) => {
      await playing(before);
      const bar = screen.getByRole('slider', { name: /film/i });
      expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
      expect(button()).toBeTruthy();
      expect(badges()).toBeGreaterThan(0);
    });

    it('is closed again when the film is played from its start', async () => {
      const { user, watch } = await playing();
      await user.click(button()!);
      await user.click(screen.getByRole('button', { name: 'Pause' }));
      const bar = screen.getByRole('slider', { name: /film/i });
      bar.focus();
      await user.keyboard('{Home}');
      await waitFor(() => expect(bar.getAttribute('aria-valuenow')).toBe('0'));
      await user.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByRole('button', { name: 'Pause' });
      watch();
      expect(button()!.getAttribute('aria-expanded')).toBe('false');
    });

    it('is closed again by Start again, which plays the film anew without Play (27.2)', async () => {
      const { user, watch } = await playing();
      await user.click(button()!);
      expect(button()!.getAttribute('aria-expanded')).toBe('true');
      await user.click(screen.getByRole('button', { name: 'Start again' }));
      const question = await screen.findByRole('group', {
        name: /^Start again from the beginning/,
      });
      await user.click(within(question).getByRole('button', { name: 'Start again' }));
      await screen.findByRole('button', { name: 'Pause' });
      watch();
      expect(button()!.getAttribute('aria-expanded')).toBe('false');
    });

    it('is closed again by Carry on, which is a new run too (27.2)', async () => {
      const user = userEvent.setup();
      const production = withMoving();
      const place = (await filmPlaces(production)).place(production.scenes[0]!.id, {})!;
      const savedPlace = placeKeeper(
        {
          progress: () => Promise.resolve(place),
          saveProgress: () => Promise.resolve(true),
          clearProgress: () => Promise.resolve(),
        },
        () => 'film',
        { keptIn: 'browser', off: null, keepFilm: null },
      );
      const { made } = harness({ production, savedPlace });
      await user.click(await screen.findByRole('button', { name: 'Play' }));
      const question = await screen.findByRole('group', { name: /^Somebody has played this/ });
      const { stage } = made.find((m) => !m.hidden)!;
      const watch = () =>
        act(() => {
          stage.watch([{ kind: 'viewerMove', objects: [objectId('penguin'), objectId('fox')] }]);
          stage.seek(micros(1));
        });
      watch();
      await user.click(button()!);
      expect(button()!.getAttribute('aria-expanded')).toBe('true');
      await user.click(within(question).getByRole('button', { name: 'Carry on' }));
      await screen.findByRole('button', { name: 'Pause' });
      watch();
      expect(button()!.getAttribute('aria-expanded')).toBe('false');
    });

    it('isn’t there, nor its space, in a film with nothing to move', async () => {
      harness();
      await userEvent.click(await screen.findByRole('button', { name: 'Play' }));
      expect(button()).toBeNull();
      expect(document.querySelector('.sr-below')).toBeNull();
    });
  });

  describe('when the device’s graphics go', () => {
    const LOST =
      'The picture stopped working, but your film is still open. This can happen on a busy or older device, and it’s nothing you did.';
    const again = () => screen.getByRole('button', { name: 'Show the film again' });
    const bar = () => screen.getByRole('slider', { name: 'Where the film is' });
    const at = () => Number(bar().getAttribute('aria-valuenow'));

    /** The tab on stages that can be lost, with its first picture on. */
    async function opened(
      over: Parameters<typeof harness>[0] = {},
      can: (nth: number) => boolean = () => true,
    ) {
      const shown: LosingStage[] = [];
      let hidden = 0;
      let asked = 0;
      const h = harness({
        ...over,
        stage: async (_canvas, options) => {
          if (!options.hidden && !can(++asked)) throw new Error('no graphics');
          const stage = new LosingStage();
          if (options.hidden) hidden++;
          else shown.push(stage);
          return stage.shown;
        },
      });
      await screen.findByRole('button', { name: 'Play' });
      await waitFor(() => expect(shown[0]!.calls.some((c) => c.method === 'load')).toBe(true));
      return { ...h, shown, hidden: () => hidden };
    }

    it('goes back to where the film was, paused, without measuring it again', async () => {
      const { shown, hidden, onPlayed } = await opened();
      bar().focus();
      await userEvent.keyboard('{ArrowRight}{ArrowRight}');
      await waitFor(() => expect(at()).toBeGreaterThan(0));
      const was = at();
      const measured = hidden();
      const told = onPlayed.mock.calls.length;
      act(() => shown[0]!.lose());
      expect(screen.getByText(LOST).getAttribute('role')).toBe('status');
      // The bar and the running order stay as they were.
      expect(at()).toBe(was);
      expect(screen.queryByText('Getting the film ready…')).toBeNull();
      await userEvent.click(again());
      await screen.findByText('The picture is back.');
      expect(shown).toHaveLength(2);
      expect(at()).toBe(was);
      expect(screen.getByRole('button', { name: 'Play' })).toBe(document.activeElement);
      expect(hidden()).toBe(measured);
      expect(onPlayed.mock.calls.length).toBe(told);
    });

    it('stops what plays, and says so; Play asks for the picture back, then plays', async () => {
      const { shown } = await opened();
      await userEvent.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByRole('button', { name: 'Pause' });
      act(() => shown[0]!.lose());
      expect(screen.getByText(`${LOST} What was playing has stopped.`)).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByText('The picture is back. Press Play to watch.');
      await userEvent.click(screen.getByRole('button', { name: 'Play' }));
      expect(await screen.findByRole('button', { name: 'Pause' })).toBeTruthy();
    });

    it('comes back where the learner chooses on the bar', async () => {
      const { shown } = await opened();
      act(() => shown[0]!.lose());
      bar().focus();
      await userEvent.keyboard('{ArrowRight}');
      await screen.findByText('The picture is back.');
      expect(at()).toBeGreaterThan(0);
    });

    describe('in a film the viewer changes', () => {
      const RESTARTS =
        'The picture is back. This film starts again from the beginning. Press Play to start.';
      const live = () => vi.spyOn(ScreeningPlayer.prototype, 'isLive').mockReturnValue(true);
      const seen = (e: HTMLElement) => !e.classList.contains('ss-visually-hidden');
      afterEach(() => void vi.restoreAllMocks());

      it('says that it starts again, where it’s seen, until Play', async () => {
        live();
        const { shown } = await opened();
        bar().focus();
        await userEvent.keyboard('{ArrowRight}{ArrowRight}');
        await waitFor(() => expect(at()).toBeGreaterThan(0));
        act(() => shown[0]!.lose());
        const said = screen.getByText(LOST);
        await userEvent.click(again());
        const note = await screen.findByText(RESTARTS);
        // The same live region, so it's read once.
        expect(note).toBe(said);
        expect(seen(note)).toBe(true);
        expect(at()).toBe(0);
        const play = screen.getByRole('button', { name: 'Play' });
        expect(document.activeElement).toBe(play);
        await userEvent.click(play);
        await screen.findByRole('button', { name: 'Pause' });
        expect(note.textContent).toBe('');
        expect(seen(note)).toBe(false);
      });

      it.each([
        ['it was at its beginning', false],
        ['the learner chose a place meanwhile', true],
      ])('doesn’t say so when %s', async (_, jump) => {
        live();
        const { shown } = await opened();
        if (jump) {
          bar().focus();
          await userEvent.keyboard('{ArrowRight}');
          await waitFor(() => expect(at()).toBeGreaterThan(0));
        }
        act(() => shown[0]!.lose());
        if (jump) {
          bar().focus();
          await userEvent.keyboard('{ArrowRight}');
        } else await userEvent.click(again());
        const note = await screen.findByText('The picture is back.');
        expect(seen(note)).toBe(false);
      });
    });

    it('lets go of the joystick, so nothing moves by itself once the picture is back', async () => {
      const control = vi.spyOn(ScreeningPlayer.prototype, 'control');
      const p = withFilmKind(exampleProduction(), 'interactive');
      const steer = {
        id: nodeId('joystk1'),
        kind: 'listener',
        event: 'steerWithJoystick',
      } as const;
      const who = (t: (typeof p.program.types)[number]): Expression => ({
        id: nodeId('joystk2'),
        kind: 'fieldRef',
        target: { id: nodeId('joystk3'), kind: 'this' },
        field: t.fields[0]!.id,
      });
      const first = p.scenes.find((s) => s.id === p.manifest.runningOrder[0]!.scene)!;
      const types = p.program.types.map((t) =>
        t.methods.some((m) => m.id === first.method)
          ? {
              ...t,
              listeners: [
                { ...steer, args: { object: who(t) }, details: {}, params: [], body: [] },
              ],
            }
          : t,
      );
      const production = { ...p, program: { ...p.program, types } };
      const { shown } = await opened({ production });
      await userEvent.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByRole('button', { name: 'Pause' });
      const player = () => control.mock.contexts.at(-1);
      fireEvent.keyDown(document.querySelector('canvas')!, { key: 'w' });
      expect(control).toHaveBeenLastCalledWith({ kind: 'steer', across: 0, forwards: 1 });
      const was = player();
      act(() => shown[0]!.lose());
      expect(control.mock.calls.filter(([c]) => c.kind === 'steer')).toHaveLength(2);
      expect(control).toHaveBeenLastCalledWith({ kind: 'steer', across: 0, forwards: 0 });
      await userEvent.click(again());
      await screen.findByText(/^The picture is back\./);
      await userEvent.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByRole('button', { name: 'Pause' });
      // Nobody has pushed since, though the key is still down.
      expect(player()).toBe(was);
      control.mockRestore();
    });

    // With saved places (27.2): the loss is nobody's choice, so it neither saves nor clears one.
    it.each([
      ['one its viewer changes', true],
      ['one that goes the same way each time', false],
    ])(
      'keeps the place saved, and offers Carry on once the picture is back: %s',
      async (_, live) => {
        const production = withFilmKind(exampleProduction(), 'interactive');
        const { place } = await filmPlaces(production);
        const second = production.manifest.runningOrder[1]!.scene;
        const third = production.manifest.runningOrder[2]!.scene;
        let kept: Progress | null = place(second, {})!;
        const clearProgress = vi.fn(async () => void (kept = null));
        const savedPlace = placeKeeper(
          {
            progress: async () => kept,
            saveProgress: async (_film, now) => {
              kept = now;
              return true;
            },
            clearProgress,
          },
          () => 'film',
          { keptIn: 'browser', off: null, keepFilm: null },
        );
        vi.spyOn(ScreeningPlayer.prototype, 'isLive').mockReturnValue(live);
        const { shown } = await opened({ production, savedPlace });
        const carryOn = async () => {
          await userEvent.click(screen.getByRole('button', { name: 'Play' }));
          return screen.findByRole('group', { name: /^Somebody has played this/ });
        };
        const press = (within_: HTMLElement) =>
          userEvent.click(within(within_).getByRole('button', { name: 'Carry on' }));
        await press(await carryOn());
        await screen.findByRole('button', { name: 'Pause' });
        // The next scene begins, and is the place saved.
        await waitFor(
          () => {
            act(() => shown[0]!.seek(micros(1)));
            expect(kept).toEqual(place(third, {}));
          },
          { timeout: 4000 },
        );
        const was = kept;
        act(() => shown[0]!.lose());
        // Start again asks for the picture back first, as Play does.
        await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
        // It doesn't say that the film starts from the beginning: Play asks.
        await screen.findByText('The picture is back. Press Play to watch.');
        expect(shown).toHaveLength(2);
        expect(kept).toEqual(was);
        expect(clearProgress).not.toHaveBeenCalled();
        await press(await carryOn());
        expect(await screen.findByRole('button', { name: 'Pause' })).toBeTruthy();
        expect(clearProgress).not.toHaveBeenCalled();
        vi.restoreAllMocks();
      },
    );

    it.each(['won’t load', 'stops as it plays'])(
      'offers Carry on again when the saved scene %s, and then the graphics go (S3)',
      async (how) => {
        const production = withFilmKind(exampleProduction(), 'interactive');
        const { place } = await filmPlaces(production);
        const kept = place(production.manifest.runningOrder[1]!.scene, {})!;
        const saveProgress = vi.fn(async () => true);
        const clearProgress = vi.fn(async () => undefined);
        const savedPlace = placeKeeper(
          { progress: async () => kept, saveProgress, clearProgress },
          () => 'film',
          { keptIn: 'browser', off: null, keepFilm: null },
        );
        const { shown } = await opened({ production, savedPlace });
        const carryOn = async () => {
          await userEvent.click(screen.getByRole('button', { name: 'Play' }));
          const asked = await screen.findByRole('group', { name: /^Somebody has played this/ });
          await userEvent.click(within(asked).getByRole('button', { name: 'Carry on' }));
        };
        vi.stubGlobal('reportError', vi.fn());
        vi.spyOn(shown[0]!, how === 'won’t load' ? 'load' : 'seek').mockImplementation(() => {
          throw new TypeError('Cannot read the set.');
        });
        await carryOn();
        await screen.findByText(/went wrong inside StoryStage/, {}, { timeout: 4000 });
        act(() => shown[0]!.lose());
        await userEvent.click(again());
        await screen.findByText(/^The picture is back\./);
        expect(shown).toHaveLength(2);
        await carryOn();
        expect(await screen.findByRole('button', { name: 'Pause' })).toBeTruthy();
        expect(saveProgress).not.toHaveBeenCalled();
        expect(clearProgress).not.toHaveBeenCalled();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
      },
    );

    it('begins again when the graphics go as Start again gets the first scene ready (S3)', async () => {
      const production = withFilmKind(exampleProduction(), 'interactive');
      let kept: Progress | null = null;
      const savedPlace = placeKeeper(
        {
          progress: async () => kept,
          saveProgress: async (_film, now) => {
            kept = now;
            return true;
          },
          clearProgress: async () => void (kept = null),
        },
        () => 'film',
        { keptIn: 'browser', off: null, keepFilm: null },
      );
      const { shown } = await opened({ production, savedPlace });
      await userEvent.click(screen.getByRole('button', { name: 'Play' }));
      await screen.findByRole('button', { name: 'Pause' });
      const bar = () =>
        Number(screen.getByRole('slider', { name: /film/i }).getAttribute('aria-valuenow'));
      await waitFor(() => expect(kept).not.toBeNull(), { timeout: 4000 });
      expect(bar()).toBeGreaterThan(0);
      const load = vi.spyOn(shown[0]!, 'load').mockReturnValue(new Promise(() => {}));
      await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
      const asked = await screen.findByRole('group', { name: /^Start again from the beginning/ });
      await userEvent.click(within(asked).getByRole('button', { name: 'Start again' }));
      await waitFor(() => expect(load).toHaveBeenCalled());
      act(() => shown[0]!.lose());
      await userEvent.click(again());
      await screen.findByText(/^The picture is back\./);
      expect(bar()).toBe(0);
      vi.restoreAllMocks();
    });

    it('measures a film that changed while the picture was away', async () => {
      const { shown, hidden, studio } = await opened();
      const measured = hidden();
      act(() => shown[0]!.lose());
      const p = studio().production;
      act(() =>
        studio().commit(
          'Take a scene out',
          {
            ...p,
            manifest: { ...p.manifest, runningOrder: p.manifest.runningOrder.slice(0, 2) },
          },
          'cut',
        ),
      );
      await userEvent.click(again());
      await screen.findByText('The picture is back.');
      expect(hidden()).toBeGreaterThan(measured);
    });

    it('says what to do when it can’t come back, and that the film is saved', async () => {
      const { shown } = await opened({ saveNow: async () => true }, (nth) => nth === 1);
      act(() => shown[0]!.lose());
      await userEvent.click(again());
      const note = await screen.findByText(/^The picture still can’t be shown\./);
      expect(note.textContent).toContain('Your film is saved. Close this tab');
      expect(again()).toBeTruthy();
    });

    it('keeps a jump made while the picture is on its way', async () => {
      const { shown } = await opened();
      act(() => shown[0]!.lose());
      let go = () => {};
      const real = LosingStage.prototype.load;
      const load = vi.spyOn(LosingStage.prototype, 'load').mockImplementation(async function (
        this: LosingStage,
        ...a
      ) {
        await new Promise<void>((r) => (go = r));
        return real.apply(this, a);
      });
      try {
        await userEvent.click(again());
        await waitFor(() => expect(load).toHaveBeenCalled());
        bar().focus();
        await userEvent.keyboard('{ArrowRight}{ArrowRight}');
        const chosen = at();
        expect(chosen).toBeGreaterThan(0);
        load.mockRestore();
        await act(async () => go());
        await screen.findByText('The picture is back.');
        await waitFor(() => expect(at()).toBe(chosen));
      } finally {
        load.mockRestore();
      }
    });

    it.each([false, true])(
      'goes back to the place with a frame chosen before; jumped while lost: %s',
      async (jump) => {
        const { shown } = await opened();
        await userEvent.click(screen.getByRole('button', { name: 'Next frame' }));
        await waitFor(() => expect(at()).toBeGreaterThan(0));
        const frame = at();
        bar().focus();
        if (!jump) {
          await userEvent.keyboard('{End}');
          await waitFor(() => expect(at()).toBeGreaterThan(frame));
        }
        const was = at();
        act(() => shown[0]!.lose());
        if (jump) await userEvent.keyboard('{End}');
        else await userEvent.click(again());
        const want = jump ? Number(bar().getAttribute('aria-valuemax')) : was;
        await screen.findByText('The picture is back.');
        await new Promise((r) => setTimeout(r, 400));
        expect(at()).toBe(want);
      },
    );

    it('tries again after the film could not be shown on the new stage', async () => {
      const { shown } = await opened({ saveNow: async () => true });
      act(() => shown[0]!.lose());
      const load = vi.spyOn(LosingStage.prototype, 'load').mockRejectedValue(new Error('no'));
      await userEvent.click(again());
      await screen.findByText(/^The picture still can’t be shown\./);
      load.mockRestore();
      await userEvent.click(again());
      await screen.findByText('The picture is back.');
      expect(shown).toHaveLength(3);
    });

    it('says the same when it’s lost again before it shows, and doesn’t try by itself', async () => {
      const { shown } = await opened();
      act(() => shown[0]!.lose());
      const load = vi.spyOn(LosingStage.prototype, 'load').mockReturnValue(new Promise(() => {}));
      try {
        await userEvent.click(again());
        await waitFor(() => expect(load).toHaveBeenCalled());
        act(() => shown[1]!.lose());
        const note = await screen.findByText(/^The picture still can’t be shown\./);
        expect(note.textContent).toContain('Your film isn’t saved yet');
        expect(shown).toHaveLength(2);
      } finally {
        load.mockRestore();
      }
    });
  });

  it("says so in plain words when this device can't make a stage", async () => {
    harness({ stage: async () => Promise.reject(new Error('no WebGL')) });
    expect(await screen.findByText(/can’t show the film here/)).toBeTruthy();
  });
});
