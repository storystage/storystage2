import type { NodeId } from '@storystage/ast';
import type { EditorHost, EditorId } from '@storystage/editor-contract';
import {
  withFilmKind,
  type CheckItem,
  type FrameId,
  type Production,
  type SceneId,
} from '@storystage/production';
import type { RuntimeWorker } from '@storystage/playback';
import { Button, Icon, NeutralNote, Segmented, messages as uiMessages } from '@storystage/ui';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Voices } from '../speech/voices.ts';
import { VoicesDownload } from '../speech/VoicesDownload.tsx';
import type { StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import { useAskWho } from '../lesson/askWho.ts';
import { words } from '../strings.ts';
import { sceneNumber } from '../storyboard/edits.ts';
import { sceneFrames } from '../storyboard/frames.ts';
import type { Highlights } from './BlocksPanel.tsx';
import { CodeEditor } from './CodeEditor.tsx';
import type { RehearsalState } from './rehearsal.ts';
import { stageFolds } from './folds.ts';
import { NONE_REHEARSED, framesReached, withRehearsed, type Rehearsed } from './frameProgress.ts';
import { SceneLength } from '../lengths/SceneLength.tsx';
import {
  NO_LENGTHS,
  type OnPlayed,
  type PlayedScene,
  type SceneLengths,
} from '../lengths/sceneLengths.ts';
import { FrameLength } from '../storyboard/FrameLength.tsx';
import { NO_TIMINGS, timingOf, withTiming, type RunTimings } from './runTiming.ts';
import { ProductionFrames } from './ProductionFrames.tsx';
import { HistoryButtons, useHistory } from '../history.tsx';
import { FrameCheck } from './FrameCheck.tsx';
import { FrameLinks } from './FrameLinks.tsx';
import { setUpOffers } from './setUpOffers.ts';
import {
  chosenPlan,
  modelKey,
  newObjectType,
  placeFromStoryboard,
  sketchedModels,
  storyboardPlan,
  type PlanBackstage,
  partOfBackdrop,
  withChosenBackdrop,
} from '@storystage/staging';
import { StoryboardSetup } from './StoryboardSetup.tsx';
import { liveLinks, withLink } from './links.ts';
import { addMarker } from './markers.ts';
import { MARKER_KEY, TRACK_KEY, ObjectsPanel } from './ObjectsPanel.tsx';
import { SceneSettings } from './SceneSettings.tsx';
import { poseJoints } from './pose.ts';
import { AnotherModelDialog } from './AnotherModelDialog.tsx';
import { BackstageRail } from './BackstageRail.tsx';
import { refusalWords } from './refusals.ts';
import {
  dragKind,
  asNewLight,
  facingCamera,
  freeInFront,
  inFrontOfCamera,
  inTheView,
  withCamera,
  withMarker,
} from './setup.ts';
import {
  addObject,
  isInteractive,
  objectName,
  withObject,
  type NewObject,
} from '@storystage/production';
import { newShape } from '../storyboard/ShapePicture.tsx';
import type { PictureTools } from './BillboardFields.tsx';
import { shapeName, shortened } from './ShapeFields.tsx';
import type { EditTarget, EditableStage, PlacedTarget, TrackLine } from '@storystage/stage';
import { AddTrackDialog } from './AddTrackDialog.tsx';
import { stoppedWords } from './TrackPanel.tsx';
import { addTrack, keptDrag, otherMetres, tracksOf, writeTrack, type LookingAt } from './tracks.ts';
import {
  CAMERA,
  STARTING_SIZE,
  TEXT_MODEL_LENGTH,
  classOfShape,
  originHeight,
  shapeOf,
  type BackstageId,
  type ObjectId,
  type StandIn,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import type { BackstageItem } from '@storystage/backstage';
import { useCheckRun } from '../check/useCheckRun.ts';
import type { Studio, StudioSource } from '../studio.ts';
import { sceneNumber as numberOfScene } from '../storyboard/edits.ts';
import type { Place } from '../storyboard/place.ts';
import type { PanelPhase, PrompterPanel } from '@storystage/prompter';
import { PrompterAside } from '../prompter/PrompterAside.tsx';
import type { OpenReportEmail } from '@storystage/host';
import type { StepWorld } from '../prompter/StepEditor.tsx';
import type { FilmSounds } from '../sound/filmSounds.ts';
import type { SceneSounds, StudioSoundOut } from '../sound/rehearseSounds.ts';

const SceneView = lazy(() => import('./SceneView.tsx'));
// The Sound view loads when it's first chosen (07-ux 7.7).
const SoundView = lazy(() => import('../sound/SoundView.tsx'));

/** How tall a new 3D text's lines are, in metres, so a short clue fits the camera's view. */
const TEXT_TALL = 0.3;

/** Backstage's themes for its people, by age. */
const PEOPLE_THEMES: ReadonlySet<string> = new Set([
  'children',
  'teenagers',
  'adults',
  'older people',
  'people',
]);

/** What's under the scene view: the Code editor, or the Sound view over it (07-ux 7.7). */
export type CodeView = 'code' | 'sound';

export interface ProductionStageProps {
  production: Production;
  /** The current scene, shared with the Storyboard; `null` with no scenes. */
  scene: SceneId | null;
  host: EditorHost;
  onGoToStoryboard: () => void;
  /** The polite live region's words: what the editors and the stage announce. */
  announcement: string;
  /** A block to open the Code editor at (Screening's Fix), with a count so each request is new. */
  reveal?: { readonly node: NodeId; readonly n: number } | null;
  /**
   * The App's one model source, for the scene view's stage. Without it there's no scene view
   * (the Code editor's own tests).
   */
  models?: ModelSourceHandle;
  /** Says something in the polite live region. */
  onAnnounce?: (text: string) => void;
  /** False while Learn or Settings covers the tab: Rehearse pauses. Default true. */
  active?: boolean;
  /** Saves the film now, and says whether it's saved (`SceneView`). */
  saveFilm?: () => Promise<boolean>;
  /** For tests: how the scene view's stage and runtime worker are made. */
  makeStage?: StageMaker;
  startWorker?: () => RuntimeWorker;
  /** The class's default code editor, from policy (`editor.default`; 14-editors 4.3). */
  editorDefault?: EditorId;
  /**
   * The school lets an imported Alice world's Code editor open before it's storyboarded (policy
   * `storyboard.allowImportedWithoutStoryboard`; 10.8, 07-ux 1.4). Default false.
   */
  allowImportedWithoutStoryboard?: boolean;
  /** Speak lines' voices, for Rehearse (spec 06 section 4.5). */
  voices?: Voices | null;
  /** The current frame, shared with the other tabs; the strip shows it chosen. */
  frame?: FrameId | null;
  /** The learner chose a frame on the strip. Without it there's no strip. */
  onPlaceChange?: (place: Place) => void;
  /** The frames Rehearse has played since they last changed, kept by the App for the session. */
  rehearsed?: Rehearsed;
  onRehearsed?: (next: Rehearsed) => void;
  /** Each scene's last whole Rehearse run, for the Sound view's ruler (07-ux 7.7). */
  timings?: RunTimings;
  /** How long each scene is now, where that's known (0097). */
  lengths?: SceneLengths;
  /** Told a scene that Rehearse or the check has played, for its length. */
  onPlayed?: OnPlayed;
  onTimings?: (next: RunTimings) => void;
  /** The studio, for the frame's automatic check (spec 08 section 9). Without it, no check. */
  studio?: Studio;
  /** Opens the Code editor at a block: the check's Go to the block. */
  onReveal?: (node: NodeId) => void;
  /**
   * The Prompter (WP13c), drawn beside the scene view and the code. `null` in the browser version,
   * which says so where the panel would be (07-ux 2.4, screen 12b); left out, neither (tests).
   */
  prompter?: PrompterPanel<StudioSource> | null;
  /** Opens the Prompter's set-up wizard, for the panel's Set up… (WP13.6). */
  onSetUp?: () => void;
  /** The open folder's pupil, whose Spoken steps setting the Prompter uses; null for the device. */
  learner?: string | null;
  /**
   * For the Prompter's Report this reply (spec 04 section 4.6): the installed version, for the
   * email, and the host's way to open the device's email (`HostInterface`). Left out, Copy it alone.
   */
  report?: { readonly version: string | null; readonly openReportEmail: OpenReportEmail | null };
  /** A study task's card, in the Prompter's place on the right (spec 14 section 6.4). */
  taskCard?: ReactNode;
  /** A study task holds the class's editor, with these words beside the switch (6.5). */
  heldEditor?: string | null;
  /**
   * The open film's imported sounds, for the Sound view (07-ux 7.7). With the studio, the Code
   * editor's area has the Code | Sound switch; without them, only the Code editor.
   */
  sounds?: FilmSounds;
  /** The film's pictures, for its billboards. */
  pictures?: PictureTools | null;
  /** The studio's audio: with `sounds`, Rehearse plays the film's music and sounds (decision 0076). */
  soundOut?: StudioSoundOut;
  /** Code or Sound, kept by the App while the studio is open; the stage keeps its own without. */
  view?: CodeView;
  onViewChange?: (view: CodeView) => void;
  /** Sound's Go to the block: the Code editor, in `scene`, at `node`. */
  onGoToBlock?: (scene: SceneId, node: NodeId) => void;
}

/** The current frame's check, with its own run, which stops when the learner leaves the tab. */
function FrameCheckArea({
  studio,
  models,
  frameId,
  makeStage,
  startWorker,
  onReveal,
  onShowFrame,
  host,
  onAsk,
  onPlayed,
  rehearsing,
}: {
  studio: Studio;
  models: ModelSourceHandle;
  frameId: FrameId;
  makeStage?: StageMaker | undefined;
  startWorker?: (() => RuntimeWorker) | undefined;
  onReveal: (node: NodeId) => void;
  onShowFrame: () => void;
  /** The code editors' host: "Use the script's words" is a program edit, one undo step. */
  host: EditorHost;
  /** Asks the Prompter about a flag, with the frame's number; left out when it can't be asked. */
  onAsk?: ((item: CheckItem, frame: FrameId, number: string) => void) | undefined;
  onPlayed?: OnPlayed | undefined;
  /** While Rehearse plays: the check waits. */
  rehearsing: boolean;
}) {
  const check = useCheckRun({
    studio,
    models,
    ...(makeStage ? { makeStage } : {}),
    ...(startWorker ? { startWorker } : {}),
    onPlayed,
    aside: rehearsing,
  });
  const p = studio.production;
  const frame = p.frames.find((f) => f.id === frameId);
  if (!frame) return null;
  const index = sceneFrames(p, frame.scene).findIndex((f) => f.id === frame.id);
  const number = `${numberOfScene(p, frame.scene)}.${index + 1}`;
  return (
    <FrameCheck
      production={p}
      frame={frame}
      number={number}
      {...(onAsk ? { onAsk: (item: CheckItem) => onAsk(item, frame.id, number) } : {})}
      check={check}
      readOnly={studio.readOnly !== null}
      onGoToBlock={onReveal}
      onGoToStoryboard={onShowFrame}
      onEdit={(edit) => void host.apply([edit], edit.label ?? '', 'blocks')}
    />
  );
}

const NO_MARKS: Highlights = { rehearse: [], error: [] };

/** The panel's phases in which it waits for a question. */
const ASKABLE: readonly PanelPhase[] = ['ready', 'planned', 'built', 'problem'];

const DRAG_STEP = {
  move: 'production.objects.moveStep',
  turn: 'production.objects.turnStep',
  size: 'production.objects.sizeStep',
} as const;

/** What's chosen as Objects in this scene knows it, and back. */
function keyOf(target: EditTarget | null): string | null {
  if (target === null) return null;
  if ('marker' in target) return `${MARKER_KEY}${target.marker}`;
  return 'track' in target ? `${TRACK_KEY}${target.track}` : target.object;
}
function targetOf(key: string | null): EditTarget | null {
  if (key === null) return null;
  if (key.startsWith(MARKER_KEY)) return { marker: key.slice(MARKER_KEY.length) };
  if (key.startsWith(TRACK_KEY)) return { track: key.slice(TRACK_KEY.length) };
  return { object: key as ObjectId };
}

/**
 * A handle drag let go, as one undo step: an object named for what the drag did ("Turn
 * penguin"), the camera, or a marker. `null` when there's nothing to write.
 */
function moved(
  p: Production,
  scene: SceneId,
  target: PlacedTarget,
  transform: Transform,
): { label: string; next: Production } | null {
  const setup = p.scenes.find((s) => s.id === scene)?.setup;
  if (!setup) return null;
  if ('marker' in target)
    return {
      label: words.t('production.view.markerStep'),
      next: withMarker(p, scene, target.marker, transform),
    };
  if (target.object === CAMERA)
    return {
      label: words.t('production.view.cameraStep'),
      next: withCamera(p, scene, transform),
    };
  const object = setup.objects.find((o) => o.id === target.object);
  if (!object) return null;
  const next = withObject(p, scene, object.id, { transform });
  if ('code' in next) return null;
  const kind = dragKind(object.transform, transform);
  return { label: words.t(DRAG_STEP[kind], { name: object.id }), next };
}

/**
 * The block last chosen in the code, read again after each click and key press in it: the editor
 * contract has no selection event, and the selection only changes on one. Only a choice changes
 * it: a block chosen, or a click on the code's empty space. Moving focus out through the palette
 * to Link keeps it, though the editor lets go of its selection as focus leaves.
 */
function useChosenBlock(editorRef: { current: { selection(): readonly NodeId[] } | null }) {
  const [chosen, setChosen] = useState<NodeId | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = (e: Event) => {
      const at = e.target instanceof Element ? e.target : null;
      if (!at?.closest('.pr-workspace')) return;
      const cleared = e.type === 'pointerup' && !at.closest('.blocklyFlyout');
      clearTimeout(timer);
      // After the editor has handled the event.
      timer = setTimeout(() => {
        const block = editorRef.current?.selection()[0] ?? null;
        if (block || cleared) setChosen(block);
      }, 0);
    };
    document.addEventListener('pointerup', read, true);
    document.addEventListener('keyup', read, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerup', read, true);
      document.removeEventListener('keyup', read, true);
    };
  }, [editorRef]);
  return chosen;
}

