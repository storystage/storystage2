import { nodeId, type FilmValues } from '@storystage/ast';
import type { Progress } from '@storystage/host';
import { exampleProduction, sceneId, withFilmKind, type Production } from '@storystage/production';
import type { PlaceToPlay, ScreeningPlayer } from '@storystage/screening';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { placeKeeper, useSavedPlace, type PlaceKeeper } from './useSavedPlace.ts';

/** Each look at a film, which the browser does away from this thread: it takes as long as it takes. */
const looks = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock(import('@storystage/progress'), async (original) => {
  const progress = await original();
  return {
    ...progress,
    filmPlaces: (film) => {
      const look = progress.filmPlaces(film);
      looks.push(look);
      return look;
    },
  };
});

const COINS = nodeId('coinsv');

/** Three scenes, and a film variable that may be saved. */
function film(coins = 0): Production {
  const p = exampleProduction();
  const variables = [
    {
      id: COINS,
      kind: 'field',
      name: 'coins',
      type: { kind: 'story', name: 'WholeNumber' },
      initial: { id: nodeId('coinsi'), kind: 'wholeNumber', value: coins },
    } as const,
  ];
  return withFilmKind({ ...p, program: { ...p.program, variables } }, 'interactive');
}

/** The film's player, as far as the page asks and tells it. */
function fakePlayer() {
  const calls: string[] = [];
  const player = {
    fresh: true,
    calls,
    state: { playing: false, starting: null },
    playsFromStart: (from?: number) => (from === undefined ? player.fresh : from <= 0),
    play: (from?: number) => {
      calls.push(from === undefined ? 'play' : `play ${from}`);
      player.fresh = false;
      player.state = { playing: true, starting: null };
      return Promise.resolve();
    },
    playFrom: (place: PlaceToPlay) => {
      calls.push(`from ${place.scene} ${JSON.stringify(place.variables)}`);
      player.fresh = false;
      player.state = { playing: true, starting: null };
      return Promise.resolve();
    },
    pause: () => {
      calls.push('pause');
      player.state = { playing: false, starting: null };
    },
  };
  return player;
}

interface Options {
  production?: Production;
  off?: PlaceKeeper['off'];
  kept?: Progress | null;
  fails?: 'read' | 'save';
  /** The film isn't in My films yet: `fixed` can't be put there, and the others can. */
  notKept?: 'fixed' | 'fails' | 'works';
}

/** The place's file: its folder keeps one, and says what was done to it. */
function start({ production = film(), off = null, kept = null, fails, notKept }: Options = {}) {
  const file = { kept, saves: 0, clears: 0, reads: 0, fails };
  let key = notKept ? null : 'film';
  const keepFilm = vi.fn(() => {
    if (notKept === 'works') key = 'film';
    return Promise.resolve(notKept === 'works');
  });
  const keeper: PlaceKeeper = placeKeeper(
    {
      progress: () => {
        file.reads++;
        return file.fails === 'read' ? Promise.reject(new Error('no')) : Promise.resolve(file.kept);
      },
      saveProgress: (_key, place) => {
        if (file.fails === 'save') return Promise.reject(new Error('full'));
        file.saves++;
        file.kept = place;
        return Promise.resolve(true);
      },
      clearProgress: () => {
        file.clears++;
        file.kept = null;
        return Promise.resolve();
      },
    },
    () => key,
    { keptIn: 'device', off, keepFilm: notKept === 'fixed' ? null : keepFilm },
  );
  const player = fakePlayer();
  const wake = vi.fn();
  const hook = renderHook(
    ({ production: p, active }: { production: Production; active: boolean }) =>
      useSavedPlace({
        production: p,
        active,
        keeper,
        player: () => player as unknown as ScreeningPlayer,
        wake,
      }),
    { initialProps: { production, active: true } },
  );
  const page = () => hook.result.current;
  /** Everything the device was asked for has come back. */
  const done = async () => {
    await act(() => Promise.allSettled(looks));
    for (let i = 0; i < 5; i++) await act(() => new Promise((r) => setTimeout(r)));
  };
  return {
    player,
    file,
    wake,
    page,
    done,
    rerender: (next: Production) => hook.rerender({ production: next, active: true }),
    /** Another tab is shown, or this one again. */
    show: (active: boolean) => hook.rerender({ production, active }),
    async play(from?: number) {
      act(() => void page().play(from));
      await done();
    },
    async scene(scene: string, variables: FilmValues = {}) {
      act(() => page().told.current.scene(sceneId(scene), variables));
      await done();
    },
    async startAgain() {
      act(() => page().startAgain!());
      await done();
    },
  };
}

