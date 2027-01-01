/**
 * The Screening tab (spec 08 section 2, S2; mounted here for S5): the rough cut on the tab's own
 * stage. The tab makes its stage when it opens and disposes of it when the learner leaves, as
 * Rehearse does with the Production stage's (S2 and S5, 8 Nov). The controller measures the film
 * on a hidden stage it makes only for that, then plays it live; every runtime worker ends with
 * the tab.
 */
import { logProblem } from '@storystage/diagnostics';
import type { NodeId } from '@storystage/ast';
import {
  RESOLUTIONS,
  canMake4K,
  canMakeSound,
  distributionProblems,
  exportFilm,
  hasSound,
  longestFilm,
  usedModels,
  type ExportFilmOptions,
  type ExportProgress,
  type FilmExport,
  type FilmMade,
  type FilmVoices,
} from '@storystage/export';
import { startRuntimeWorker, type RuntimeWorker, type Timeline } from '@storystage/playback';
import { FILE_LIMIT, type HostInterface } from '@storystage/host';
import {
  CheckPanel,
  Compare,
  CreditsPanel,
  ExportDialog,
  ExportJob,
  NO_CREDITS,
  RetakeNotes,
  RoughCut,
  ScreeningPlayer,
  ScreeningSpeech,
  currentFrame,
  filmFlags,
  filmSoundFiles,
  framesInOrder,
  sceneAt,
  segments,
  frameStart,
  stillMoment,
  stillPlace,
  type StillState,
  type ExportChoices,
  type DecodeSound,
  type ExportRun,
  type Place as ScreeningPlace,
  type ScreeningState,
  type SoundSource,
} from '@storystage/screening';
import '@storystage/screening/styles.css';
import { LiveSounds } from '@storystage/sound';
import {
  Button,
  CarryOnQuestion,
  NeutralNote,
  PlaceLine,
  QuestionBox,
  Score,
  StartAgainQuestion,
} from '@storystage/ui';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  filmHasKeys,
  playedProgram,
  sceneVaries,
  viewerActs,
  type FrameId,
  type Production,
  type SceneId,
} from '@storystage/production';
import { frameDrawer } from '../storyboard/FramePicture.tsx';
import { useCheckRun } from '../check/useCheckRun.ts';
import type { OnPlayed } from '../lengths/sceneLengths.ts';
import { LostPicture } from '../stage/LostPicture.tsx';
import type { Stage } from '@storystage/stage';
import { makeStage, hiddenCanvas, type ShownStage, type StageMaker } from '../stage/makeStage.ts';
import type { AppModelSource, ModelSourceHandle } from '../stage/useModelSource.ts';
import { useShownStage } from '../stage/useShownStage.ts';
import { decodeForExport } from './decodeSound.ts';
import type { ExportSlot } from './exportSlot.ts';
import { HistoryButtons, useHistory } from '../history.tsx';
import { screenSignals } from '../learn/signals.ts';
import { MoveBadges } from '../moving/MoveBadges.tsx';
import { MoveStrip, NOT_SHOWN } from '../moving/MoveStrip.tsx';
import { isDrag } from '../moving/stageMoves.ts';
import { useAskWho } from '../lesson/askWho.ts';
import { words } from '../strings.ts';
import { choosePlace, whyStopped, type ChosenPlace } from './filmPlace.ts';
import { saveFilm } from './saveFilm.ts';
import { fewPictures } from './fewPictures.ts';
import { useFilmCredits } from './useFilmCredits.ts';
import { useSavedPlace, type PlaceKeeper } from './useSavedPlace.ts';
import type { StudioSoundOut } from '../sound/rehearseSounds.ts';
import { SceneKeyButtons } from '../keys/SceneKeyButtons.tsx';
import type { Place } from '../storyboard/place.ts';
import type { Studio } from '../studio.ts';
import { inTauri, inWindowsApp, whichComputer } from '../startHost.ts';
import { useViewerKeys } from '../viewerKeys.ts';

/** Every run of a film plays the same way (WP6.5). */
const SEED = 1;