/** Rehearse's state as the Code editor's marks: the blocks running, and the error with its words. */
function marksOf(state: RehearsalState | null, ask: (words: string) => string): Highlights {
  if (!state) return NO_MARKS;
  const node = state.error?.node;
  return {
    rehearse: state.running.map((n) => ({ node: n })),
    error: node && state.error ? [{ node, message: ask(state.error.words) }] : [],
  };
}

/** What the scene still needs before its Code editor opens (`07-ux.md` section 1.4; 10.8). */
export function storyboardChecks(p: Production, scene: SceneId) {
  const card = p.storyboard.cards.find((c) => c.id === scene);
  const n = sceneNumber(p, scene);
  const name = words.t('storyboard.script.scene', { n }).toLowerCase();
  return [
    {
      label: words.t('production.closed.loglineSynopsis'),
      done: p.storyboard.logline.trim() !== '' && p.storyboard.synopsis.trim() !== '',
    },
    {
      label: words.t('production.closed.heading', { scene: name }),
      done: (card?.heading.trim() ?? '') !== '',
    },
    { label: words.t('production.closed.frame'), done: sceneFrames(p, scene).length > 0 },
  ];
}

/**
 * The blocks the latest request added, one it didn't finish too: they're still the Prompter's. One
 * string, so it's stable.
 */
