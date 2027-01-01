/**
 * The scene view (`07-ux.md` section 7.2) and Rehearse (section 7.4): the current scene's set-up
 * on a stage of the Production stage's own, through the scene's camera, with Rehearse's controls
 * on its title band. Loaded on demand, as the Blocks editor is, so the Storyboard opens without
 * Babylon.js or the runtime. While nothing runs, the stage is in edit mode (S3's `EditableStage`):
 * a click chooses an object, its handles move, turn and resize it, Look around orbits a camera of
 * its own, and "In this shot:" names what the scene's camera sees. Rehearse plays in Camera view.
 */
import { logProblem } from '@storystage/diagnostics';
import type { NodeId } from '@storystage/ast';
import { SPEEDS, startRuntimeWorker, type Missing, type RuntimeWorker } from '@storystage/playback';
import {
  hasControls,
  sceneControls,
  sceneKeys,
  viewerActs,
  type Production,
  type SceneId,
} from '@storystage/production';
import type {
  EditTarget,
  EditableStage,
  PlacedTarget,
  Stage,
  TrackEvent,
  ViewStep,
} from '@storystage/stage';
import { lookingAt, type LookingAt } from './tracks.ts';
import { CAMERA, type SceneSetup, type Transform, type Vec3 } from '@storystage/story-api';
import { DropZone } from 'react-aria-components';
import { MODEL_DRAG_TYPE } from './BackstageRail.tsx';
import { Button, NeutralNote, QuestionBox, Score, Segmented } from '@storystage/ui';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { LostPicture } from '../stage/LostPicture.tsx';
import { makeStage, type ShownStage, type StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import { useShownStage } from '../stage/useShownStage.ts';
import { movedCloser } from '../learn/closer.ts';
import { screenSignals } from '../learn/signals.ts';
import { SceneKeyButtons } from '../keys/SceneKeyButtons.tsx';
import { MoveBadges } from '../moving/MoveBadges.tsx';
import { MoveStrip, NOT_SHOWN } from '../moving/MoveStrip.tsx';
import { useViewerKeys } from '../viewerKeys.ts';
import { useAskWho } from '../lesson/askWho.ts';
import { words } from '../strings.ts';
import {
  onlyMusicChanged,
  onlyVolumesChanged,
  rehearseSounds,
  type SceneSounds,
} from '../sound/rehearseSounds.ts';
import { MissingNote } from './MissingNote.tsx';
import { ViewPad } from './ViewPad.tsx';
import { IDLE, Rehearsal, type RehearsalState, type Speaker } from './rehearsal.ts';
import { weatherOutside } from './weather.ts';

export interface SceneViewProps {
  readonly production: Production;
  readonly scene: SceneId;
  /** The scene's name on the title band: "Scene 1: The kite". */
  readonly title: string;
  /** The App's one model source, for every stage. */
  readonly models: ModelSourceHandle;
  /** Why Rehearse can't run yet, or `null` when it can (section 1.4; screen 02c). */
  readonly unavailable: string | null;
  /** The block chosen in the Code editor, for Rehearse to here. */
  selectedBlock(): NodeId | null;
  /** What the Code editor highlights: the blocks running, and the error a run stopped at. */
  onRehearsal(state: RehearsalState): void;
  /** Shows a block in the code: the one that asked a list for an item that isn't there. */
  onGoToBlock?(node: NodeId): void;
  /** Says something in the Production stage's polite live region. */
  onAnnounce(text: string): void;
  /** False while Learn or Settings covers the tab: the run pauses and the stage stops drawing. */
  readonly active?: boolean;
  /** Saves the film now, and says whether it's saved: for the words when no picture can be shown. */
  readonly saveFilm?: (() => Promise<boolean>) | undefined;
  /** For tests: how the stage and the runtime worker are made. */
  readonly makeStage?: StageMaker;
  readonly startWorker?: () => RuntimeWorker;
  /** Speak lines' voices (spec 06 section 4.5): Rehearse starts each line as its block starts. */
  readonly speaker?: Speaker | undefined;
  /** The film's music and sounds, for Rehearse (decision 0076): none without them. */
  readonly sounds?: SceneSounds | undefined;
  /**
   * Given how to read where Rehearse is in the scene, in seconds, and `null` when the view goes:
   * the Sound view's playhead follows it.
   */
  readonly onClock?: ((read: (() => number) | null) => void) | undefined;
  /** Speak lines that are silent for now, with their captions: a note under the view. */
  readonly silentLines?: string | null;
  /** What's chosen, on the stage or in Objects in this scene. */
  readonly chosen?: EditTarget | null;
  /** The learner clicked something on the stage, or the ground (null). */
  onChoose?(target: EditTarget | null): void;
  /** A handle drag was let go: the target's whole new transform, for one undo step. */
  onMoved?(target: PlacedTarget, transform: Transform): void;
  /**
   * The stage's editing half each time the set-up has been shown, with how many times it has
   * (`shown`), and null when it goes: the Pose panel shows the hands and feet on it and writes
   * their drags (7.16, decision 0073), asking again after each load.
   */
  onEditable?(stage: EditableStage | null, shown: number): void;
  /** Move the camera here: Look around's view, for the scene's camera. */
  onMoveCamera?(transform: Transform): void;
  /**
   * Camera view's buttons moved the scene's camera: where it is after a press or a hold, and the
   * hold's step, for one undo step named for it (07-ux 7.2).
   */
  onCameraStepped?(transform: Transform, step: ViewStep): void;
  /** Add a marker: where the view is, Look around's or the scene camera's. */
  onAddMarker?(transform: Transform): void;
  /** Add a track: where the view looks, for a new one's nearest side (spec 24). */
  onAddTrack?(looking: LookingAt): void;
  /** A drag on a track was let go, or a plus on it pressed: what became of it. */
  onTrack?(event: TrackEvent): void;
  /** False on a film that can't be changed: no handles and no Move the camera here. */
  readonly canEdit?: boolean;
  /** What an empty billboard says while the set-up shows, over its cross. Left out, it has none. */
  readonly emptyBoards?: string | null;
  /**
   * A model dragged from Backstage was dropped on the view: its id, and where the ground is under
   * the pointer (null above the horizon).
   */
  onDropModel?(id: string, ground: Vec3 | null): void;
  /** Set up from storyboard (WP10.10): asks again what the storyboard shows. */
  onSetUp?(): void;
}

/** Without the App's save, nothing says that the film is saved. */
const NOT_SAVED = async () => false;

/** The stage's editing half, when it has one (S3's Babylon stage and `FakeStage` do). */
const editableOf = (stage: Stage | null): EditableStage | null =>
  stage && 'editing' in stage ? (stage as EditableStage) : null;

/** The models and backdrop parts one scene's set-up uses, for the model source to get ready. */
export function setupModels(setup: SceneSetup): string[] {
  const { ground, sky, lighting } = setup.backdrop;
  const ids = new Set<string>();
  for (const id of [ground, sky, lighting]) if (id) ids.add(id);
  for (const o of setup.objects) if (typeof o.model === 'string') ids.add(o.model);
  return [...ids];
}

const SPEED_WORD = {
  0.5: 'production.rehearse.half',
  1: 'production.rehearse.normal',
  2: 'production.rehearse.double',
} as const satisfies Record<(typeof SPEEDS)[number], string>;

/** Holds the scene's current Rehearsal, for `useSyncExternalStore`. */
function rehearsalSlot() {
  let current: Rehearsal | null = null;
  let unhook = () => {};
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of [...listeners]) l();
  };
  return {
    get: () => current,
    set(next: Rehearsal | null) {
      unhook();
      current = next;
      unhook = next ? next.subscribe(notify) : () => {};
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    state: () => current?.state ?? IDLE,
  };
}