/** A place that this film would have saved, in its second scene. */
async function placeIn(production = film(), coins = 3): Promise<Progress> {
  const { play, scene, file } = start({ production });
  await play();
  await scene('s2', { [COINS]: coins });
  return file.kept!;
}

/** What went wrong is logged, for whoever looks into it. */
const quietly = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);
afterEach(() => vi.restoreAllMocks());

describe('A place in a film', () => {
  it('is saved as a scene begins, and says so until OK', async () => {
    const { play, scene, file, player, page } = start();
    await play();
    expect(player.calls).toEqual(['play']);
    expect(page().news).toEqual({ what: null, keptIn: 'device' });
    await scene('s2', { [COINS]: 3 });
    expect(file.kept).toMatchObject({ scene: 1, values: { [COINS]: 3 } });
    expect(page().news!.what).toBe('saved');
    act(() => page().onOk());
    await scene('s3', { [COINS]: 4 });
    expect(file.saves).toBe(2);
    // Once OK is pressed, that's enough while the film's open.
    expect(page().news!.what).toBeNull();
  });

  it('is asked about before anything plays, and carried on from', async () => {
    const { play, player, page, wake, file } = start({ kept: await placeIn() });
    await play();
    expect(player.calls).toEqual([]);
    expect(wake).toHaveBeenCalled();
    expect(page().asking).toMatchObject({ kind: 'carryOn' });
    act(() => page().asking!.onCarryOn());
    expect(player.calls).toEqual([`from s2 {"${COINS}":3}`]);
    expect(page().asking).toBeNull();
    expect(file.clears).toBe(0);
  });

  it('is left as it was by Back, and asked about again on Play', async () => {
    const { play, player, page, file } = start({ kept: await placeIn() });
    await play();
    act(() => page().asking!.onLeave());
    expect(page().asking).toBeNull();
    expect([player.calls, file.clears]).toEqual([[], 0]);
    await play();
    expect(page().asking).toMatchObject({ kind: 'carryOn' });
  });

  it('is cleared by Start again, which then plays from the beginning', async () => {
    const { play, player, page, file, done } = start({ kept: await placeIn() });
    await play();
    act(() => page().asking!.onStartAgain());
    await done();
    expect(file.kept).toBeNull();
    expect(player.calls).toEqual(['play 0']);
  });

  it('isn’t asked about for a play from part-way, or a film going on after a pause', async () => {
    const { play, player, page, file } = start({ kept: await placeIn() });
    await play(2_000_000);
    await play();
    expect(player.calls).toEqual(['play 2000000', 'play']);
    expect(page().asking).toBeNull();
    expect(file.reads).toBe(0);
  });

  it('isn’t asked about after a jump while it was being read, and Play still plays', async () => {
    const { page, player, done } = start({ kept: await placeIn() });
    act(() => void page().play());
    // Along the bar, twice, before the device has answered: the film isn't at its start now.
    player.fresh = false;
    act(() => page().moved());
    act(() => page().moved());
    await done();
    expect(player.calls).toEqual(['play']);
    expect(page().asking).toBeNull();
  });

  it('starts nothing out of sight, when the room is left while it’s being read', async () => {
    const { page, player, done, show, play } = start();
    act(() => void page().play());
    show(false);
    await done();
    expect(player.calls).toEqual([]);
    show(true);
    await done();
    expect(player.calls).toEqual([]);
    await play();
    expect(player.calls).toEqual(['play']);
  });

  it('is asked about when that jump is to the start', async () => {
    const { page, player, done } = start({ kept: await placeIn() });
    act(() => void page().play());
    act(() => page().moved());
    await done();
    expect(page().asking).toMatchObject({ kind: 'carryOn' });
    expect(player.calls).toEqual([]);
  });

  it('is asked about once when Play is pressed twice', async () => {
    const { page, player, done, file } = start({ kept: await placeIn() });
    act(() => void page().play());
    act(() => void page().play());
    act(() => page().moved());
    await done();
    expect(page().asking).toMatchObject({ kind: 'carryOn' });
    expect(player.calls).toEqual([]);
    expect(file.clears).toBe(0);
  });

  it('is cleared, and that’s said, when the film has changed', async () => {
    const { play, player, page, file } = start({ kept: await placeIn(), production: film(5) });
    await play();
    expect(page().asking).toBeNull();
    expect(page().news!.what).toBe('changed');
    expect(file.clears).toBe(1);
    expect(player.calls).toEqual(['play']);
  });

  it('that can’t be read is left as it was by the whole of that play', async () => {
    const logged = quietly();
    const kept = await placeIn();
    const { play, scene, player, page, file, done } = start({ kept, fails: 'read' });
    await play();
    expect(player.calls).toEqual(['play']);
    expect(page().news!.what).toBe('notOpened');
    expect(logged).toHaveBeenCalled();
    act(() => page().onOk());
    file.fails = undefined;
    // Nobody was asked about it, so this play neither saves over it nor clears it at the end.
    await scene('s2', { [COINS]: 9 });
    await scene('s3', { [COINS]: 9 });
    act(() => page().told.current.ended());
    await done();
    expect([file.kept, file.saves, file.clears]).toEqual([kept, 0, 0]);
    expect(page().news!.what).toBeNull();

    // The next play from the beginning can read it, and asks.
    player.fresh = true;
    await play();
    expect(page().asking).toMatchObject({ kind: 'carryOn' });
    act(() => page().asking!.onCarryOn());
    await scene('s3', { [COINS]: 4 });
    expect(file.saves).toBe(1);
  });

  it('that couldn’t be read is still cleared by Start again, which says so', async () => {
    quietly();
    const { play, scene, startAgain, page, file, done } = start({
      kept: await placeIn(),
      fails: 'read',
    });
    await play();
    await startAgain();
    expect(page().asking).toMatchObject({ kind: 'startAgain', saved: true });
    act(() => page().asking!.onStartAgain());
    await done();
    expect(file.kept).toBeNull();
    expect(page().news!.what).toBeNull();
    await scene('s2');
    expect(file.saves).toBe(1);
  });

  it('is cleared at the film’s end, with what was said about it', async () => {
    const { play, scene, page, file, done } = start();
    await play();
    await scene('s2');
    act(() => page().told.current.ended());
    await done();
    expect(file.kept).toBeNull();
    expect(page().news!.what).toBeNull();
  });

  it('says once in a play that it couldn’t be saved, and the film goes on', async () => {
    quietly();
    const { play, scene, page, player } = start({ fails: 'save' });
    await play();
    await scene('s2');
    expect(page().news!.what).toBe('notSaved');
    act(() => page().onOk());
    await scene('s3');
    expect(page().news!.what).toBeNull();
    // In another play it says so again.
    player.fresh = true;
    await play();
    await scene('s2');
    expect(page().news!.what).toBe('notSaved');
  });

  it('can be kept, with the film, by somebody playing one that isn’t in My films', async () => {
    const { play, scene, page, file, done } = start({ notKept: 'works' });
    await play();
    await scene('s2', { [COINS]: 3 });
    expect(page().news!.what).toBe('notKept');
    expect(file.saves).toBe(0);
    act(() => page().onKeep());
    await done();
    // The place they had already, not the next one.
    expect(file.kept).toMatchObject({ scene: 1, values: { [COINS]: 3 } });
    expect(page().news!.what).toBe('saved');
  });

  it('isn’t offered again after "Not now", nor once there’s no place to keep', async () => {
    const one = start({ notKept: 'works' });
    await one.play();
    await one.scene('s2');
    act(() => one.page().onOk());
    await one.scene('s3');
    expect(one.page().news!.what).toBeNull();

    const other = start({ notKept: 'works' });
    await other.play();
    await other.scene('s2');
    act(() => other.page().told.current.ended());
    await other.done();
    expect(other.page().news!.what).toBeNull();
  });

  it('is still offered when the film can’t be saved', async () => {
    const { play, scene, page, file, done } = start({ notKept: 'fails' });
    await play();
    await scene('s2');
    act(() => page().onKeep());
    await done();
    expect(page().news!.what).toBe('notKept');
    expect(file.saves).toBe(0);
  });

  it('isn’t spoken of where the film can’t be put in My films, or saving is off', async () => {
    const fixed = start({ notKept: 'fixed' });
    await fixed.play();
    await fixed.scene('s2');
    expect(fixed.page().news!.what).toBeNull();
    const off = start({ notKept: 'works', off: 'school' });
    await off.play();
    await off.scene('s2');
    expect(off.page().news!.what).toBe('off');
  });

  it('couldn’t be saved where the film can’t be looked at, which isn’t saving being off', async () => {
    quietly();
    const kept = await placeIn();
    vi.spyOn(globalThis.crypto.subtle, 'digest').mockRejectedValue(new Error('no'));
    const { play, scene, page, file, player, done } = start({ kept });
    await play();
    expect(player.calls).toEqual(['play']);
    expect(page().news!.what).toBe('notOpened');
    await scene('s2');
    act(() => page().told.current.ended());
    await done();
    expect([file.kept, file.saves, file.clears]).toEqual([kept, 0, 0]);

    // With no place there, that isn't said.
    const none = start();
    await none.play();
    expect(none.page().news!.what).toBe('notSaved');
  });

  it('is never read, saved or cleared while saving is off, which is said', async () => {
    const { play, scene, page, file, player, done } = start({ off: 'school' });
    await play();
    expect(page().news!.what).toBe('off');
    expect(player.calls).toEqual(['play']);
    await scene('s2');
    act(() => page().told.current.ended());
    await done();
    expect([file.reads, file.saves, file.clears]).toEqual([0, 0, 0]);
  });

  it('doesn’t name the school where its settings can’t be read', async () => {
    const { play, page } = start({ off: 'unread' });
    await play();
    expect(page().news!.what).toBe('offForNow');
    act(() => page().onOk());
    await play();
    expect(page().news!.what).toBeNull();
  });

  it('is cleared by Start again while saving is off, so it doesn’t come back later', async () => {
    const { play, startAgain, page, file, done } = start({ kept: await placeIn(), off: 'unread' });
    await play();
    await startAgain();
    act(() => page().asking!.onStartAgain());
    await done();
    expect([file.kept, file.reads]).toEqual([null, 0]);
  });

  it('is nothing in a film to watch, or one with a single scene', async () => {
    const linear = start({ production: withFilmKind(film(), 'linear') });
    expect(linear.page().startAgain).toBeUndefined();
    expect(linear.page().news).toBeNull();
    const p = film();
    const [first] = p.manifest.runningOrder;
    const one = start({
      production: { ...p, manifest: { ...p.manifest, runningOrder: [first!] } },
      off: 'school',
    });
    await one.play();
    expect(one.page().news).toBeNull();
    expect(one.page().startAgain).toBeDefined();
  });
});

describe('Start again', () => {
  it('pauses and asks first; "Keep playing" goes on', async () => {
    const { play, scene, startAgain, page, player } = start();
    await play();
    await startAgain();
    expect(page().asking).toMatchObject({ kind: 'startAgain', saved: false });
    act(() => page().asking!.onLeave());
    expect(player.calls).toEqual(['play', 'pause', 'play']);
    await scene('s2');
    await startAgain();
    expect(page().asking).toMatchObject({ saved: true });
  });

  it('stays paused after "Keep playing" if it was paused', async () => {
    const { play, startAgain, page, player } = start();
    await play();
    player.pause();
    await startAgain();
    act(() => page().asking!.onLeave());
    expect(player.state.playing).toBe(false);
  });

  it('asks about a saved place, if nothing has been played yet', async () => {
    const { startAgain, page, player } = start({ kept: await placeIn() });
    await startAgain();
    expect(page().asking).toMatchObject({ kind: 'carryOn' });
    expect(player.calls).toEqual([]);
  });

  it('is dropped when the learner moves along the film', async () => {
    const { play, startAgain, page } = start();
    await play();
    await startAgain();
    act(() => page().moved());
    expect(page().asking).toBeNull();
  });
});