function usePrompterNodes(panel: PrompterPanel<StudioSource> | null): string {
  return useSyncExternalStore(
    (l) => panel?.subscribe(l) ?? (() => {}),
    () => {
      const state = panel?.state;
      if (!state) return '';
      const asked = state.entries.findLastIndex((e) => e.kind === 'asked');
      return state.entries
        .slice(asked + 1)
        .flatMap((e) => (e.kind === 'change' ? e.nodes : []))
        .join(' ');
    },
  );
}

/** The scene's name on the scene view's band: "Scene 1: The kite", or "Scene 1" before it has one. */
export function sceneTitle(p: Production, scene: SceneId): string {
  const n = sceneNumber(p, scene);
  const heading = p.storyboard.cards.find((c) => c.id === scene)?.heading.trim() ?? '';
  return heading
    ? words.t('production.sceneView.titled', { n, heading })
    : words.t('storyboard.script.scene', { n });
}

/**
 * Undo and Redo for the scene view and the Code editor (`07-ux.md` section 7.5): the studio's one
 * history, so a step undoes here whichever tab made it. The keys work while the tab shows.
 */
function StageHistory({
  studio,
  onAnnounce,
  active,
}: {
  studio: Studio;
  onAnnounce: (text: string) => void;
  active: boolean;
}) {
  const history = useHistory(studio, onAnnounce, active);
  return (
    <div className="pr-toolbar" role="toolbar" aria-label={words.t('history.label')}>
      <HistoryButtons history={history} />
    </div>
  );
}

/**
 * The Production stage (`07-ux.md` section 7; WP7): the scene view with Rehearse (sections 7.2
 * and 7.4) above the Code editor, which stays closed until the scene is storyboarded (section
 * 1.4). The frame strip, Backstage's rail and editing the set-up join it as the stage's editing
 * contract (S3) lands.
 */