export default function SceneView(props: SceneViewProps) {
  const { production, scene, models } = props;
  const make = props.makeStage ?? makeStage;
  const startWorker = props.startWorker ?? startRuntimeWorker;
  const canvasRef = useRef<HTMLDivElement>(null);
  // A press or hold of Camera view's buttons: its first step, and where the camera is now.
  const held = useRef<{ step: ViewStep; transform: Transform } | null>(null);
  // The point the last step turned round, and where it left the camera: the next step keeps it
  // while the camera is still there, so a run of steps circles one point (S3's #678).
  const carried = useRef<{ transform: Transform; around: Vec3 } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [slot] = useState(rehearsalSlot);
  const onClock = props.onClock;
  useEffect(() => {
    if (!onClock) return;
    onClock(() => slot.get()?.time() ?? 0);
    return () => onClock(null);
  }, [onClock, slot]);
  // The App's callbacks, current for the effects below without making them run again.
  const announce = useRef(props.onAnnounce);
  const onRehearsal = useRef(props.onRehearsal);
  // The studio's voices, read when a rehearsal is made; they last as long as the App.
  const speaker = useRef(props.speaker);
  // The output, the film's sounds and the last runs' lengths, read when the player needs them.
  const sounds = useRef(props.sounds);
  // Backstage's sound shelf, empty until it opens.
  const shelf = useRef(models.shelf);
  const onChoose = useRef(props.onChoose);
  const onMoved = useRef(props.onMoved);
  const onTrack = useRef(props.onTrack);
  const onEditable = useRef(props.onEditable);
  useEffect(() => {
    announce.current = props.onAnnounce;
    onRehearsal.current = props.onRehearsal;
    speaker.current = props.speaker;
    sounds.current = props.sounds;
    shelf.current = models.shelf;
    onChoose.current = props.onChoose;
    onMoved.current = props.onMoved;
    onTrack.current = props.onTrack;
    onEditable.current = props.onEditable;
  });
  // Counts each time the set-up has been shown, so what asks the stage about it asks again.
  const [shown, setShown] = useState(0);
  // The scene it was last shown for: while another loads, the stage still has this one.
  const [shownScene, setShownScene] = useState<SceneId | null>(null);
  /**
   * What that set-up couldn't find. Kept while it loads again after a change, and through a run,
   * so the note doesn't come and go, moving the code below.
   */
  const [lost, setLost] = useState<readonly Missing[]>([]);
  const [looking, setLooking] = useState(false);
  const [shot, setShot] = useState<readonly string[] | null>(null);
  const outside = useMemo(() => weatherOutside(production, scene), [production, scene]);

  // Set from a loss of the device's graphics until the next Rehearsal: the code didn't change.
  const wentDark = useRef(false);
  const controlsRef = useRef<HTMLDivElement>(null);
  const toControls = useCallback(() => controlsRef.current?.querySelector('button')?.focus(), []);
  // The view's own stage, made when it opens and disposed when the learner leaves the tab.
  const picture = useShownStage({
    host: canvasRef,
    make,
    models,
    onLost: () => {
      const running = slot.get()?.active ?? false;
      wentDark.current = true;
      held.current = null;
      carried.current = null;
      setLooking(false);
      // Nothing is shown, until a new stage has the set-up.
      setShown(0);
      setShownScene(null);
      return running;
    },
    save: props.saveFilm ?? NOT_SAVED,
    focusHome: () => {
      const before = document.activeElement;
      toControls();
      // Rehearse can be off: the scene isn't storyboarded, say. Then it's the picture.
      if (document.activeElement === before) canvasRef.current?.querySelector('canvas')?.focus();
    },
  });
  const { stage, trouble } = picture;

  // The film as Rehearse plays it: kept while only its volumes change, which the studio's audio
  // follows as they change (the owner's choice, 28 Nov).
  const [rehearsed, setRehearsed] = useState(production);
  if (rehearsed !== production && !onlyVolumesChanged(rehearsed, production))
    setRehearsed(production);

  // A Rehearsal for this version of the scene. A change to the code while it runs stops it and
  // says so (section 7.4), as a change to the scene's music does; either way the set-up as it is
  // now shows.
  const changed = useRef<{ scene: SceneId; running: boolean; production: Production } | null>(null);
  // Whether the stage draws: not out of sight, nor while a run holds the picture.
  const active = props.active ?? true;
  const seen = useRef(active);
  const holding = useRef(false);
  const drawOrNot = (on: ShownStage) => {
    if (seen.current && !holding.current) on.startLive?.();
    else on.stopLive?.();
  };
  useEffect(() => {
    if (!stage) return;
    const production = rehearsed;
    // A scene changed while its run held the picture. It's let go here, not as that run goes: the
    // stage may be going with it.
    if (holding.current) {
      holding.current = false;
      drawOrNot(stage);
    }
    // The learner has gone to another scene, or changed this one: what's still loading isn't shown.
    let gone = false;
    const rehearsal = new Rehearsal({
      hold: (on) => {
        if (gone) return;
        holding.current = on;
        drawOrNot(stage);
      },
      production,
      scene,
      stage,
      startWorker,
      // Through the ref: the voices may load after the rehearsal is made.
      speaker: {
        start: (node, delay) => speaker.current?.start(node, delay),
        stop: () => speaker.current?.stop(),
        voiced: (node) => speaker.current?.voiced?.(node) ?? false,
      },
      sounds: () =>
        rehearseSounds(
          production,
          () => sounds.current,
          (node) => speaker.current?.voiced?.(node) ?? false,
        ),
      // Within the press: the studio's audio is made here the first time, and woken after.
      wake: () => sounds.current?.out()?.wake(),
      shelf: () => shelf.current,
    });
    const before = changed.current;
    if (before?.running && before.scene === scene && !wentDark.current)
      announce.current(
        words.t(
          onlyMusicChanged(before.production, production)
            ? 'production.rehearse.musicChanged'
            : 'production.rehearse.codeChanged',
        ),
      );
    wentDark.current = false;
    slot.set(rehearsal);
    const setup = production.scenes.find((s) => s.id === scene)?.setup;
    void models
      .prepare(setup ? setupModels(setup) : [])
      .then(() => (gone ? undefined : rehearsal.showSetup()))
      .then(() => {
        if (gone) return;
        setShown((n) => n + 1);
        setShownScene(scene);
        setLost(stage.missing());
        setProblem(null);
        picture.shown();
        // "In this shot:", asked again each time the set-up is shown.
        const shownOn = editableOf(stage);
        if (shownOn) setShot(shownOn.inShot().map(String));
      })
      .catch((e: unknown) => {
        if (gone) return;
        // The note over the picture says it.
        if (e instanceof Error && e.name === 'GraphicsLost') return;
        logProblem('The scene view could not show the set-up.', e);
        setProblem(words.t('production.sceneView.noSetup'));
        picture.notShown();
      });
    let frame = 0;
    const tick = () => {
      void rehearsal.tick();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      gone = true;
      changed.current = { scene, running: rehearsal.active, production };
      cancelAnimationFrame(frame);
      if (slot.get() === rehearsal) slot.set(null);
      rehearsal.dispose();
    };
    // `make`, `startWorker` and the model source last as long as the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, rehearsed, scene]);

  // Out of sight: pause, and stop drawing until the tab shows again.
  useEffect(() => {
    if (!stage) return;
    seen.current = active;
    if (!active) slot.get()?.pause();
    drawOrNot(stage);
  }, [active, stage, slot]);

  const state = useSyncExternalStore(slot.subscribe, slot.state);
  const ask = useAskWho();

  useViewerKeys({ host: canvasRef, production, scene, playing: state.status === 'playing' });

  const hasKeys = useMemo(() => {
    const { arrows, others } = sceneKeys(production, scene);
    return arrows.length + others.length > 0 || hasControls(sceneControls(production, scene));
  }, [production, scene]);
  // Moving things as the scene plays (spec 23): a new strip for each run.
  const moves = useMemo(
    () => viewerActs(production.program, production, scene).moves,
    [production, scene],
  );
  const [moveShown, setMoveShown] = useState(NOT_SHOWN);
  const [run, setRun] = useState({ n: 0, starting: false });
  const starting = state.status === 'starting';
  if (run.starting !== starting) setRun({ n: run.n + (starting ? 1 : 0), starting });

  // Edit mode while nothing runs; Rehearse plays in Camera view, with no handles.
  const editable = editableOf(stage);
  const idle = state.status === 'idle';
  const canEdit = props.canEdit ?? false;
  useEffect(() => {
    editable?.editing(idle && canEdit);
  }, [editable, idle, canEdit]);
  const emptyBoards = props.emptyBoards ?? null;
  useEffect(() => {
    editable?.emptyBoards(emptyBoards);
  }, [editable, emptyBoards]);
  // Learn's guided films check which view is chosen, and that Look around's has moved.
  useEffect(() => {
    if (!active) return;
    screenSignals.view({ scene, looking });
    return () => screenSignals.view(null);
  }, [active, scene, looking]);
  const lookedFrom = useRef<Transform | null>(null);
  /** After a drag, a wheel, a key or a button: tells Learn, if Look around's view has moved. */
  const sayLooked = (nearest = false) => {
    if (!editable || !looking) return;
    const at = editable.viewTransform();
    const from = lookedFrom.current;
    // Zoom in when it's as close as it goes: the learner has done what the step asks.
    if (from && sameTransform(from, at)) return void (nearest && screenSignals.wentCloser(scene));
    lookedFrom.current = at;
    screenSignals.lookedAround(scene);
    if (from && movedCloser(from, at)) screenSignals.wentCloser(scene);
  };
  /** Before a run: no handles, and Camera view. */
  const quiet = () => {
    editable?.editing(false);
    editable?.lookAround(false);
    setLooking(false);
  };

  // Clicks and handle drags on the stage. A drag moves the object live; only its end is written.
  useEffect(() => {
    if (!editable) return;
    const offTap = editable.onTap((picked) => onChoose.current?.(picked.target));
    const offEdit = editable.onEdit((e) => {
      if (e.final) onMoved.current?.(e.target, e.transform);
    });
    const offTrack = editable.onTrack((e) => {
      if (e.final) onTrack.current?.(e);
    });
    // Esc during a drag, a handle's or a hand's (0073), puts it back with no step; otherwise
    // the key is left for whatever else uses it.
    const onKey = (k: KeyboardEvent) => {
      if (k.key !== 'Escape' || !editable.cancelDrag()) return;
      k.preventDefault();
      k.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      offTap();
      offEdit();
      offTrack();
      window.removeEventListener('keydown', onKey, true);
    };
  }, [editable]);

  // The stage's editing half, for the Pose panel's hands and feet (7.16), each time the set-up
  // shows: what the stage can pose changes with each load (S3's review).
  useEffect(() => {
    if (!editable || shown === 0) return;
    onEditable.current?.(editable, shown);
  }, [editable, shown]);
  useEffect(() => {
    if (!editable) return;
    return () => onEditable.current?.(null, 0);
  }, [editable]);

  // What's chosen in the list has the stage's outline and handles, once the set-up is shown.
  const chosen = props.chosen ?? null;
  useEffect(() => {
    if (!editable || shown === 0) return;
    try {
      editable.choose(chosen);
    } catch {
      // Not on the stage: gone in a change the stage hasn't been shown yet.
      editable.choose(null);
    }
  }, [editable, chosen, shown]);

  // The Code editor's highlights, and what the live region says as a run goes.
  const said = useRef<RehearsalState>(IDLE);
  // How many of this run's notes on missing items have been said: once each.
  const noted = useRef(0);
  useEffect(() => {
    onRehearsal.current(state);
    const before = said.current;
    said.current = state;
    if (state.noItems.length < noted.current) noted.current = 0;
    if (state.status === before.status && state.error === before.error) return;
    const say: string[] = [];
    if (state.error && state.error !== before.error)
      say.push(words.t('production.rehearse.stoppedAt', { words: ask(state.error.words) }));
    else if (state.status === 'ended' && before.status !== 'ended')
      say.push(
        state.next
          ? words.t('production.rehearse.next', { heading: state.next })
          : words.t('production.rehearse.finished'),
      );
    else if (state.status === 'idle' && before.status !== 'idle' && !wentDark.current)
      say.push(words.t('production.rehearse.stopped'));
    else if (state.status === 'paused' && before.status === 'starting')
      say.push(words.t('production.rehearse.pausedHere'));
    // As they're shown, and in one go: the live region keeps only the last thing said.
    if (!going(state)) {
      say.push(...state.noItems.slice(noted.current).map((n) => n.words));
      noted.current = state.noItems.length;
    }
    if (say.length > 0) announce.current(say.join(' '));
  }, [state, ask]);

  // Looked up when pressed: the scene's Rehearsal is made after the first render.
  const rehearsal = () => slot.get();
  const toHere = () => {
    const node = props.selectedBlock();
    if (!node) {
      setHint(words.t('production.rehearse.chooseBlock'));
      return;
    }
    setHint(null);
    quiet();
    screenSignals.rehearsed(props.scene);
    void rehearsal()?.toHere(node);
  };
  const running = state.status === 'playing' || state.status === 'paused';
  // The stage is there before its set-up is: until then there's no camera to look with or move.
  const ready = editable !== null && shownScene === scene;
  const unavailable = props.unavailable ?? (stage ? null : words.t('production.sceneView.loading'));

  const speed = {
    label: words.t('production.rehearse.speed'),
    options: SPEEDS.map((s) => ({ id: String(s), label: words.t(SPEED_WORD[s]) })),
    value: String(state.speed),
  };

  return (
    <section className="pr-scene" aria-label={words.t('production.sceneView')}>
      <div className="pr-scene-band">
        <h2 className="pr-scene-title">{props.title}</h2>
        <div className="pr-scene-swap">
          <Room>
            <Button variant="primary" icon="play_arrow" iconFilled>
              {words.t('production.rehearse')}
            </Button>
            <Button variant="secondary" icon="flag">
              {words.t('production.rehearse.toHere')}
            </Button>
          </Room>
          <Room>
            <Button variant="secondary" icon="pause">
              {words.t('production.rehearse.pause')}
            </Button>
            <Button variant="secondary" icon="replay">
              {words.t('production.rehearse.restart')}
            </Button>
            <Button variant="stop" icon="stop">
              {words.t('production.rehearse.stop')}
            </Button>
          </Room>
          <div className="pr-scene-controls" ref={controlsRef}>
            {state.status === 'idle' && (
              <>
                <Button
                  variant="primary"
                  icon="play_arrow"
                  iconFilled
                  isDisabled={unavailable !== null}
                  onPress={() => {
                    setHint(null);
                    quiet();
                    screenSignals.rehearsed(props.scene);
                    void rehearsal()?.start();
                  }}
                >
                  {words.t('production.rehearse')}
                </Button>
                <Button
                  variant="secondary"
                  icon="flag"
                  isDisabled={unavailable !== null}
                  onPress={toHere}
                >
                  {words.t('production.rehearse.toHere')}
                </Button>
              </>
            )}
            {running && (
              <>
                {state.status === 'playing' ? (
                  <Button variant="secondary" icon="pause" onPress={() => rehearsal()?.pause()}>
                    {words.t('production.rehearse.pause')}
                  </Button>
                ) : (
                  <Button variant="secondary" icon="play_arrow" onPress={() => rehearsal()?.play()}>
                    {words.t('production.rehearse.play')}
                  </Button>
                )}
              </>
            )}
            {(running || state.status === 'ended') && (
              <Button variant="secondary" icon="replay" onPress={() => void rehearsal()?.start()}>
                {words.t('production.rehearse.restart')}
              </Button>
            )}
            {state.status !== 'idle' && (
              <Button variant="stop" icon="stop" onPress={() => void rehearsal()?.stop()}>
                {words.t('production.rehearse.stop')}
              </Button>
            )}
          </div>
        </div>
      </div>
      {state.status === 'idle' && props.unavailable && (
        <p className="pr-scene-why">{props.unavailable}</p>
      )}
      <DropZone
        className={running ? 'pr-scene-view pr-scene-running' : 'pr-scene-view'}
        aria-label={words.t('production.view.drop')}
        isDisabled={!(idle && canEdit && editable && props.onDropModel)}
        getDropOperation={(types) => (types.has(MODEL_DRAG_TYPE) ? 'copy' : 'cancel')}
        onDrop={(e) => {
          void (async () => {
            for (const dropped of e.items) {
              if (dropped.kind !== 'text' || !dropped.types.has(MODEL_DRAG_TYPE)) continue;
              const id = await dropped.getText(MODEL_DRAG_TYPE);
              // The drop's point is from the view's top left, as the stage's `pick` wants it.
              props.onDropModel?.(id, editable?.pick(e.x, e.y).ground ?? null);
              return;
            }
          })();
        }}
      >
        <div
          ref={canvasRef}
          className="pr-canvas"
          onPointerUp={() => sayLooked()}
          onKeyUp={() => sayLooked()}
          onWheel={() => sayLooked()}
        />
        <Score shown={state.shown} />
        {moves && stage && !idle && (
          <MoveBadges
            viewer={stage.viewer}
            playing={state.status === 'playing' && !state.question}
            {...moveShown}
          />
        )}
        {state.speech.length > 0 && (
          <div className="pr-captions">
            {state.speech.map((s, i) => (
              <p key={i} className="pr-caption" data-thought={s.thought || undefined}>
                {/* Named as the film's captions are: "PIP: Oh no…" (spec 06 section 4.4). */}
                {s.thought ? (
                  <>
                    <span aria-hidden="true">{s.who}: </span>
                    <span className="ss-visually-hidden">
                      {words.t('production.rehearse.thinks', { who: s.who })}
                    </span>
                  </>
                ) : (
                  `${s.who}: `
                )}
                {s.text}
              </p>
            ))}
          </div>
        )}
        {/* Move the view: over the foot of the picture, while nothing plays. */}
        <ViewPad
          isDisabled={!ready || !idle || (!looking && !(canEdit && props.onCameraStepped))}
          onMove={(step) => {
            if (!editable) return;
            if (looking) {
              editable.viewStep(step);
              return sayLooked(step === 'zoomIn');
            }
            // Camera view: the scene's camera moves live while held, and is written once let go.
            const last = carried.current;
            const still = last && sameTransform(last.transform, editable.viewTransform());
            const { transform, around } = editable.steppedCamera(
              step,
              still ? last.around : undefined,
            );
            editable.setObject(CAMERA, { transform });
            carried.current = { transform: editable.viewTransform(), around };
            held.current = { step: held.current?.step ?? step, transform };
          }}
          onMoveEnd={() => {
            const hold = held.current;
            held.current = null;
            if (hold) props.onCameraStepped?.(hold.transform, hold.step);
          }}
        />
        <LostPicture picture={picture} place="scene" />
      </DropZone>
      {/*
       * The row under the picture. Its space is there before a run, so the page doesn't move as one
       * starts. A question has it while it's asked: the film waits for nothing else.
       */}
      {moves &&
        (stage && !idle ? (
          <MoveStrip
            hidden={!!state.question}
            key={`moves-${run.n}`}
            viewer={stage.viewer}
            scene={scene}
            playing={state.status === 'playing'}
            ended={state.status === 'ended'}
            onShow={setMoveShown}
            onFocusHome={toControls}
          />
        ) : (
          <div className="pr-move-room" hidden={!!state.question} />
        ))}
      {state.question && (
        <QuestionBox
          key={`question-${state.question.id}`}
          {...state.question}
          onAnswer={(answer) => rehearsal()?.answer(state.question!.id, answer)}
        />
      )}
      {hasKeys &&
        (idle ? (
          // The space for its button, so the Code editor doesn't move as a run starts.
          <div className="ss-keys-room" />
        ) : (
          <SceneKeyButtons
            host={canvasRef}
            production={production}
            scene={scene}
            playing={state.status === 'playing'}
            away={state.question !== null}
            onControl={(act) => rehearsal()?.control(act)}
            onPause={() => rehearsal()?.pause()}
          />
        ))}
      {/*
       * Always there, so the Code editor below doesn't move as the stage gets ready or a run starts.
       * ProductionStage's loading placeholder copies this toolbar: a control added here goes there too.
       */}
      <div className="pr-scene-tools">
        <Segmented
          label={words.t('production.view.label')}
          isDisabled={!idle || !ready}
          options={[
            { id: 'camera', label: words.t('production.view.camera') },
            { id: 'look', label: words.t('production.view.look') },
          ]}
          value={looking ? 'look' : 'camera'}
          onChange={(v) => {
            editable?.lookAround(v === 'look');
            setLooking(v === 'look');
            lookedFrom.current = editable?.viewTransform() ?? null;
          }}
        />
        {editable && idle && looking && canEdit && props.onMoveCamera && (
          <Button
            variant="secondary"
            icon="videocam"
            onPress={() => props.onMoveCamera?.(editable.viewTransform())}
          >
            {words.t('production.view.moveCamera')}
          </Button>
        )}
        {/*
         * Speed while a scene plays, and while none does, Add a marker here and Add a track: there
         * from the start, and off until the set-up is shown. Coming then, they moved the page.
         */}
        <div className="pr-scene-swap">
          <Room>
            <Button variant="secondary" icon="keep">
              {words.t('production.view.addMarker')}
            </Button>
            <Button variant="secondary" icon="gesture">
              {words.t('production.track.add')}
            </Button>
          </Room>
          <Room>
            <Segmented {...speed} onChange={() => {}} />
          </Room>
          {idle && canEdit && (
            <div className="pr-scene-controls">
              {props.onAddMarker && (
                <Button
                  variant="secondary"
                  icon="keep"
                  isDisabled={!ready}
                  onPress={() => editable && props.onAddMarker?.(editable.viewTransform())}
                >
                  {words.t('production.view.addMarker')}
                </Button>
              )}
              {props.onAddTrack && (
                <Button
                  variant="secondary"
                  icon="gesture"
                  isDisabled={!ready}
                  onPress={() => {
                    const size = canvasRef.current?.getBoundingClientRect();
                    if (!editable || !size) return;
                    const groundAt = (down: number) =>
                      editable.pick(size.width / 2, size.height * down).ground;
                    props.onAddTrack?.(lookingAt(editable.viewTransform(), groundAt));
                  }}
                >
                  {words.t('production.track.add')}
                </Button>
              )}
            </div>
          )}
          {!idle && <Segmented {...speed} onChange={(s) => rehearsal()?.setSpeed(Number(s))} />}
        </div>
        {props.onSetUp && (
          <Button variant="secondary" icon="groups" isDisabled={!idle} onPress={props.onSetUp}>
            {words.t('production.fromStoryboard.button')}
          </Button>
        )}
        {/*
         * Its own line from the start, empty until the set-up is shown: appearing later, it pushed
         * everything below down, under a click on the way (a CI run of #739).
         */}
        <p className="pr-in-shot">
          {shot === null
            ? ''
            : shot.length > 0
              ? words.t('production.view.inShot', { names: shot.join(', ') })
              : words.t('production.view.inShotNone')}
          {outside && ' '}
          {/* Always here, so a screen reader says it when it comes. */}
          <span role="status">{outside && words.t(`production.view.outside.${outside}`)}</span>
        </p>
      </div>
      {trouble?.kind === 'never' && (
        <NeutralNote>{words.t('production.sceneView.noStage')}</NeutralNote>
      )}
      {/* While the picture is lost, the note over it says so. */}
      {problem && !trouble && <NeutralNote>{problem}</NeutralNote>}
      {props.silentLines && <NeutralNote>{props.silentLines}</NeutralNote>}
      {hint && <NeutralNote>{hint}</NeutralNote>}
      {state.error && (
        <NeutralNote>
          {words.t('production.rehearse.stoppedAt', { words: ask(state.error.words) })}
        </NeutralNote>
      )}
      {/* Not as it plays: coming then, they'd push the code down. */}
      {!going(state) &&
        state.noItems.map((n) => (
          <div key={n.node} className="fk-note">
            <NeutralNote>{n.words}</NeutralNote>
            {props.onGoToBlock && (
              <Button
                variant="secondary"
                icon="extension"
                aria-label={words.t('production.check.blockFor', { words: n.words })}
                onPress={() => props.onGoToBlock?.(n.node)}
              >
                {words.t('production.check.block')}
              </Button>
            )}
          </div>
        ))}
      {state.next && (
        <NeutralNote>{words.t('production.rehearse.next', { heading: state.next })}</NeutralNote>
      )}
      {state.notReached && <NeutralNote>{words.t('production.rehearse.notReached')}</NeutralNote>}
      <MissingNote
        production={production}
        scene={scene}
        missing={shownScene === scene ? [...lost, ...state.missing] : state.missing}
      />
    </section>
  );
}

/**
 * Room for controls that come and go: the same ones, unseen and out of reach. Without it the row
 * they're in changed its number of lines as a scene started to play and as it ended, and moved
 * the picture and the code (27 Dec 2026).
 */
function Room({ children }: { readonly children: ReactNode }) {
  return (
    <div className="pr-scene-controls" style={{ visibility: 'hidden' }} aria-hidden="true" inert>
      {children}
    </div>
  );
}

/** A run is on its way, so nothing below the picture may move. */
const going = (state: RehearsalState): boolean =>
  state.status === 'starting' || state.status === 'playing';

/** Whether two places for the camera are the same, to a hair (the stage may round them). */
function sameTransform(a: Transform, b: Transform): boolean {
  const near = (p: number, q: number) => Math.abs(p - q) < 1e-6;
  const { position: ap, rotation: ar, scale: as } = a;
  const { position: bp, rotation: br, scale: bs } = b;
  return (
    near(ap.x, bp.x) &&
    near(ap.y, bp.y) &&
    near(ap.z, bp.z) &&
    near(ar.x, br.x) &&
    near(ar.y, br.y) &&
    near(ar.z, br.z) &&
    near(ar.w, br.w) &&
    near(as.x, bs.x) &&
    near(as.y, bs.y) &&
    near(as.z, bs.z)
  );
}