export interface ScreeningTabProps {
  readonly studio: Studio;
  readonly host: HostInterface;
  /** The App's one model source, for every stage (`useModelSource`). */
  readonly models: ModelSourceHandle & Pick<AppModelSource, 'hold'>;
  /**
   * Where the App keeps the running export, so it goes on when the learner changes tab (Keep
   * working); the App stops it when the studio closes.
   */
  readonly exports: ExportSlot<ExportJob>;
  /**
   * Whether Export film is open, when the App holds it (S5's header takes the learner here with
   * it open). Without it, the tab holds it.
   */
  readonly exportOpen?: boolean;
  onExportOpenChange?(open: boolean): void;
  onPlaceChange(place: Place): void;
  /** Told each scene as the film is measured or checked, for how long it is now (0097). */
  onPlayed?: OnPlayed;
  /**
   * False while the tab is out of sight under Learn or Settings: play pauses and the stage stops
   * drawing, without being disposed. Default true.
   */
  readonly active?: boolean;
  /** Fix on the Production stage: the App changes tab and puts the place there. */
  onOpenProductionStage(node: NodeId, place: Place | null): void;
  /**
   * The studio's voices for speak lines (spec 08 section 4), from the line cache Rehearse plays
   * from, so an exported film sounds as Rehearse does. Without them, speak lines are silent in
   * the export, with their captions, and the dialog says so.
   */
  readonly voices?: FilmVoices;
  /**
   * The browser version's offer to download the voices (`VoicesDownload`), as the Production stage
   * shows it: in the Screening room and in Export film, so a film isn't exported with its speak
   * lines silent without the learner being told why.
   */
  readonly voicesOffer?: ReactNode;
  /**
   * The film's imported sound files (the App's `FilmSounds`), for the export's Sound FX and music
   * (decision 0076). Without them, both are silent in the export, and the dialog counts them.
   */
  readonly sounds?: SoundSource;
  /**
   * The studio's one audio output (the App's, which Rehearse plays through too), for the rough
   * cut's music and sounds as the export mixes them (decision 0076). Without it, they're silent.
   */
  readonly soundOut?: StudioSoundOut;
  /**
   * The film's own models, whose licence **Where the models came from…** can change, so an export
   * that's refused for one says where (#1292). Without them, as for a read-only film, it doesn't.
   */
  readonly settableModels?: ReadonlySet<string>;
  /** Where somebody's place in this film is kept (spec 22, section 3). Without it, none is. */
  readonly savedPlace?: PlaceKeeper;
  /** Saves the film now, and says whether it's saved: for the words when no picture can be shown. */
  readonly saveNow?: () => Promise<boolean>;
  /** For tests: how a sound file is decoded. Default: the browser's, at 48 kHz. */
  readonly decodeSound?: DecodeSound;
  /** For tests: how stages and runtime workers are made, and Backstage fetched. */
  readonly makeStage?: StageMaker;
  readonly startWorker?: () => RuntimeWorker;
  /** For tests: how an exported film is saved, and how it's encoded. */
  readonly saveFilm?: (film: FilmExport) => Promise<void>;
  readonly exportOptions?: Pick<Parameters<typeof exportFilm>[0], 'backend' | 'compositor'>;
  /** For tests: as in the Windows app, whether this computer can make a film in 4K. */
  readonly canMake4K?: () => Promise<boolean>;
}

/** A measured film, and where it was, while its picture is lost. */
interface Kept {
  readonly film: Production;
  readonly shelf: ModelSourceHandle['shelf'];
  readonly timeline: Timeline;
  readonly time: number;
  /** It was part-way through, and begins again: the viewer's answers and score went with it. */
  readonly restarts: boolean;
}

/** Without the App's save, nothing says that the film is saved. */
const NOT_SAVED = async () => false;

const NOT_YET: ScreeningState = {
  timeline: null,
  time: 0,
  playing: false,
  starting: null,
  showing: null,
  waiting: false,
  changed: false,
  question: null,
  shown: [],
  error: null,
  captions: [],
};

/**
 * The rough cut's music and sounds, from its measured film: each scene's length is measured, for
 * a cue carried in from before the scene played from. A shelf sound's file is the shelf's.
 */
function measuredSounds(
  p: Production,
  timeline: Timeline,
  out: NonNullable<ReturnType<StudioSoundOut['get']>>,
  files: SoundSource,
): LiveSounds {
  const lengths = new Map(timeline.scenes.map((s) => [s.scene, s.length / 1_000_000]));
  const waits = new Set(
    timeline.scenes.filter((s) => s.waits || sceneVaries(p, s.scene)).map((s) => s.scene),
  );
  return new LiveSounds({
    out,
    production: p,
    lengthOf: (scene) => lengths.get(scene) ?? 0,
    // A film that waits for the viewer plays live, so its music fades out by this; a scene that
    // waits, asks or goes by chance has no length to fade by.
    runLength: (scene) => (waits.has(scene) ? null : (lengths.get(scene) ?? null)),
    // Without a scene that waits, the film plays as it was measured, so its blocks' sounds are known.
    ...(waits.size > 0
      ? {}
      : {
          blocks: (timeline.sounds ?? []).map((s) => ({
            sound: s.sound,
            start: s.start / 1_000_000,
            end: (s.start + s.duration) / 1_000_000,
          })),
        }),
    bytes: (sound) => {
      const clip = p.manifest.sounds?.find((c) => c.id === sound);
      return clip ? files.bytes(clip) : (files.shelf?.(sound) ?? null);
    },
  });
}

/**
 * Holds the controller for the film as it is now, for `useSyncExternalStore`: each change to the
 * film gets a new one, and the screen follows whichever is current.
 */
function controllerSlot() {
  let player: ScreeningPlayer | null = null;
  let unhook = () => {};
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of listeners) l();
  };
  return {
    get: () => player,
    set(next: ScreeningPlayer | null) {
      unhook();
      player = next;
      unhook = next ? next.subscribe(notify) : () => {};
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    state: () => player?.state ?? NOT_YET,
  };
}