export function ProductionStage({
  production: p,
  scene,
  host,
  onGoToStoryboard,
  announcement,
  reveal = null,
  models,
  onAnnounce = () => {},
  active = true,
  saveFilm,
  makeStage,
  startWorker,
  frame = null,
  onPlaceChange,
  rehearsed = NONE_REHEARSED,
  onRehearsed,
  timings = NO_TIMINGS,
  onTimings,
  lengths = NO_LENGTHS,
  onPlayed,
  studio,
  onReveal,
  voices = null,
  editorDefault,
  allowImportedWithoutStoryboard = false,
  prompter,
  onSetUp,
  learner = null,
  report,
  taskCard,
  heldEditor = null,
  sounds,
  pictures = null,
  soundOut,
  view,
  onViewChange,
  onGoToBlock,
}: ProductionStageProps) {
  const voicesState = useSyncExternalStore(
    (l) => voices?.subscribe(l) ?? (() => {}),
    () => voices?.state ?? null,
  );
  const silentLines =
    voicesState?.status === 'unavailable'
      ? words.t('production.voices.unavailable')
      : voicesState &&
          voicesState.silent > 0 &&
          voicesState.status !== 'ask' &&
          voicesState.status !== 'downloading'
        ? words.plural('production.voices.silent', voicesState.silent)
        : null;
  const checks = scene ? storyboardChecks(p, scene) : [];
  const lastPlayed = useRef<PlayedScene | null>(null);
  // An imported Alice world arrives with code and no storyboard; a school may let it be coded as it is.
  const relaxed = allowImportedWithoutStoryboard && p.manifest.origin === 'alice';
  const open = scene !== null && (relaxed || checks.every((c) => c.done));
  // Code or Sound: the App's choice, or the stage's own in tests that give none.
  const [ownView, setOwnView] = useState<CodeView>('code');
  const soundHere = studio !== undefined && sounds !== undefined;
  // Rehearse's music and sounds: read by the scene view's player each time it needs them.
  const sceneSounds: SceneSounds | undefined =
    sounds && soundOut
      ? {
          out: () => soundOut.get(),
          film: sounds,
          timings,
          // The shelf's sounds a cue or block plays (spec 17 section 2b).
          ...(models ? { shelf: models.shelfBytes } : {}),
        }
      : undefined;
  const shelf = useMemo(
    () => (models ? { sounds: models.shelf, bytes: models.shelfBytes } : undefined),
    [models],
  );
  const shownView: CodeView = soundHere ? (view ?? ownView) : 'code';
  const changeView = (next: CodeView) => {
    setOwnView(next);
    onViewChange?.(next);
  };
  // The Prompter panel, open or folded to its rail: asking from the frame card opens it.
  const [prompterOpen, setPrompterOpen] = useState(true);
  const prompterState = useSyncExternalStore(
    (l) => prompter?.subscribe(l) ?? (() => {}),
    () => prompter?.state ?? null,
  );
  // A flag can be asked about while the Prompter is waiting for a question (11.6).
  const askAbout =
    prompter &&
    !taskCard &&
    prompterState &&
    prompterState.modes.includes('explain') &&
    ASKABLE.includes(prompterState.phase)
      ? (item: CheckItem, frameId: FrameId, number: string) => {
          studio?.seal();
          setPrompterOpen(true);
          prompter.setMode('explain');
          // The flag goes as data (`asked` in the check result), never in the question: its words
          // are saved in the film, so a shared film could make them say anything (spec 04, 11.6).
          void prompter.ask(words.t('production.check.askText', { frame: number }), {
            frame: frameId,
            item: item.id,
          });
        }
      : undefined;
  const [rehearsal, setRehearsal] = useState<RehearsalState | null>(null);
  const ask = useAskWho();
  // Where Rehearse is, read each frame by the Sound view's playhead (07-ux section 7.7).
  const clockRef = useRef<(() => number) | null>(null);
  const onClock = useCallback((read: (() => number) | null) => {
    clockRef.current = read;
  }, []);
  const status = rehearsal?.status ?? null;
  const rehearse = useMemo(
    () => (status === null ? null : { status, time: () => clockRef.current?.() ?? 0 }),
    [status],
  );
  // What the last add from Backstage said, when it couldn't.
  const [stageNote, setStageNote] = useState<string | null>(null);
  // What's chosen on the stage and in Objects in this scene, for the scene it was chosen in.
  const [choice, setChoice] = useState<{ scene: SceneId; target: EditTarget } | null>(null);
  const target = choice && choice.scene === scene ? choice.target : null;
  // A track's point can go, as when adding it is undone: then all of the track is chosen.
  const points =
    target && 'track' in target && scene !== null
      ? (tracksOf(p, scene).find((t) => t.id === target.track)?.points.length ?? 0)
      : 0;
  const chosen = useMemo<EditTarget | null>(
    () =>
      target && 'track' in target && target.point !== undefined && target.point >= points
        ? { track: target.track }
        : target,
    [target, points],
  );
  // Add a track, while its window is open, and what the last change to a track said.
  const [adding, setAdding] = useState<{ scene: SceneId; looking: LookingAt } | null>(null);
  const [trackNote, setTrackNote] = useState<string | null>(null);
  // The scene view's stage, for the Pose panel's hands and feet (7.16), and how many times it has
  // shown the set-up, so the panel asks it again after each load.
  const [poseStage, setPoseStage] = useState<{ stage: EditableStage; shown: number } | null>(null);
  // Set the stage from the storyboard (WP10.10): what it shows that the stage doesn't have yet.
  const planBackstage = useMemo<PlanBackstage | null>(
    () =>
      models
        ? {
            item: (id) => models.item(id as BackstageId),
            backdrops: models.catalogue.filter((i) => i.section === 'backdrops'),
          }
        : null,
    [models],
  );
  const plan = useMemo(
    () =>
      studio && planBackstage && scene !== null && studio.readOnly === null
        ? storyboardPlan(p, scene, planBackstage)
        : [],
    [p, scene, planBackstage, studio],
  );
  // The offer, asked again by Set up from storyboard, for the scene it was asked in.
  const [asking, setAsking] = useState<SceneId | null>(null);
  const [, setAnswers] = useState(0);
  // Not asked about a scene that's settled: answered, or finished work (`setUpOffers`).
  const settled = studio && scene !== null ? setUpOffers(studio.session).get(scene) : undefined;
  // Cast the storyboard has gained since then: offered on their own.
  const newCast = settled
    ? plan.filter((x) => x.kind === 'object' && x.section === 'cast' && !settled.has(modelKey(x)))
    : [];
  // Offered unasked only for something the stage doesn't have (07-ux section 4): the camera alone
  // waits for Set up from storyboard, as a coded film's first shot often moves it (a story starter's).
  const lacks = plan.some((x) => x.kind !== 'camera');
  const offer = asking === scene || (!settled && lacks) ? plan : newCast;
  const again = offer === newCast;
  const answer = () => {
    if (!studio || scene === null) return;
    setUpOffers(studio.session).set(scene, sketchedModels(p, scene));
    setAsking(null);
    setAnswers((n) => n + 1);
  };
  const placeChosen = (chosen: ReadonlySet<string>) => {
    if (!studio || scene === null || !planBackstage) return;
    const n = numberOfScene(p, scene);
    const now = studio.production;
    const these = chosenPlan(now, scene, planBackstage, offer, chosen);
    const placed = placeFromStoryboard(
      now,
      scene,
      these,
      words.t('production.fromStoryboard.step', { n }),
    );
    answer();
    if (!placed.ok) return setStageNote(refusalWords(placed.refusal, placed.name));
    const done = studio.step(placed.step);
    if (!done.ok) return setStageNote(done.reason);
    setStageNote(null);
    onAnnounce(words.plural('production.fromStoryboard.placed', these.length));
  };
  // The object being given another model, and its scene: a change of scene closes it.
  const [another, setAnother] = useState<{ scene: SceneId; name: string } | null>(null);
  const hasFrames = scene !== null && sceneFrames(p, scene).length > 0;
  const choose = (target: EditTarget | null) => {
    setTrackNote(null);
    setChoice(target && scene !== null ? { scene, target } : null);
    // Its place, size and colour are in Objects in this scene.
    if (target) stageFolds.open('objects', true);
  };
  // Only a change in what's marked gives the editor new marks.
  const running = rehearsal?.running;
  const error = rehearsal?.error;
  const marks = useMemo(() => marksOf(rehearsal, ask), [running, error, ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const editorRef = useRef<{ selection(): readonly NodeId[] } | null>(null);
  const chosenBlock = useChosenBlock(editorRef);
  // The current frame, when it's this scene's, and its links marked on the blocks (WP10.8).
  const current = p.frames.find((f) => f.id === frame && f.scene === scene) ?? null;
  const frameNumber =
    current && scene !== null
      ? `${numberOfScene(p, scene)}.${sceneFrames(p, scene).findIndex((f) => f.id === current.id) + 1}`
      : '';
  const linked = current ? liveLinks(p, current).join(' ') : '';
  // What plan steps are changed against beyond the panel's own choices: the scene's lines.
  const stepWorld = useMemo<StepWorld | null>(() => {
    if (scene === null) return null;
    return {
      lines: p.script
        .filter((l) => l.scene === scene)
        .map((l) => ({ id: l.id, words: l.character ? `${l.character}: ${l.text}` : l.text })),
      // An object's class, so a joint reads by its joint map ("penguin’s mouth").
      classOf: (name: string) =>
        p.scenes.find((s) => s.id === scene)?.setup.objects.find((o) => o.id === name)?.class ??
        null,
    };
  }, [p, scene]);
  // The blocks the Prompter's request added, marked as they land (spec 04 section 6.1, step 8).
  const built = usePrompterNodes(prompter ?? null);
  const highlights = useMemo(() => {
    const withLinks = linked
      ? { ...marks, link: linked.split(' ').map((n) => ({ node: n as NodeId })) }
      : marks;
    return built
      ? { ...withLinks, prompter: built.split(' ').map((n) => ({ node: n as NodeId })) }
      : withLinks;
  }, [marks, linked, built]);
  const setup = scene ? p.scenes.find((s) => s.id === scene)?.setup : undefined;
  const unavailable = !open
    ? words.t('production.rehearse.codeClosed')
    : (setup?.objects.length ?? 0) === 0
      ? words.t('production.rehearse.empty')
      : null;
  const use = (item: BackstageItem, ground: Vec3 | null = null) => {
    if (!studio || scene === null) return;
    const now = studio.production;
    const setup = now.scenes.find((s) => s.id === scene)?.setup;
    if (!setup) return;
    if (item.section === 'backdrops') {
      const part = partOfBackdrop(item);
      // No shipped backdrop comes here (`backdrops.test.ts`); a new kind mustn't pass in silence.
      if (!part) return setStageNote(words.t('production.objects.notDone'));
      studio.commit(
        words.t('production.backstage.useStep', {
          name: item.displayName,
          part: words.t(`production.backstage.part.${part}`),
        }),
        withChosenBackdrop(now, scene, part, item.id),
      );
      setStageNote(null);
      return;
    }
    // Where it was dropped, or in front of the camera for Add and Enter.
    const at = ground
      ? facingCamera(setup.camera.transform, ground)
      : inFrontOfCamera(setup.camera.transform, setup.objects.length);
    put(
      {
        model: item.id,
        class: item.class,
        name: item.displayName,
        // Of the learner's class for the model once there is one, so it has its moves (0074).
        type: newObjectType(now, { model: item.id, class: item.class, name: item.displayName }),
        transform: item.light ? asNewLight(at, item.light.kind) : at,
      },
      ground ? 'dropped' : 'added',
    );
  };

  /** A simple shape, on the ground in front of the camera, or 3D text, in the middle of its view. */
  const addMade = (model: StandIn, name: string, text?: string) => {
    if (!studio || scene === null) return;
    const now = studio.production;
    const setup = now.scenes.find((s) => s.id === scene)?.setup;
    const shape = shapeOf(model);
    if (!setup || !shape) return;
    const camera = setup.camera.transform;
    const cls = classOfShape(shape);
    const at = freeInFront(
      camera,
      setup.objects.map((o) => o.transform),
    );
    put(
      {
        model,
        class: cls,
        name,
        type: newObjectType(now, { model, class: cls, name: model.standIn }),
        transform:
          cls === 'Text'
            ? inTheView(camera, TEXT_TALL, setup.objects.filter((o) => o.class === cls).length)
            : // A ball's own place is its middle: it would be half in the ground.
              { ...at, position: { ...at.position, y: originHeight(model) } },
        ...(text === undefined ? {} : { text }),
      },
      'added',
    );
  };

  /** One new object, as one undo step, chosen so its handles show where it landed. */
  const put = (object: NewObject, how: 'added' | 'dropped') => {
    if (!studio || scene === null) return;
    const name = objectName(studio.production, scene, object.name);
    if (!name) return;
    const result = addObject(
      studio.production,
      scene,
      object,
      words.t('production.backstage.addStep', { name }),
    );
    if (!result.ok) return setStageNote(refusalWords(result.refusal, name));
    const done = studio.step(result.step);
    if (!done.ok) return setStageNote(done.reason);
    setStageNote(null);
    choose({ object: name as ObjectId });
    onAnnounce(
      object.text === undefined
        ? words.t(`production.backstage.${how}`, { name })
        : words.t('production.backstage.addedText', { name, words: shortened(object.text) }),
    );
  };

  /** Set up from storyboard, under the view, once the offer above it has gone. */
  const offersSetUp = !!studio && studio.readOnly === null && hasFrames && offer.length === 0;

  const addTheTrack = (line: TrackLine, rails: boolean) => {
    setAdding(null);
    if (!studio || scene === null) return;
    const added = addTrack(studio.production, scene, line, rails, (name) =>
      words.t('production.track.addStep', { name }),
    );
    if (!added.ok) return setStageNote(refusalWords(added.refusal));
    const done = studio.step(added.step);
    if (!done.ok) return setStageNote(done.reason);
    setStageNote(null);
    choose({ track: added.name });
    onAnnounce(words.t('production.track.added', { name: added.name }));
  };

  return (
    <div className="pr">
      {/* The frame strip, with Undo and Redo at its end, so they take no row of their own. */}
      <div className="pr-head">
        {onPlaceChange && (
          <ProductionFrames
            production={p}
            frame={frame}
            rehearsed={rehearsed}
            onPlaceChange={onPlaceChange}
          />
        )}
        {studio && <StageHistory studio={studio} onAnnounce={onAnnounce} active={active} />}
      </div>
      <div className="pr-work">
        <div className="pr-main">
          {voices && <VoicesDownload voices={voices} />}
          {stageNote && <NeutralNote>{stageNote}</NeutralNote>}
          {offer.length > 0 && scene !== null && (
            <StoryboardSetup
              key={`${scene}:${again}`}
              plan={offer}
              again={again}
              frameNumber={`${numberOfScene(p, scene)}.1`}
              onPlace={placeChosen}
              onNotNow={answer}
            />
          )}
          <div className="pr-top">
            {studio && models && scene !== null && (
              <BackstageRail
                film={studio.session}
                catalogue={models.catalogue}
                thumbnail={(id) => models.thumbnail(id)}
                readThumbnail={models.readThumbnail}
                canAdd={studio.readOnly === null}
                onUse={(item) => use(item)}
                billboard={{
                  label: words.t('production.backstage.addNamed', {
                    name: words.t('production.backstage.a.billboard'),
                  }),
                  onAdd: () => addMade(newShape('billboard'), 'billboard'),
                }}
                textAndShapes={
                  isInteractive(p)
                    ? {
                        onShape: (shape) => {
                          const model = newShape(shape);
                          addMade(model, model.standIn);
                        },
                        onText: (text) =>
                          addMade(
                            {
                              standIn: words.t('production.backstage.text'),
                              shape: 'text',
                              size: {
                                ...STARTING_SIZE.text,
                                y: TEXT_TALL,
                                z: STARTING_SIZE.text.z * TEXT_TALL,
                              },
                            },
                            'text',
                            text,
                          ),
                        shapeLabel: (name) => words.t('production.backstage.addNamed', { name }),
                        textLabel: words.t('production.backstage.addText'),
                        textLimit: TEXT_MODEL_LENGTH,
                        textAtLimit: words.t('production.backstage.textAtLimit'),
                        multiline: true,
                      }
                    : undefined
                }
              />
            )}
            {scene !== null && models && (
              // The same height as the scene view, band and all, so nothing below moves as it loads.
              <Suspense
                fallback={
                  // Built from the view's own parts, switched off, so their heights match: a
                  // placeholder shorter than the view moved the Code switch under a click (#739).
                  <div className="pr-scene" aria-hidden="true" inert>
                    <div className="pr-scene-band">
                      <h2 className="pr-scene-title">{sceneTitle(p, scene)}</h2>
                      <div className="pr-scene-controls pr-scene-controls-waiting" />
                    </div>
                    {unavailable && <p className="pr-scene-why">{unavailable}</p>}
                    <div className="pr-scene-view" />
                    <div className="pr-scene-tools">
                      <Segmented
                        label={words.t('production.view.label')}
                        isDisabled
                        options={[
                          { id: 'camera', label: words.t('production.view.camera') },
                          { id: 'look', label: words.t('production.view.look') },
                        ]}
                        value="camera"
                        onChange={() => {}}
                      />
                      <div className="pr-scene-controls">
                        <Button variant="secondary" icon="keep" isDisabled>
                          {words.t('production.view.addMarker')}
                        </Button>
                        <Button variant="secondary" icon="gesture" isDisabled>
                          {words.t('production.track.add')}
                        </Button>
                      </div>
                      {offersSetUp && (
                        <Button variant="secondary" icon="groups" isDisabled>
                          {words.t('production.fromStoryboard.button')}
                        </Button>
                      )}
                      <p className="pr-in-shot" />
                    </div>
                  </div>
                }
              >
                <SceneView
                  production={p}
                  scene={scene}
                  title={sceneTitle(p, scene)}
                  models={models}
                  unavailable={unavailable}
                  selectedBlock={() => editorRef.current?.selection()[0] ?? null}
                  onClock={onClock}
                  onRehearsal={(state) => {
                    setRehearsal(state);
                    // A whole run's timing is kept for the Sound view, until the next one.
                    if (onTimings && state.timing?.whole) {
                      const kept = withTiming(timings, p, scene, state.timing);
                      if (kept !== timings) onTimings(kept);
                    }
                    // Once for each run: how long the scene's own blocks took.
                    if (state.played && state.played !== lastPlayed.current) {
                      lastPlayed.current = state.played;
                      onPlayed?.(state.played);
                    }
                    // The frames this run has reached are Rehearsed until they change (section 2.3).
                    if (!onRehearsed) return;
                    const reached = framesReached(
                      p,
                      scene,
                      state.ran,
                      state.status === 'ended' && state.reachedEnd,
                    );
                    const next = withRehearsed(rehearsed, p, reached);
                    if (next !== rehearsed) onRehearsed(next);
                  }}
                  onAnnounce={onAnnounce}
                  {...(onReveal ? { onGoToBlock: onReveal } : {})}
                  active={active}
                  saveFilm={saveFilm}
                  {...(makeStage ? { makeStage } : {})}
                  {...(startWorker ? { startWorker } : {})}
                  speaker={voices ?? undefined}
                  silentLines={silentLines}
                  sounds={sceneSounds}
                  chosen={chosen}
                  onChoose={choose}
                  {...(offersSetUp
                    ? {
                        onSetUp: () => {
                          if (plan.length > 0) return setAsking(scene);
                          setStageNote(words.t('production.fromStoryboard.nothing'));
                        },
                      }
                    : {})}
                  canEdit={!!studio && studio.readOnly === null}
                  emptyBoards={
                    pictures?.canAdd && studio?.readOnly === null
                      ? words.t('billboard.bestSizeBoard')
                      : null
                  }
                  onEditable={(stage, shown) => setPoseStage(stage ? { stage, shown } : null)}
                  onMoved={(target, transform) => {
                    if (!studio) return;
                    const step = moved(studio.production, scene, target, transform);
                    if (step) studio.commit(step.label, step.next);
                  }}
                  onDropModel={(id, ground) => {
                    const item = models.catalogue.find((i) => i.id === id);
                    if (item) use(item, ground);
                  }}
                  onAddMarker={(transform) => {
                    if (!studio) return;
                    const added = addMarker(studio.production, scene, transform, (name) =>
                      words.t('production.view.addMarkerStep', { name }),
                    );
                    if (!added.ok || !studio.step(added.step).ok) return;
                    choose({ marker: added.name });
                    onAnnounce(words.t('production.view.markerAdded', { name: added.name }));
                  }}
                  onAddTrack={(looking) => setAdding({ scene, looking })}
                  onTrack={({ did, target, track, stopped }) => {
                    if (!studio) return;
                    const name = target.track;
                    const step = {
                      movedPoint: 'production.track.movePointStep',
                      movedTrack: 'production.track.moveAllStep',
                      addedPoint: 'production.track.addPointStep',
                    } as const;
                    const all = tracksOf(studio.production, scene);
                    const was = all.find((t) => t.id === name);
                    const kept =
                      did === 'addedPoint' || !was
                        ? { track, stopped }
                        : keptDrag(was, track, target.point, stopped, otherMetres(all, name));
                    // A plus with no room for a point gives the track back as it was.
                    const refused = did === 'addedPoint' && stopped !== null;
                    if (kept.track !== track)
                      poseStage?.stage.setTrack(name, { ...track, ...kept.track });
                    if (!refused)
                      writeTrack(
                        studio,
                        scene,
                        name,
                        words.t(step[did], { name }),
                        kept.track,
                        track.rails,
                      );
                    choose(target);
                    if (refused && stopped !== 'points')
                      setTrackNote(words.t(`production.track.refused.${stopped}`));
                    else if (kept.stopped)
                      setTrackNote(
                        stoppedWords(
                          kept.stopped,
                          target.point === undefined
                            ? name
                            : words.t('production.track.pointName', { n: target.point + 1 }),
                        ),
                      );
                  }}
                  onCameraStepped={(transform, step) => {
                    if (!studio) return;
                    studio.commit(
                      words.t(`production.view.cameraStepped.${step}`),
                      withCamera(studio.production, scene, transform),
                    );
                  }}
                  onMoveCamera={(transform) => {
                    if (!studio) return;
                    studio.commit(
                      words.t('production.view.cameraStep'),
                      withCamera(studio.production, scene, transform),
                    );
                    onAnnounce(words.t('production.view.cameraMoved'));
                  }}
                />
              </Suspense>
            )}
            {studio && models && scene !== null && (
              <div className="pr-side">
                <ObjectsPanel
                  studio={studio}
                  scene={scene}
                  chosen={keyOf(chosen)}
                  onChoose={(key) => choose(targetOf(key))}
                  trackChoice={{
                    point: chosen && 'track' in chosen ? (chosen.point ?? null) : null,
                    onPoint: (track, point) =>
                      choose(point === null ? { track } : { track, point }),
                    note: trackNote,
                    onNote: setTrackNote,
                  }}
                  pictures={pictures}
                  onAnnounce={onAnnounce}
                  poseStage={poseStage?.stage ?? null}
                  poseShown={poseStage?.shown ?? 0}
                  poseJoints={(o) =>
                    typeof o.model === 'string'
                      ? poseJoints(o.class, models.item(o.model)?.joints)
                      : []
                  }
                  lightOf={(o) =>
                    typeof o.model === 'string' ? (models.item(o.model)?.light ?? null) : null
                  }
                  takesPaint={(o) => typeof o.model !== 'string' || !models.item(o.model)?.glows}
                  onAnother={(name) => setAnother({ scene, name })}
                  isPerson={(o) =>
                    typeof o.model === 'string' &&
                    (models.item(o.model)?.themes.some((t) => PEOPLE_THEMES.has(t)) ?? false)
                  }
                  {...(onReveal ? { onReveal } : {})}
                  modelName={(o) =>
                    typeof o.model === 'string'
                      ? (models.item(o.model)?.displayName ?? null)
                      : (shapeName(o) ??
                        words.t('production.objects.standIn', { kind: o.model.standIn }))
                  }
                />
                {adding?.scene === scene && (
                  <AddTrackDialog
                    tracks={tracksOf(p, scene)}
                    looking={adding.looking}
                    onAdd={addTheTrack}
                    onClose={() => setAdding(null)}
                  />
                )}
                {another?.scene === scene && (
                  <AnotherModelDialog
                    studio={studio}
                    scene={scene}
                    name={another.name}
                    catalogue={models.catalogue}
                    thumbnail={(id) => models.thumbnail(id)}
                    readThumbnail={models.readThumbnail}
                    onAnnounce={onAnnounce}
                    onReveal={onReveal}
                    onClose={() => setAnother(null)}
                  />
                )}
                <SceneSettings studio={studio} scene={scene} />
                <section className="pr-scene-length" aria-label={words.t('production.sceneLength')}>
                  <SceneLength
                    key={scene}
                    production={p}
                    scene={scene}
                    lengths={lengths}
                    readOnly={studio.readOnly !== null}
                    help="shown"
                    onPlan={studio.commit}
                    onAnnounce={onAnnounce}
                  />
                  {current && (
                    <FrameLength
                      production={p}
                      frame={current}
                      number={frameNumber}
                      label={words.t('production.frameLength', { number: frameNumber })}
                      isDisabled={studio.readOnly !== null}
                      onChange={studio.commit}
                      onLeave={studio.seal}
                    />
                  )}
                </section>
                {/* The browser version says so where the Prompter would be (12b), in the side
                    column, so the code below keeps its height. */}
                {prompter === null && !taskCard && (
                  <NeutralNote>{uiMessages.t('note.prompterNotInBrowser')}</NeutralNote>
                )}
                {frame && open && (
                  <FrameCheckArea
                    studio={studio}
                    models={models}
                    frameId={frame}
                    makeStage={makeStage}
                    startWorker={startWorker}
                    onReveal={(node) => onReveal?.(node)}
                    host={host}
                    onAsk={askAbout}
                    onPlayed={onPlayed}
                    rehearsing={status === 'starting' || status === 'playing'}
                    onShowFrame={() => {
                      const chosen = p.frames.find((f) => f.id === frame);
                      if (chosen) onPlaceChange?.({ scene: chosen.scene, frame: chosen.id });
                      onGoToStoryboard();
                    }}
                  />
                )}
              </div>
            )}
          </div>
          {scene === null ? (
            <div className="pr-closed">
              <p>{words.t('production.noScene')}</p>
              <Button variant="secondary" icon="draw" onPress={onGoToStoryboard}>
                {words.t('production.closed.goToStoryboard')}
              </Button>
            </div>
          ) : open ? (
            <>
              {soundHere && (
                <div className="pr-view-switch">
                  <Segmented
                    label={words.t('production.view')}
                    options={(['code', 'sound'] as const).map((id) => ({
                      id,
                      label: words.t(`production.view.${id}`),
                      icon: id === 'code' ? 'extension' : 'music_note',
                    }))}
                    value={shownView}
                    onChange={changeView}
                  />
                </div>
              )}
              {/* Sound lies over the Code editor, which keeps its place, and its size, behind it. */}
              <div className="pr-code-area">
                <div className="pr-code-layer" inert={shownView === 'sound'}>
                  {studio && current && (
                    <FrameLinks
                      production={p}
                      frame={current}
                      number={frameNumber}
                      readOnly={studio.readOnly !== null}
                      chosen={chosenBlock}
                      onLink={(block, link) => {
                        const next = withLink(studio.production, current.id, block, link);
                        if (next === studio.production) return;
                        const n = frameNumber;
                        studio.commit(
                          words.t(
                            link ? 'production.links.linkStep' : 'production.links.unlinkStep',
                            {
                              n,
                            },
                          ),
                          next,
                        );
                        onAnnounce(
                          words.t(link ? 'production.links.linked' : 'production.links.unlinked', {
                            n,
                          }),
                        );
                      }}
                    />
                  )}
                  <CodeEditor
                    production={p}
                    scene={scene}
                    host={host}
                    {...(studio && studio.readOnly === null
                      ? {
                          onInteractive: () => {
                            studio.commit(
                              words.t('step.filmKind.interactive'),
                              withFilmKind(p, 'interactive'),
                            );
                            onAnnounce(words.t('filmKind.nowInteractive'));
                          },
                        }
                      : {})}
                    key={reveal ? `reveal-${reveal.n}` : 'code'}
                    reveal={reveal?.node ?? null}
                    highlights={highlights}
                    editorRef={editorRef}
                    {...(editorDefault ? { editorDefault } : {})}
                    held={heldEditor}
                    modelName={(id) => models?.item(id)?.displayName ?? null}
                    {...(onReveal ? { onReveal } : {})}
                    shelf={shelf}
                    {...(models
                      ? { modelItem: models.item, modelPicture: (id) => models.thumbnail(id) }
                      : {})}
                  />
                </div>
                {shownView === 'sound' && studio && sounds && (
                  <div className="pr-sound-layer">
                    <Suspense fallback={null}>
                      <SoundView
                        studio={studio}
                        readOnly={studio.readOnly !== null}
                        sounds={sounds}
                        onAnnounce={onAnnounce}
                        scene={scene}
                        timing={timingOf(timings, p, scene)}
                        rehearse={rehearse}
                        shelf={shelf}
                        onGoToScene={
                          onPlaceChange && ((at) => onPlaceChange({ scene: at, frame: null }))
                        }
                        onGoToBlock={(at, node) => {
                          changeView('code');
                          onGoToBlock?.(at, node);
                        }}
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            </>
          ) : (
            <section className="pr-closed" aria-labelledby="pr-closed-title">
              <h2 id="pr-closed-title" className="pr-closed-title">
                {words.t('production.closed.title', {
                  scene: words
                    .t('storyboard.script.scene', { n: sceneNumber(p, scene) })
                    .toLowerCase(),
                })}
              </h2>
              <p>{words.t('production.closed.why')}</p>
              <ul className="pr-checklist">
                {checks.map((c) => (
                  <li key={c.label} className="pr-check" data-done={c.done || undefined}>
                    <Icon
                      name={c.done ? 'check_circle' : 'radio_button_unchecked'}
                      filled={c.done}
                    />
                    <span>{c.label}</span>
                    <span className="pr-check-state">
                      {words.t(c.done ? 'production.closed.done' : 'production.closed.todo')}
                    </span>
                  </li>
                ))}
              </ul>
              <Button variant="primary" icon="draw" onPress={onGoToStoryboard}>
                {words.t('production.closed.goToStoryboard')}
              </Button>
            </section>
          )}
        </div>
        {taskCard}
        {prompter && !taskCard && (
          <PrompterAside
            panel={prompter}
            {...(onSetUp ? { onSetUp } : {})}
            learner={learner}
            {...(report ?? {})}
            frame={current ? { id: current.id, number: frameNumber } : null}
            open={prompterOpen}
            onOpenChange={setPrompterOpen}
            onAnnounce={onAnnounce}
            canChange={!studio || studio.readOnly === null}
            {...(studio ? { seal: studio.seal } : {})}
            {...(stepWorld ? { world: stepWorld } : {})}
          />
        )}
      </div>
      {/* React Aria's mark for a live announcer: its modals make the rest of the page inert, and
          this must still be heard, as at Repeat…, which opens Change step as it speaks. */}
      <p className="ss-visually-hidden" aria-live="polite" data-live-announcer="true">
        {announcement}
      </p>
    </div>
  );
}
