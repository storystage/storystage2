/**
 * Somebody's place in an interactive film they play in the Screening room (workplan 27.2; spec 22,
 * section 3): asked about before the film starts from its beginning, saved as each scene begins,
 * and cleared when they start again or the film gets to its end.
 */
import type { FilmValues } from '@storystage/ast';
import { logProblem } from '@storystage/diagnostics';
import type { Progress, PupilFolder } from '@storystage/host';
import { isInteractive, type Production, type SceneId } from '@storystage/production';
import { filmPlaces } from '@storystage/progress';
import type { PlaceToPlay, ScreeningPlayer } from '@storystage/screening';
import type { PlaceKeptIn, PlaceNews } from '@storystage/ui';
import type { Micros } from '@storystage/story-api';
import { useEffect, useMemo, useRef, useState } from 'react';

/** Where the open film's place is kept, held by the App for as long as the film is open. */
export interface PlaceKeeper {
  readonly keptIn: PlaceKeptIn;
  /** Why places aren't saved: the school said so, or its settings can't be read. */
  readonly off: 'school' | 'unread' | null;
  read(): Promise<Progress | null>;
  /** `false` if saving is off, or the film isn't kept itself. */
  save(place: Progress): Promise<boolean>;
  clear(): Promise<void>;
  /**
   * Whether the film is in My films, for a place to be beside. One opened from a file isn't, until
   * it's changed or saved.
   */
  filmKept(): boolean;
  /** Puts the film in My films; `false` if that fails. `null` for one that can't be changed. */
  readonly keepFilm: (() => Promise<boolean>) | null;
  /** What the learner has pressed OK to, so it isn't said again while the film is open. */
  readonly known: Set<PlaceNews>;
}

type Folder = Pick<PupilFolder, 'progress' | 'saveProgress' | 'clearProgress'>;

/** `key` gives the film's own in `folder`, or `null` until it's been saved there. */
export function placeKeeper(
  folder: Folder,
  key: () => string | null,
  { keptIn, off, keepFilm }: Pick<PlaceKeeper, 'keptIn' | 'off' | 'keepFilm'>,
): PlaceKeeper {
  return {
    keptIn,
    off,
    keepFilm,
    filmKept: () => key() !== null,
    async read() {
      const film = key();
      return film === null ? null : folder.progress(film);
    },
    async save(place) {
      const film = key();
      return film !== null && folder.saveProgress(film, place);
    },
    async clear() {
      const film = key();
      if (film !== null) await folder.clearProgress(film);
    },
    known: new Set(),
  };
}

type Asking = { readonly player: ScreeningPlayer; readonly n: number } & (
  | { readonly kind: 'carryOn'; readonly place: PlaceToPlay }
  | { readonly kind: 'startAgain'; readonly saved: boolean; readonly going: boolean }
);

export interface SavedPlaceOptions {
  readonly production: Production;
  /** Without one, nothing is asked or saved. */
  readonly keeper: PlaceKeeper | undefined;
  /** Whether the film is in sight. */
  readonly active: boolean;
  /** The film as it is now, once there's a stage. */
  player(): ScreeningPlayer | null;
  /** Lets the audio start, in the press itself: what comes next waits for the device. */
  wake(): void;
}