export function ScreeningTab(props: ScreeningTabProps) {
  const { studio, host } = props;
  const production = studio.production;
  const make = props.makeStage ?? makeStage;
  const startWorker = props.startWorker ?? startRuntimeWorker;
  const { models, exports } = props;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [slot] = useState(controllerSlot);
  // The film as it is now, for the music and sounds made on Play (a sound's trim, say).
  const latest = useRef(production);
  useEffect(() => {
    latest.current = production;
  }, [production]);
  // Compare (11.2): the frame chosen with its arrows, and the still drawn last, with its frame.
  const [chosen, setChosen] = useState<FrameId | null>(null);
  const [drawnStill, setStill] = useState<{ frame: FrameId; still: StillState } | null>(null);
  // The player whose first frame is on the stage, so there's something to take a still of.
  const [ready, setReady] = useState<ScreeningPlayer | null>(null);

  // The parts of the film that change what plays: the program as the film plays it (a linear one
  // without its clicks and keys), the scenes' set-ups, the running order, and the script (the
  // captions). A retake note or a storyboard frame doesn't, so typing a note never measures the
  // film again.
  const played = playedProgram(production);
  const playable = useMemo(
    () => production,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [played, production.scenes, production.manifest.runningOrder, production.script],
  );

  // Where the film was when the device's graphics went, for the new stage to go back to.
  const [kept, setKept] = useState<Kept | null>(null);
  const keptNow = useRef(kept);
  useEffect(() => {
    keptNow.current = kept;
  });
  /** To Play, or where that can't be reached, as in full screen, to the picture. */
  const focusHome = useCallback(() => {
    const picture = canvasRef.current;
    const player = picture?.closest('.sr-player');
    const full = document.fullscreenElement === player || player?.hasAttribute('data-filled');
    const play = player
      ?.closest('.sr-rough-cut')
      ?.querySelector<HTMLElement>('.sr-controls button');
    (full ? picture?.querySelector('canvas') : play)?.focus();
  }, []);
  const savedPlace = useSavedPlace({
    production,
    keeper: props.savedPlace,
    active: props.active ?? true,
    player: slot.get,
    wake: () => props.soundOut?.get()?.wake(),
  });
  const { told } = savedPlace;

  // The tab's own stage: made when it opens, disposed when the learner leaves.
  const picture = useShownStage({
    host: canvasRef,
    make,
    models,
    onLost: () => {
      const player = slot.get();
      if (!player) return false;
      const { timeline, time, playing, starting } = player.state;
      player.pause();
      // Compare's still would take the film back to a frame it has moved on from.
      if (movedSince.current) setChosen(null);
      // A film the viewer changes begins again: a jump along it doesn't know this viewer's answers.
      // So does a play that saves its places, as one that goes on from a jump saves no more: Play
      // asks whether to carry on.
      const begins =
        timeline !== null &&
        (player.isLive(timeline) || (player.playIsOwn && told.current.savesPlaces()));
      if (timeline)
        setKept((k) =>
          // Lost again before it showed: the place it was going to.
          k?.film === playable && k.shelf === models.shelf
            ? k
            : {
                film: playable,
                shelf: models.shelf,
                timeline,
                time: begins ? 0 : time,
                restarts: begins && time > 0,
              },
        );
      return playing || starting !== null;
    },
    save: props.saveNow ?? NOT_SAVED,
    focusHome,
  });
  const { stage, trouble } = picture;
  const noPicture = trouble !== null && trouble.kind !== 'never';
  // The film as it was measured before the graphics went, until a new stage shows it again.
  const goingBack = kept?.film === playable && kept.shelf === models.shelf ? kept : null;

  // The film's sound files: its imported ones (the App's), and the shelf's, read when played.
  const soundSource: SoundSource = {
    bytes: (clip) => props.sounds?.bytes(clip) ?? null,
    shelf: (id) => models.shelfBytes(id),
  };

  const onPlayed = useRef(props.onPlayed);
  useEffect(() => {
    onPlayed.current = props.onPlayed;
  });

  const stillFailed = (e: unknown) => {
    // The note over the picture says it.
    if (e instanceof Error && e.name === 'GraphicsLost') return;
    logProblem('The Screening tab could not draw a still.', e);
    setProblem(words.t('screening.notReady'));
  };

  // A controller for each version of the film: measured again after a change, or when the
  // shelf opens, so a shelf sound is timed (spec 17 section 2b).
  const active = props.active ?? true;
  // Whether the stage draws: not out of sight, nor while the film runs ahead to a moment.
  const seen = useRef(active);
  const held = useRef(false);
  const drawOrNot = (on: ShownStage) => {
    if (seen.current && !held.current) on.startLive?.();
    else on.stopLive?.();
  };
  useEffect(() => {
    if (!stage) return;
    // A film changed part-way through a jump left the stage held. It's let go here, not as that
    // film goes: the stage may be going with it.
    drawOrNot(stage);
    let holds = 0;
    const hold = (on: boolean) => {
      if (stop.signal.aborted) return;
      holds += on ? 1 : -1;
      if (held.current === holds > 0) return;
      held.current = holds > 0;
      drawOrNot(stage);
    };
    const next = new ScreeningPlayer({
      hold,
      production: playable,
      stage,
      shelf: models.shelf,
      measureStage: () => make(hiddenCanvas(), { hidden: true, models: models.source }),
      startWorker,
      seed: SEED,
      // Made on the first Play, in the press, so no audio starts before it.
      wake: () => props.soundOut?.get()?.wake(),
      pictures: () => fewPictures(),
      sounds: (timeline) => {
        const out = props.soundOut?.get();
        return out ? measuredSounds(latest.current, timeline, out, soundSource) : null;
      },
      own: {
        scene: (scene, variables) => told.current.scene(scene, variables),
        ended: () => told.current.ended(),
      },
      // Its speak lines, in the voices the export uses (the owner's choice of 29 Nov 2026).
      speech: (timeline) => {
        const out = props.soundOut?.get();
        const voices = props.voices;
        return out && voices ? new ScreeningSpeech({ out, voices, lines: timeline.lines }) : null;
      },
    });
    const stop = new AbortController();
    slot.set(next);
    const was = keptNow.current;
    const from = was?.film === playable && was.shelf === models.shelf ? was : null;
    void models
      .prepare(usedModels(playable))
      // Lost and back again, the film is as it was measured: measuring would take more graphics.
      .then(() => (from ? next.measured(from.timeline) : next.prepare(stop.signal)))
      // A measure that worked clears what an earlier one said.
      .then(async (timeline) => {
        if (!timeline) return;
        setProblem(null);
        // How long each scene is now. In a film that stopped short, a scene may only seem to end. In
        // one that goes on, every scene but the last did.
        const { kind } = timeline.end;
        if (!from && (kind === 'ended' || kind === 'goesOn'))
          for (const scene of kind === 'ended' ? timeline.scenes : timeline.scenes.slice(0, -1))
            onPlayed.current?.({ film: playable, scene, blocks: timeline.blocks });
        // The first frame shows at once, not a black picture until Play; Compare starts on it.
        // After a loss, it's where the film was, or where the learner has chosen since.
        const place = () => (from ? (keptNow.current?.time ?? from.time) : 0);
        let at: number;
        do await next.seek((at = place()));
        while (!stop.signal.aborted && place() !== at);
        if (stop.signal.aborted) return;
        // It was measured to its end, so what stops it now is the new stage.
        if (from?.timeline.end.kind === 'ended' && next.state.error)
          throw new Error('The film stopped on the new stage.');
        setReady(next);
        // With a place saved, Play asks whether to carry on from there, so nothing's said here.
        const restarts =
          at === 0 && from !== null && !!keptNow.current?.restarts && !told.current.placeIsSaved();
        setKept(null);
        picture.shown(restarts);
      })
      .catch((e: unknown) => {
        // The learner left, or changed the film, part-way: nothing is wrong (S6's find).
        if (stop.signal.aborted) return;
        logProblem('The Screening tab could not measure the film.', e);
        setProblem(words.t('screening.notReady'));
        picture.notShown();
      });
    let frame = 0;
    const tick = () => {
      void next.tick();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      stop.abort();
      cancelAnimationFrame(frame);
      held.current = false;
      if (slot.get() === next) slot.set(null);
      setReady(null);
      setStill(null);
      next.dispose();
    };
    // `make`, `startWorker` and the model source last as long as the tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, playable, models.shelf]);

  // Out of sight: pause, and stop drawing until the tab shows again.
  useEffect(() => {
    if (!stage) return;
    seen.current = active;
    if (!active) slot.get()?.pause();
    drawOrNot(stage);
    // `drawOrNot` reads only refs.
  }, [active, stage, slot]);

  const live = useSyncExternalStore(slot.subscribe, slot.state);
  // While there's no picture, the bar and the running order stay as they were.
  const state = useMemo(
    () => (goingBack ? { ...NOT_YET, timeline: goingBack.timeline, time: goingBack.time } : live),
    [goingBack, live],
  );

  useViewerKeys({
    host: canvasRef,
    production,
    scene: state.showing?.scene ?? null,
    playing: state.playing,
  });

  // Never one about a film that has changed since, whose player has gone.
  const asking = savedPlace.asking?.player === slot.get() ? savedPlace.asking : null;

  const hasKeys = useMemo(() => filmHasKeys(production), [production]);
  // Moving things as the film plays (spec 23): a new strip for each run: the first Play, and any
  // from the start or after the end. A jump along the bar is still the same run.
  const moves = useMemo(
    () => playable.scenes.some((s) => viewerActs(playable.program, playable, s.id).moves),
    [playable],
  );
  const [moveShown, setMoveShown] = useState(NOT_SHOWN);
  const [run, setRun] = useState(0);
  /** Carry on, and Start again, play the film anew without the Play button. */
  const newRun = (then: () => void) => () => {
    setRun((n) => n + 1);
    then();
  };
  const ended = !state.playing && state.timeline !== null && state.time >= state.timeline.length;
  const playingScene =
    state.showing?.scene ??
    (state.timeline ? sceneAt(segments(production, state.timeline), state.time)?.scene : null) ??
    null;

  // The scene has come to wait for its viewer; and for Learn's fifth film, they've clicked it.
  // Paused, a click does nothing in the film, so it isn't an answer.
  const waitingIn = state.playing && state.waiting ? (state.showing?.scene ?? null) : null;
  useEffect(() => {
    if (waitingIn === null) return;
    screenSignals.waited(waitingIn);
    const host = canvasRef.current;
    // The note that says so, which a short window has below its edge.
    const note = host?.closest('.sr-rough-cut')?.querySelector('.sr-bar ~ [role="status"]');
    note?.scrollIntoView?.({ block: 'nearest' });
    if (!host) return;
    // Letting go of something dragged isn't a click, though the browser says it is.
    const drag = isDrag(host, () => stage?.viewer.held() != null);
    const clicked = () => {
      if (!drag.was()) screenSignals.answered(waitingIn);
    };
    host.addEventListener('click', clicked, true);
    return () => {
      drag.stop();
      host.removeEventListener('click', clicked, true);
    };
  }, [waitingIn, stage]);

  // Playing, or on its way to: what Pause stops, and what gives nothing else the film's worker.
  const going = state.playing || state.starting !== null;

  // Compare (11.2): the frame chosen with its arrows, or else the frame playing now.
  const drawFrame = useMemo(() => frameDrawer(production), [production]);
  const picked = chosen && production.frames.some((f) => f.id === chosen) ? chosen : null;
  const shownFrame =
    picked ??
    (state.showing
      ? state.showing.frame?.id
      : state.timeline
        ? currentFrame(production, state.timeline, state.time)?.id
        : null) ??
    framesInOrder(production)[0]?.id ??
    null;
  // Whether the learner has moved along the film since choosing the frame.
  const movedSince = useRef(false);
  // Whether it was chosen by its still's button: Compare then follows the film once it moves.
  const byButton = useRef(false);
  const showFrame = (id: FrameId) => {
    setChosen(id);
    movedSince.current = false;
    byButton.current = false;
    // A still moves the film to its frame, so the film stops there rather than jumping on.
    if (going) slot.get()?.pause();
  };
  // The chosen frame's still, once the film is ready: chosen before then, or before the film
  // changed, it's drawn when the new one is (S5's find). A slower answer for an earlier frame is
  // dropped, so the still always belongs to the sketch beside it (S5's review).
  useEffect(() => {
    if (!ready || picked === null) return;
    const stop = new AbortController();
    stillFor(ready, latest.current, picked).then(
      (still) => !stop.signal.aborted && setStill({ frame: picked, still }),
      // The learner left, or changed the film, part-way: a still being read back then fails, and
      // nothing is wrong (S6's find).
      (e: unknown) => !stop.signal.aborted && stillFailed(e),
    );
    return () => stop.abort();
  }, [ready, picked]);
  // With no frame chosen, Compare follows the film, which has passed this frame's moment or not.
  // It never opens a second stage for a still: that took too much memory (S1's decision).
  const following = picked === null && ready !== null;
  const frameShown = production.frames.find((f) => f.id === shownFrame);
  const place =
    following && frameShown && state.timeline
      ? stillPlace(production, state.timeline, state, frameShown)
      : null;
  // Only ever the shown frame's own still, never an earlier one beside its sketch.
  const drawn = drawnStill?.frame === shownFrame ? drawnStill.still : null;
  // Never one of another moment: a frame's still is of its end, wherever the film goes next, and
  // a changed scene's is of the film as it is now.
  const fits =
    following &&
    place !== null &&
    drawn?.kind === 'ready' &&
    (place === 'changed'
      ? drawn.now
      : !drawn.now && drawn.at === stillMoment(production, state.timeline!, frameShown!));
  const drawnAlready = useRef(fits);
  useEffect(() => {
    drawnAlready.current = fits;
  });
  const stoppedAt = state.playing ? null : state.time;
  useEffect(() => {
    if (stoppedAt === null || shownFrame === null) return;
    if (place !== 'changed' && (place !== 'passed' || drawnAlready.current)) return;
    let stopped = false;
    const draw = () =>
      stillHere(ready!, latest.current, shownFrame).then(
        (still) => !stopped && setStill({ frame: shownFrame, still }),
        (e: unknown) => !stopped && stillFailed(e),
      );
    // Not for every step while the learner moves along the film: that would slow the film itself.
    const rested = setTimeout(() => void draw(), STILL_AFTER_MS);
    return () => {
      clearTimeout(rested);
      stopped = true;
    };
  }, [place, ready, stoppedAt, shownFrame]);
  const still: StillState = !following
    ? (drawn ?? { kind: ready ? 'drawing' : 'none' })
    : fits && !(place === 'changed' && state.playing)
      ? drawn
      : place === 'never'
        ? { kind: 'notPlayed' }
        : place === null
          ? { kind: 'none' }
          : place === 'ahead' || state.playing
            ? { kind: 'offer' }
            : { kind: 'drawing' };
  const showStill = () => {
    // Where the film has been past the moment, or a click has changed the scene, stopping is all
    // it takes: Play then goes on from there.
    if (place !== 'ahead' || !shownFrame) return slot.get()?.pause();
    showFrame(shownFrame);
    byButton.current = true;
  };
  // Retake notes: for the frame compared, or the scene playing.
  const notesScene =
    production.frames.find((f) => f.id === shownFrame)?.scene ??
    (state.timeline ? sceneAt(segments(production, state.timeline), state.time)?.scene : null) ??
    production.manifest.runningOrder[0]?.scene ??
    null;
  const writeNotes = (scene: SceneId, notes: string) => {
    const n = production.manifest.runningOrder.findIndex((r) => r.scene === scene) + 1;
    if (n === 0) return; // Not in the running order: no "scene 0".
    const next: Production = {
      ...production,
      storyboard: {
        ...production.storyboard,
        cards: production.storyboard.cards.map((c) =>
          c.id === scene ? { ...c, retakeNotes: notes } : c,
        ),
      },
    };
    studio.commit(words.t('screening.notesStep', { n }), next, `retake:${scene}`);
  };

  // Export film: one job for the tab's life, so Keep working can close the dialog while it goes
  // on. Each run makes its own hidden stage and lets it go at the end. Leaving the tab stops it.
  const save = props.saveFilm ?? ((film: FilmExport) => saveFilm(host, film));
  // Without the host's own save (Firefox and Safari, iPad for now), the film is saved by a
  // download, which a browser allows only straight after a click: the film waits for Save it.
  const saveOnClick = !props.saveFilm && !host.picker.saveFilm;
  // The export the App keeps: one started here earlier, or a new one.
  const [job] = useState(() => exports.get() ?? new ExportJob({ save, saveOnClick }));
  // Kept in the App's slot after rendering: keeping it tells the App, which mustn't change while
  // this tab renders (S5, 3 Dec).
  useEffect(() => {
    if (exports.get() !== job) exports.put(job);
  }, [exports, job]);
  // Where the host can write a film as it's made, the learner chooses the place first, and the film
  // can be longer (11.11).
  const toDisk = !props.saveFilm && host.picker.startFilm !== undefined;
  const device = { toDisk, computer: whichComputer() };
  /** The film's own files, held from the press: an export goes on when another film is opened. */
  const holdFilm = () => {
    const held = models.hold();
    const clips = new Map(
      (production.manifest.sounds ?? []).map((clip) => [clip.id, soundSource.bytes(clip)]),
    );
    return { ...held, clip: (id: string) => clips.get(id) ?? null };
  };
  /** The film as the learner asked for it: these choices, and what's `held`, let go as it ends. */
  const exporting =
    <Film,>(
      chosen: ExportChoices,
      held: ReturnType<typeof holdFilm>,
      film: (options: Omit<ExportFilmOptions, 'file'>) => Promise<Film>,
    ) =>
    async (signal: AbortSignal, onProgress: (progress: ExportProgress) => void): Promise<Film> => {
      let hidden: Stage | null = null;
      try {
        await held.prepare(usedModels(production));
        hidden = await make(hiddenCanvas(RESOLUTIONS[chosen.resolution]), {
          hidden: true,
          models: held.source,
        });
        return await film({
          production,
          find: held.item,
          ...(props.settableModels ? { settableModels: props.settableModels } : {}),
          stage: hidden,
          startWorker,
          seed: SEED,
          ...chosen,
          signal,
          onProgress,
          ...(props.voices ? { voices: props.voices } : {}),
          // Its Sound FX and music: the film's imported files and the shelf's.
          shelf: models.shelf,
          sounds: filmSoundFiles(
            production,
            { ...soundSource, bytes: (clip) => held.clip(clip.id) },
            props.decodeSound ?? decodeForExport,
          ),
          limit: longestFilm(device, chosen.resolution),
          ...props.exportOptions,
        });
      } finally {
        hidden?.dispose();
        held.release();
      }
    };
  /** Held in memory until it's made, then saved. */
  const exportRun =
    (chosen: ExportChoices): ExportRun =>
    (signal, onProgress) =>
      exporting(chosen, holdFilm(), (options) =>
        // An app refuses a file over the host's limit; a browser saves any.
        exportFilm({ ...options, ...(host.picker.saveFilm ? { maxBytes: FILE_LIMIT } : {}) }),
      )(signal, onProgress);
  /** Written where the learner chose, as it's made. */
  const exportInto =
    (
      chosen: ExportChoices,
      held: ReturnType<typeof holdFilm>,
      { file }: ChosenPlace,
    ): ExportRun<FilmMade> =>
    async (signal, onProgress) => {
      try {
        const run = exporting(chosen, held, (options) => exportFilm({ ...options, file }));
        return await run(signal, onProgress);
      } catch (e) {
        // The export takes its file away, but not if something failed before it began.
        await file.discard().catch(() => undefined);
        throw whyStopped(e);
      }
    };
  const startExport = (chosen: ExportChoices, seconds: number) => {
    const { picker } = host;
    if (!toDisk || !picker.startFilm) return job.start(exportRun(chosen));
    let held: ReturnType<typeof holdFilm> | null = null;
    // A browser opens its dialog only straight from the press, so nothing is awaited before it.
    job.startIn(
      () => {
        const holding = (held = holdFilm());
        return choosePlace(
          picker as Required<Pick<typeof picker, 'startFilm'>>,
          production.manifest.title,
          { seconds, resolution: chosen.resolution },
        ).then(
          // Given up before the export began, as when the studio closes: nothing else lets it go.
          (place) => ({
            ...place,
            discard: () => {
              holding.release();
              return place.discard();
            },
          }),
          (e: unknown) => {
            holding.release();
            throw e;
          },
        );
      },
      (place) => exportInto(chosen, held ?? holdFilm(), place),
    );
  };
  const exportState = useSyncExternalStore(
    (l) => job.subscribe(l),
    () => job.state,
  );
  /** `playback` says why a film stops once, for a class with the app. */
  const ask = useAskWho();
  const [ownExportOpen, setOwnExportOpen] = useState(false);
  const exportOpen = props.exportOpen ?? ownExportOpen;
  const setExportOpen = (open: boolean) => {
    setOwnExportOpen(open);
    props.onExportOpenChange?.(open);
  };

  // Whether this computer can make 4K, asked once, the first time the dialog opens, and only in the
  // Windows app (0103): anywhere else it stays unknown, and the dialog says nothing of 4K.
  const [fourK, setFourK] = useState<boolean | null>(null);
  const ask4K = exportOpen && fourK === null && (props.canMake4K !== undefined || inWindowsApp());
  useEffect(() => {
    if (!ask4K) return;
    let live = true;
    void (props.canMake4K ?? canMake4K)().then((can) => live && setFourK(can));
    return () => {
      live = false;
    };
    // How it's asked lasts as long as the tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask4K]);

  // Whether this device can put sound into a film, asked once, the first time the dialog opens for
  // a film with some: where it can't, the dialog says so before a long export (spec 08 section 4).
  const [canSound, setCanSound] = useState<boolean | null>(null);
  const { timeline } = state;
  const askSound =
    exportOpen && canSound === null && timeline !== null && hasSound(production, timeline);
  useEffect(() => {
    if (!askSound) return;
    let live = true;
    const backend = props.exportOptions?.backend;
    void canMakeSound(backend ? { backend } : {}).then((can) => live && setCanSound(can));
    return () => {
      live = false;
    };
    // How films are encoded lasts as long as the tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askSound]);

  // Check the whole film (WP11c, spec 08 section 9.1), on the studio's one check run: a hidden
  // stage for the run, results saved with `annotate` (no undo step), and Keep as an undo step.
  const readOnly = studio.readOnly !== null;
  // Undo and Redo (07-ux 6.8), for the credits and the retake notes changed here.
  const [undone, setUndone] = useState('');
  const history = useHistory(studio, setUndone, active);
  const check = useCheckRun({
    studio,
    models,
    makeStage: make,
    startWorker,
    onPlayed: props.onPlayed,
    aside: going,
  });
  const checking = check.running && { done: check.running.done, total: check.running.total };
  const checkFailed = check.failed;
  // Credits (11.8): the learners' own, kept in the film, around the ones the export works out.
  const mandatory = useFilmCredits({
    production,
    timeline: state.timeline,
    failed: problem !== null || trouble?.kind === 'never',
    models,
    voices: props.voices,
    makeStage: make,
    startWorker,
    seed: SEED,
    // Until the first picture is there (one that was lost may never be), and while it's asked
    // whether to carry on or start again: Play comes next.
    busy:
      !active ||
      going ||
      (ready === null && !noPicture) ||
      (asking !== null && !exportOpen) ||
      check.running !== null ||
      exportState.kind === 'running',
    soon: exportOpen,
  });
  // A game measured only part-way is as long as the export will make it, once that's known.
  const exportTimeline =
    state.timeline?.end.kind === 'goesOn' && mandatory.kind === 'ready' && mandatory.film
      ? mandatory.film
      : state.timeline;
  const runFilmCheck = () => check.run({ kind: 'film' });
  const flagged = filmFlags(production);
  const keep = (frame: FrameId, itemId: string, keepIt: boolean) =>
    check.keep(
      frame,
      itemId,
      keepIt,
      flagged.flags.find((f) => f.frame === frame)?.frameNumber ?? '',
    );
  // The dialog covers the film, and a game may never end: playing on, it would hold up the check
  // and the credits.
  useEffect(() => {
    if (exportOpen) slot.get()?.pause();
  }, [exportOpen, slot]);
  // Opening Export film checks the frames not checked since they changed first (section 4), and
  // the dialog lists what it found; the learner can export anyway.
  useEffect(() => {
    if (!exportOpen || flagged.unchecked === 0) return;
    // Started just after the dialog opens, as from a press; once started it runs to its end.
    const start = setTimeout(() => void runFilmCheck());
    return () => clearTimeout(start);
    // Only as the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportOpen]);

  return (
    <div className="sr-tab sr-room">
      <div className="sr-main">
        <div className="sr-tab-bar">
          <Button variant="primary" icon="movie" onPress={() => setExportOpen(true)}>
            {words.t('screening.export')}
          </Button>
          <span className="sr-history" role="group" aria-label={words.t('history.label')}>
            <HistoryButtons history={history} />
          </span>
          <span role="status" className="ss-visually-hidden">
            {undone}
          </span>
        </div>
        <ExportDialog
          isOpen={exportOpen}
          onOpenChange={setExportOpen}
          production={production}
          timeline={exportTimeline}
          workingOut={mandatory.kind === 'working'}
          refusals={
            exportOpen ? distributionProblems(production, models.item, props.settableModels) : []
          }
          check={
            checking
              ? { kind: 'checking' }
              : flagged.unchecked === 0
                ? { kind: 'ready', flags: flagged.flags }
                : checkFailed
                  ? { kind: 'failed' }
                  : null
          }
          onCheck={() => void runFilmCheck()}
          credits={mandatory.kind === 'ready' ? mandatory.roll : null}
          fourK={fourK}
          canSound={canSound}
          job={
            exportState.kind === 'refused'
              ? { ...exportState, reasons: exportState.reasons.map(ask) }
              : exportState
          }
          onExport={startExport}
          onStop={() => job.stop()}
          onSaveAgain={() => void job.saveAgain()}
          // The apps ask for a file, whose captions go beside it; a browser asks for a folder.
          saveTo={toDisk && !host.picker.saveFilm ? 'folder' : 'file'}
          device={device}
          voices={props.voicesOffer}
        />
        {props.voicesOffer}
        {trouble?.kind === 'never' && (
          <NeutralNote>
            {words.t(inTauri() ? 'screening.noStage.app' : 'screening.noStage')}
          </NeutralNote>
        )}
        {problem && !noPicture && <NeutralNote>{problem}</NeutralNote>}
        {models.refused.length > 0 && (
          <NeutralNote>
            {words.t('screening.refused')}
            <ul className="sr-refused">
              {models.refused.map((r) => (
                <li key={r.folder}>
                  {words.t('screening.refusedModel', { name: r.name, reason: r.reason })}
                </li>
              ))}
            </ul>
          </NeutralNote>
        )}
        <RoughCut
          production={production}
          timeline={state.timeline}
          time={state.time}
          playing={state.playing}
          starting={state.starting}
          showing={state.showing}
          waiting={state.waiting}
          noPicture={noPicture}
          onPlayPause={() => {
            // Play asks for the picture back first. It plays with the next press.
            if (noPicture) return picture.again();
            picture.goneOn();
            const player = slot.get();
            if (going) player?.pause();
            else {
              // Playing again: Compare follows the film rather than the frame chosen. The film
              // plays from that frame's start, not its end, where its still left the film.
              const frame = production.frames.find((f) => f.id === picked);
              const { timeline } = state;
              const from =
                frame && timeline && !movedSince.current
                  ? frameStart(production, timeline, frame)
                  : null;
              setChosen(null);
              // The first Play is a run wherever it starts: a click along the bar can come first.
              if (run === 0 || (from === null ? ended || state.time === 0 : from === 0))
                setRun((n) => n + 1);
              screenSignals.played();
              void savedPlace.play(from ?? undefined);
            }
          }}
          onSeek={(t) => {
            if (noPicture) {
              // The picture comes back there.
              setKept((k) => k && { ...k, time: t });
              setChosen(null);
              return picture.again();
            }
            picture.goneOn();
            movedSince.current = true;
            savedPlace.moved();
            if (byButton.current) setChosen(null);
            void slot.get()?.seek(t);
          }}
          {...(savedPlace.startAgain
            ? {
                // As Play does, it asks for a lost picture back first.
                onStartAgain: noPicture ? picture.again : savedPlace.startAgain,
              }
            : {})}
          cover={
            asking?.kind === 'carryOn' ? (
              <CarryOnQuestion
                // Play pressed again asks again, with the focus on the question.
                key={asking.n}
                keptIn={savedPlace.news!.keptIn}
                onCarryOn={newRun(asking.onCarryOn)}
                onStartAgain={newRun(asking.onStartAgain)}
                onBack={asking.onLeave}
              />
            ) : asking ? (
              <StartAgainQuestion
                key={asking.n}
                saved={asking.saved}
                onStartAgain={newRun(asking.onStartAgain)}
                onKeepPlaying={asking.onLeave}
              />
            ) : null
          }
          line={
            savedPlace.news && (
              <PlaceLine
                news={savedPlace.news.what}
                keptIn={savedPlace.news.keptIn}
                onOk={savedPlace.onOk}
                onKeep={savedPlace.onKeep}
              />
            )
          }
          player={
            <>
              <div ref={canvasRef} className="sr-canvas" />
              <Score shown={state.shown} />
              {moves && stage && run > 0 && !ended && (
                <MoveBadges
                  viewer={stage.viewer}
                  playing={state.playing && !state.question}
                  {...moveShown}
                />
              )}
              <LostPicture picture={picture} place="film" />
            </>
          }
          {...(moves || hasKeys || state.question
            ? {
                below: (
                  <>
                    {/* A question takes the row while it's asked: the film waits for nothing else. */}
                    {moves &&
                      (stage && run > 0 && playingScene ? (
                        <MoveStrip
                          hidden={!!state.question}
                          key={`moves-${run}`}
                          viewer={stage.viewer}
                          scene={playingScene}
                          playing={state.playing}
                          ended={ended}
                          onShow={setMoveShown}
                          onFocusHome={focusHome}
                        />
                      ) : (
                        // Its button's space is there before a run, so the page doesn't move.
                        <div className="sr-move-room" hidden={!!state.question} />
                      ))}
                    {state.question && (
                      <QuestionBox
                        key={`question-${state.question.id}`}
                        {...state.question}
                        onAnswer={(answer) => slot.get()?.answer(state.question!.id, answer)}
                      />
                    )}
                    {hasKeys && (
                      <SceneKeyButtons
                        host={canvasRef}
                        production={production}
                        // Before Play, the first scene's, so the page doesn't move as it starts.
                        scene={
                          state.showing?.scene ?? production.manifest.runningOrder[0]?.scene ?? null
                        }
                        playing={state.playing}
                        away={state.question !== null}
                        onControl={(act) => slot.get()?.control(act)}
                        onPause={() => slot.get()?.pause()}
                      />
                    )}
                  </>
                ),
              }
            : {})}
          captions={state.captions}
          error={state.error && { ...state.error, words: ask(state.error.words) }}
          onOpenProductionStage={(node, place) => props.onOpenProductionStage(node, place)}
          onStep={(step) => void studio.step(step)}
          onPlaceChange={(place: ScreeningPlace) => props.onPlaceChange(place)}
        />
        <CreditsPanel
          credits={production.manifest.ownCredits ?? NO_CREDITS}
          mandatory={mandatory}
          onChange={(credits, { label, key }) =>
            studio.commit(
              label,
              { ...production, manifest: { ...production.manifest, ownCredits: credits } },
              key,
            )
          }
          onDone={() => studio.seal()}
          readOnly={readOnly}
        />
      </div>
      <aside className="sr-side" aria-label={words.t('screening.side')}>
        <Compare
          production={production}
          timeline={state.timeline}
          playing={state.playing}
          frame={shownFrame}
          onShow={showFrame}
          onShowStill={showStill}
          drawFrame={drawFrame}
          still={still}
        />
        <CheckPanel
          production={production}
          running={checking}
          failed={checkFailed}
          onCheck={() => void runFilmCheck()}
          onKeep={keep}
          readOnly={readOnly}
        />
        <RetakeNotes
          production={production}
          scene={notesScene}
          onChange={writeNotes}
          onDone={() => studio.seal()}
          readOnly={readOnly}
        />
      </aside>
    </div>
  );
}

/** The still for a frame: at the moment it stands for, drawn on the shown stage (spec 08 §3). */
async function stillFor(
  player: ScreeningPlayer,
  production: Production,
  frame: FrameId,
): Promise<StillState> {
  const timeline = player.state.timeline;
  const found = production.frames.find((f) => f.id === frame);
  if (!timeline || !found) return { kind: 'none' };
  const at = stillMoment(production, timeline, found);
  if (at === null) return { kind: 'notPlayed' };
  const image = await player.still(at, STILL.width, STILL.height);
  return image ? { kind: 'ready', at, now: false, image } : { kind: 'none' };
}

/** The still for a frame as Compare follows the film, which it doesn't move (spec 08 §3). */
async function stillHere(
  player: ScreeningPlayer,
  production: Production,
  frame: FrameId,
): Promise<StillState> {
  const { timeline } = player.state;
  const found = production.frames.find((f) => f.id === frame);
  if (!timeline || !found) return { kind: 'none' };
  const at = stillMoment(production, timeline, found);
  const drawn = await player.stillHere(found.scene, at, STILL.width, STILL.height);
  return drawn ? { kind: 'ready', ...drawn } : { kind: 'none' };
}

/** How long the film rests before Compare takes its still. */
const STILL_AFTER_MS = 200;

/** The still's size: the column's width at most, 16:9. */
const STILL = { width: 512, height: 288 };