/** One film's place: what the page asks and says about it, and what its buttons do. */
export function useSavedPlace({ production, keeper, active, player, wake }: SavedPlaceOptions) {
  const interactive = isInteractive(production);
  const { program, scenes, manifest } = production;
  // One scene has nowhere to carry on from.
  const saves = interactive && manifest.runningOrder.length > 1 ? keeper : undefined;
  const on = saves !== undefined && saves.off === null;
  const places = useMemo(
    () =>
      on
        ? filmPlaces({ program, scenes, manifest }).catch((e: unknown) => {
            logProblem('The film could not be looked at for saving places.', e);
            return null;
          })
        : null,
    [on, program, scenes, manifest],
  );
  const [asking, setAsking] = useState<Asking | null>(null);
  const [news, setNews] = useState<PlaceNews | null>(null);
  /** Goes up with each press, so an answer from the device for an earlier one is dropped. */
  const press = useRef(0);
  /** The Play that's waiting for the device to give the place, and whether the film was moved. */
  const waiting = useRef<{ moved: boolean } | null>(null);
  // Out of sight, a Play that's still waiting is dropped, as one that's playing is paused.
  useEffect(() => {
    if (active) return;
    press.current++;
    waiting.current = null;
  }, [active]);
  /** Reads, saves and clears, one after another. */
  const work = useRef<Promise<unknown>>(Promise.resolve());
  const saidNotSaved = useRef(false);
  /**
   * This play neither saves nor clears: there may be a place that nobody was asked about, because
   * it couldn't be read, or the film couldn't be looked at.
   */
  const leave = useRef(false);
  /** There's a place to carry on from, as far as this page knows. */
  const placeSaved = useRef(false);
  /** The place reached in a film that isn't in My films, for if it's put there. */
  const unkept = useRef<Progress | null>(null);

  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const done = work.current.then(job);
    work.current = done.catch(() => undefined);
    return done;
  };
  const say = (what: PlaceNews) => {
    if (saves && !saves.known.has(what)) setNews(what);
  };
  /** Once in each play. */
  const notSaved = () => {
    if (saidNotSaved.current) return;
    saidNotSaved.current = true;
    say('notSaved');
  };
  /** The film is about to play from its beginning, or from the place saved. */
  const begins = () => {
    saidNotSaved.current = false;
    leave.current = false;
    setNews((now) => (now === 'notSaved' || now === 'notOpened' ? null : now));
  };
  const read = () =>
    inTurn(() => saves!.read()).catch((e: unknown) => {
      logProblem('A saved place could not be read.', e);
      return 'failed' as const;
    });
  const clear = () => {
    // It isn't remembered any more, and there's none to keep.
    unkept.current = null;
    placeSaved.current = false;
    setNews((now) => (now === 'saved' || now === 'notKept' ? null : now));
    if (saves)
      void inTurn(() => saves.clear()).catch((e: unknown) =>
        logProblem('A saved place could not be cleared.', e),
      );
  };

  const play = async (from?: Micros): Promise<void> => {
    const film = player();
    if (!film) return;
    const mine = ++press.current;
    // Play, with "start again?" on the picture, is "Keep playing".
    if (asking?.kind === 'startAgain') setAsking(null);
    if (!saves || !film.playsFromStart(from)) return film.play(from);
    begins();
    if (!on) {
      say(saves.off === 'school' ? 'off' : 'offForNow');
      return film.play(from);
    }
    wake();
    const held = { moved: false };
    waiting.current = held;
    const kept = await places;
    const found = await read();
    if (waiting.current === held) waiting.current = null;
    if (mine !== press.current || player() !== film) return;
    // Moved along the bar meanwhile: it plays from there, which asks only if that's the start.
    if (held.moved) return play();
    if (!kept || found === 'failed') {
      leave.current = true;
      // Without a place there, it's only that none can be saved.
      if (found === null) notSaved();
      else say('notOpened');
    } else {
      const place = found && kept.read(found);
      if (place && place !== 'changed') {
        placeSaved.current = true;
        // The question says that there's a place.
        setNews((now) => (now === 'saved' ? null : now));
        return setAsking({ kind: 'carryOn', place, player: film, n: mine });
      }
      if (place === 'changed') {
        clear();
        say('changed');
      }
    }
    await film.play(from);
  };

  const startAgain = async (): Promise<void> => {
    const film = player();
    if (!film) return;
    // Nothing has been played, so it's Play, which asks about a saved place itself.
    if (film.playsFromStart()) return play();
    const mine = ++press.current;
    waiting.current = null;
    const going = film.state.playing || film.state.starting !== null;
    film.pause();
    // One that can't be read may be there, and would be cleared.
    const saved = on && (await read()) !== null;
    if (mine === press.current && player() === film)
      setAsking({ kind: 'startAgain', saved, going, player: film, n: mine });
  };

  /** Somebody chose this, so it clears with saving off too: a place mustn't come back later. */
  const fromTheStart = () => {
    clear();
    setAsking(null);
    begins();
    void player()?.play(0);
  };

  // What the player says as somebody plays, for the film as it is now.
  const own = {
    scene: (scene: SceneId, variables: FilmValues) => {
      if (!on || leave.current) return;
      void inTurn(async () => {
        const place = (await places)?.place(scene, variables);
        if (!place) return;
        if (!saves.filmKept()) {
          unkept.current = place;
          if (saves.keepFilm) say('notKept');
        } else if (await saves.save(place)) {
          placeSaved.current = true;
          say('saved');
        }
      }).catch((e: unknown) => {
        logProblem('A place could not be saved.', e);
        notSaved();
      });
    },
    ended: () => {
      if (on && !leave.current) clear();
    },
    placeIsSaved: () => on && placeSaved.current,
    savesPlaces: () => on && !leave.current,
  };
  const told = useRef(own);
  useEffect(() => {
    told.current = own;
  });

  return {
    play,
    /** Undefined where nobody plays the film themself. */
    startAgain: interactive ? () => void startAgain() : undefined,
    /** Moving along the film answers nothing, and nothing more is asked. Play still plays. */
    moved: () => {
      if (waiting.current) waiting.current.moved = true;
      else press.current++;
      setAsking(null);
    },
    told,
    /** The question on the picture, for the film as it is now. */
    asking:
      asking &&
      ({
        ...asking,
        onStartAgain: fromTheStart,
        onLeave: () => {
          setAsking(null);
          if (asking.kind === 'startAgain' && asking.going) void asking.player.play();
        },
        onCarryOn: () => {
          setAsking(null);
          begins();
          if (asking.kind === 'carryOn') void asking.player.playFrom(asking.place);
        },
      } as const),
    news: saves ? { what: news, keptIn: saves.keptIn } : null,
    onOk: () => {
      // The others are about one play.
      if (news === 'saved' || news === 'off' || news === 'offForNow' || news === 'notKept')
        saves?.known.add(news);
      setNews(null);
    },
    /** Puts the film in My films, with the place reached. The studio says it if that fails. */
    onKeep: () => {
      if (!saves?.keepFilm) return;
      const { keepFilm } = saves;
      void inTurn(async () => {
        if (!(await keepFilm())) return;
        const place = unkept.current;
        if (place && (await saves.save(place))) {
          placeSaved.current = true;
          say('saved');
        }
      }).catch((e: unknown) => {
        logProblem('A place could not be saved.', e);
        notSaved();
      });
    },
  };
}
