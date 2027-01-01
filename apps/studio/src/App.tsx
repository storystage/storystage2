import type { NodeId } from '@storystage/ast';
import {
  FILE_LIMIT,
  browserHost,
  type BackupInfo,
  type HostInterface,
  type ProductionInfo,
  type Pupil,
  type PupilFolder,
  type UnreadProduction,
} from '@storystage/host';
import {
  ProductionSaver,
  type SaveProblem,
  isInteractive,
  mixOf,
  openFromFolder,
  openFromPicker,
  openProduction,
  redrawPicture,
  saveCopy,
  usedPictures,
  type FilmKind,
  type OpenedProduction,
  type Production,
  type ProductionFiles,
} from '@storystage/production';
import { Button, NeutralNote, ThemeRoot, messages, type Mode } from '@storystage/ui';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { importAliceInWorker, type ImportWorker } from '@storystage/a3p-import/worker-client';
import type { ImportReport } from '@storystage/a3p-import';
import { asksOf, fileMark, filmModelAsks, soundsOf, type AliceAsk } from './lesson/aliceAsk.ts';
import { drawingOf, modelFileOf } from './lesson/aliceFrame.ts';
import { AliceLicences } from './lesson/AliceLicences.tsx';
import { AliceOpening, type AliceProgress } from './lesson/AliceOpening.tsx';
import { AliceReport } from './lesson/AliceReport.tsx';
import { hasCaptions } from './lesson/aliceReportText.ts';
import { aliceModelSource, startAliceWorker, usedModelIds } from './lesson/aliceWorker.ts';
import { filmOfKind } from './filmKind/filmKind.ts';
import { FilmMenu, type FilmAction } from './lesson/FilmMenu.tsx';
import { AskWhoContext, askWho } from './lesson/askWho.ts';
import { FilmList, FolderProblem, NamePage, OpenProblem } from './lesson/LessonPages.tsx';
import { UnopenedFilm } from './lesson/UnopenedFilm.tsx';
import { NewFilm } from './lesson/NewFilm.tsx';
import { loadStarters, starterBytes, type Starter } from './lesson/starters.ts';
import { classPacking } from './lesson/packing.ts';
import { useClosing } from './lesson/Closing.tsx';
import { useSaving, type OpenFilm } from './lesson/useSaving.ts';
import { updatedMessage } from './lesson/updatedFilm.ts';
import { useStorageKept } from './lesson/useStorageKept.ts';
import { NONE_REHEARSED, type Rehearsed } from './production/frameProgress.ts';
import { useSceneLengths } from './lengths/useSceneLengths.ts';
import { NO_TIMINGS, type RunTimings } from './production/runTiming.ts';
import { ProductionStage, type CodeView } from './production/ProductionStage.tsx';
import { FilmPictures, packingPictures } from './picture/filmPictures.ts';
import { lostPicturesMessage } from './picture/lostPictures.ts';
import { FilmSounds, packingSounds } from './sound/filmSounds.ts';
import { readSound } from './sound/readSound.ts';
import { StudioSoundOut } from './sound/rehearseSounds.ts';
import { usePrompter } from './prompter/usePrompter.ts';
import { usePrompterSetup } from './prompter/usePrompterSetup.tsx';
import { StudyBar, StudyQuestion } from './study/StudyBar.tsx';
import { QuestionsDialog, TaskCard, TasksDialog, useStudyTasks } from './study/StudyTasks.tsx';
import { useStudy } from './study/useStudy.ts';
import { StageHistory } from './history.tsx';
import { useEditorHost } from './production/editorHost.ts';
import { ClassSetup } from './settings/ClassSetup.tsx';
import { LearnPanel } from './learn/LearnPanel.tsx';
import { StepCard } from './learn/StepCard.tsx';
import { TipBubble } from './learn/TipBubble.tsx';
import { useGuide } from './learn/useGuide.ts';
import { useTips } from './learn/useTips.ts';
import { AboutCard } from './settings/AboutCard.tsx';
import { HelpCard } from './settings/HelpCard.tsx';
import { AccessibilityCard } from './settings/AccessibilityCard.tsx';
import { ReportProblemCard } from './settings/ReportProblemCard.tsx';
import { GamepadCard } from './settings/GamepadCard.tsx';
import { SettingsFromContext, settingsFrom } from './settings/settingsFrom.ts';
import { PrompterUseCard } from './settings/PrompterUse.tsx';
import { SettingsInForceCard, SettingsInForceMark } from './settings/SettingsInForceCard.tsx';
import { SettingsTabs } from './settings/SettingsTabs.tsx';
import { SelfTestCard } from './settings/SelfTestCard.tsx';
import {
  UpdateMark,
  UpdateNotice,
  WithUpdates,
  thisVersionHasAFault,
  useCloseToUpdate,
} from './settings/Updates.tsx';
import { useAppearance } from './settings/appearance.ts';
import { lookForFilms, type Unopened } from './settings/unopened.ts';
import type { ExportJob, ExportJobState } from '@storystage/screening';
import { exportSlot } from './screening/exportSlot.ts';
import { placeKeeper } from './screening/useSavedPlace.ts';
import { Shell, type Overlay } from './shell/Shell.tsx';
import type { LicenceFields } from './sound/SoundLicence.tsx';
import { TalkToType, TalkToTypeCard, type DictationMaker } from './speech/talkToType.tsx';
import { useModelSource } from './stage/useModelSource.ts';
import { useVoices } from './speech/useVoices.ts';
import { VoicesDownload } from './speech/VoicesDownload.tsx';
import { accentSetting } from './speech/accentSetting.ts';
import { KOKORO_PLACES, KOKORO_RATE } from './speech/kokoroPlaces.ts';
import { readingVoice, ReadingVoiceContext } from './speech/readingVoice.ts';
import { SharedEngine } from './speech/sharedEngine.ts';
import { VoicesCard } from './speech/VoicesCard.tsx';
import type { VoicesOptions } from './speech/voices.ts';
import { words } from './strings.ts';
import { newProduction } from './storyboard/edits.ts';
import { NOWHERE, currentPlace, type Place } from './storyboard/place.ts';
import { Storyboard } from './storyboard/Storyboard.tsx';
import { SketchSourceProvider, type SketchSource } from './storyboard/sketchSource.tsx';
import { useStudio } from './studio.ts';
import { acceptFor } from './fileInputs.ts';

/** Where the lesson is (`07-ux.md` section 9.1): before the studio, or in it. */
type Phase =
  | { readonly kind: 'starting' }
  | { readonly kind: 'names'; readonly pupils: readonly Pupil[]; readonly problem?: string }
  | { readonly kind: 'unavailable'; readonly message: string }
  | {
      readonly kind: 'films';
      readonly films: readonly ProductionInfo[];
      readonly unopened: Unopened;
    }
  | { readonly kind: 'unopened'; readonly film: UnreadProduction }
  | {
      readonly kind: 'problem';
      readonly key: string;
      readonly message: string;
      readonly backups: readonly BackupInfo[] | null;
    }
  | { readonly kind: 'settings' }
  | { readonly kind: 'studio' };

const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };

const NO_EXPORT: ExportJobState = { kind: 'idle' };

/**
 * What the header says about an export, while the learner isn't looking at its dialog: running,
 * finished but not saved, or stopped. Nothing once it's saved, or before one starts.
 */
export function exportActivity(state: ExportJobState): { label: string; short: string } | null {
  if (state.kind === 'running') {
    const percent = Math.floor(state.fraction * 100);
    return {
      label: words.t('exportHeader.running', { percent }),
      short: words.t('exportHeader.percent', { percent }),
    };
  }
  if (state.kind === 'unsaved')
    return {
      label: words.t('exportHeader.unsaved'),
      short: words.t('exportHeader.save'),
    };
  if (state.kind === 'failed' || state.kind === 'refused')
    return {
      label: words.t('exportHeader.stopped'),
      short: words.t('exportHeader.stoppedShort'),
    };
  return null;
}

/**
 * The Screening tab (S2), loaded when it's first opened, so Babylon.js, the runtime's worker and
 * the encoder aren't in the studio's first download.
 */
const ScreeningTab = lazy(() =>
  import('./screening/ScreeningTab.tsx').then((m) => ({ default: m.ScreeningTab })),
);

/** Whether this browser has shown the browser version's note about where films are kept. */
const BROWSER_NOTE = 'storystage.browserNote';
function browserNoteShown(): boolean {
  try {
    return window.localStorage.getItem(BROWSER_NOTE) === 'shown';
  } catch {
    return true;
  }
}
function rememberBrowserNote() {
  try {
    window.localStorage.setItem(BROWSER_NOTE, 'shown');
  } catch {
    // A browser that keeps nothing shows the note again next time, which is harmless.
  }
}

/**
 * Which class models a film uses that this device doesn't have, by name: the last part of each id
 * (`class/Biped/big-robot` is "big robot"), up to three, then how many more (S4's review of #280).
 */
export function missingWords(ids: readonly string[]): string {
  const names = ids.map((id) => (id.split('/').pop() ?? id).replace(/-/g, ' '));
  const shown = names.slice(0, 3).join(', ');
  const more = names.length - 3;
  return words.t('save.missing', {
    names: more > 0 ? words.plural('save.missingMore', more, { names: shown }) : shown,
  });
}

/** The host's `FileError` code, if `error` is one. */
const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;

/** Why the class list or a films' folder couldn't be opened, in plain words. */
const folderProblem = (error: unknown, atHome: boolean) =>
  codeOf(error) === 'full'
    ? askWho(words.t('lesson.folderFull'), atHome)
    : words.t('lesson.folderProblem');

/** An Alice world as it came in, ready to open as a film. */
interface AliceWorld {
  readonly production: Production;
  readonly files: ProductionFiles;
  readonly report: ImportReport;
  /** The names of the models that came with it. */
  readonly models: readonly string[];
}

/** Opening an Alice world, one dialog at a time: it's coming in, then the licences, then the report. */
type AliceStep =
  // No `stop` once it's being saved as a film: that can't be cancelled part-way.
  | { readonly kind: 'opening'; readonly progress: AliceProgress; readonly stop?: () => void }
  | {
      readonly kind: 'asking';
      readonly world: AliceWorld;
      readonly asks: readonly AliceAsk[];
      /** Which file it came from (`fileMark`), for its answers to be kept by. */
      readonly file: string | null;
      /** What was answered before, for the same file. */
      readonly kept?: readonly LicenceFields[] | undefined;
      /** The film open before it couldn't be saved, so the questions are back. */
      readonly notSaved?: boolean;
    }
  | {
      readonly kind: 'report';
      readonly title: string;
      readonly filmKind: FilmKind;
      readonly captions: boolean;
      readonly report: ImportReport;
      readonly models: readonly string[];
      readonly sounds: readonly string[];
      readonly pictures: number;
    };

/** A film as opened, with its kept sounds' names when the folder gave them (S4's #711). */
type OpenedFilm = OpenedProduction & { readonly soundNames?: ReadonlyMap<string, string> };

/** A film the folder couldn't read opens as broken, with S4's words for why. */
function unavailableAsBroken(result: Awaited<ReturnType<typeof openFromFolder>>): OpenedFilm {
  return result.status === 'unavailable'
    ? { status: 'broken', message: result.problem.message, problems: [result.problem.code] }
    : result;
}

/** What the studio can be given; only the host outside tests. */
interface AppProps {
  start?: Production;
  host?: HostInterface;
  /** A fresh worker for opening an Alice world; tests pass their own. */
  startAlice?: () => ImportWorker;
  /** Talk to type's one `Dictation`; tests pass a fake. */
  makeDictation?: DictationMaker;
  /** Speak lines' engine and sound; tests pass fakes. */
  makeVoices?: VoicesOptions;
}

/** The studio, whose lines know whose settings are in force (spec 05 section 3.9). */
export function App(props: AppProps) {
  return (
    <SettingsFromContext value={settingsFrom((props.host ?? browserHost).policy)}>
      <StudioApp {...props} />
    </SettingsFromContext>
  );
}

/**
 * The studio. A lesson starts on the name page and the pupil's films (07-ux section 9), then
 * the three tabs on the production's own session (`studio.ts`), saved into the pupil's folder as
 * it changes. With `start` (tests, and `?example`) it opens on that production, unsaved.
 */
function StudioApp({
  start,
  host = browserHost,
  startAlice = startAliceWorker,
  makeDictation,
  makeVoices,
}: AppProps) {
  const studio = useStudio(start ?? newProduction());
  // Settings › Accessibility on this device: the theme and the text size, for every screen.
  const appearance = useAppearance();
  const [phase, setPhase] = useState<Phase>(start ? { kind: 'studio' } : { kind: 'starting' });
  const [folder, setFolder] = useState<PupilFolder | null>(null);
  const [hasClass, setHasClass] = useState(false);
  const [film, setFilm] = useState<OpenFilm | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The story starters bundled with the app, and New film's dialog while it's open (WP16e).
  const [starters, setStarters] = useState<readonly Starter[]>([]);
  const [choosing, setChoosing] = useState<{
    readonly opening: Starter | null;
    readonly problem: string | null;
  } | null>(null);
  useEffect(() => {
    let gone = false;
    void loadStarters().then((list) => {
      if (!gone) setStarters(list);
    });
    return () => {
      gone = true;
    };
  }, []);
  const [place, setPlace] = useState<Place>(NOWHERE);
  const [mode, setMode] = useState<Mode>('storyboard');
  // Learn or Settings over the panels: the Screening room pauses under them.
  const [overlayOpen, setOverlayOpen] = useState(false);
  const overlayShown = useRef<Overlay | null>(null);
  // The bytes of the pictures on the film's billboards, kept with the studio as its sounds are.
  const filmPictures = useMemo(() => new FilmPictures(), []);
  // One model source for every stage, and the running export, above the tabs (S5's review of
  // #317), so an export goes on when the learner changes tab, and stops when the studio closes.
  // A study task's film is in memory only, with the shipped Backstage's models (spec 14 6.4).
  const models = useModelSource(
    host,
    studio.production,
    studio.inTask ? NO_FILES : (film?.files ?? NO_FILES),
    { pictures: filmPictures },
  );
  // Models' own sketches for the Storyboard (WP10.9): the cast's class models are read from the
  // device first, as a stage reads them, and drawn again once they are.
  const castIds = useMemo(
    () =>
      [
        ...new Set(
          studio.production.storyboard.cards.flatMap((c) =>
            c.cast.flatMap((m) => (typeof m === 'string' ? [m] : [])),
          ),
        ),
      ].join('\n'),
    [studio.production],
  );
  const [castRead, setCastRead] = useState(0);
  const { prepare } = models;
  useEffect(() => {
    let live = true;
    if (castIds === '') return;
    prepare(castIds.split('\n')).then(
      () => live && setCastRead((n) => n + 1),
      // Unread, a model is its outline.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [castIds, prepare]);
  const sketchSource = useMemo<SketchSource>(
    () => ({ item: models.item, sketch: models.sketch }),
    // A new source each time models are read or Backstage's catalogue opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [models, castRead],
  );
  // The studio's audio, made at the first Rehearse, at the open film's volumes (decision 0076).
  // Speak lines play through it too, so they follow the film's Speech volume.
  const [soundOut] = useState(() => new StudioSoundOut(mixOf(studio.production)));
  const mix = mixOf(studio.production);
  useEffect(() => soundOut.setMix(mix), [soundOut, mix]);
  useEffect(() => () => soundOut.close(), [soundOut]);
  // One Kokoro for speak lines and Learn's Read aloud, loaded at the first line either asks for
  // and let go once neither is using it.
  const [kokoro] = useState(
    () =>
      new SharedEngine(
        () => import('@storystage/speech').then((m) => new m.KokoroEngine(KOKORO_PLACES)),
        KOKORO_RATE,
      ),
  );
  // Learn reads in StoryStage's own voice (decision 0077; the owner's choices of 30 Nov): the
  // apps bundle it; the browser version has it once the learner has downloaded it for speak lines.
  const [learnVoice] = useState(() =>
    readingVoice({
      engine: kokoro.user(),
      accent: accentSetting.get,
      kept:
        host.version === null
          ? () =>
              import('@storystage/speech')
                .then((m) => m.kokoroToDownload(KOKORO_PLACES))
                .then((left) => left === 0)
          : () => Promise.resolve(true),
    }),
  );
  useEffect(() => () => learnVoice.dispose(), [learnVoice]);
  // Speak lines' voices, for Rehearse and the export: asleep away from those two tabs.
  const voices = useVoices(
    studio.production,
    mode === 'production' || mode === 'screening',
    // The browser version downloads the voices once, with agreement; the apps bundle them.
    {
      browser: host.version === null,
      accent: accentSetting.get,
      context: () => soundOut.get()?.speechContext() ?? null,
      engine: () => kokoro.user(),
      ...makeVoices,
    },
  );
  const [exports] = useState(() => exportSlot<ExportJob>());
  const [exportOpen, setExportOpen] = useState(false);
  useEffect(() => () => exports.get()?.stop(), [exports]);
  const exportState = useSyncExternalStore(
    (listener) => exports.subscribe(listener),
    () => exports.get()?.state ?? NO_EXPORT,
  );
  const exporting = exportActivity(exportState);
  const [said, setSaid] = useState('');
  // A block for the Code editor to open at (Screening's Fix), until the learner leaves the tab.
  const [reveal, setReveal] = useState<{ node: NodeId; n: number } | null>(null);
  // What came across from the Alice world just opened, until it's read and closed.
  const [aliceStep, setAliceStep] = useState<AliceStep | null>(null);
  /**
   * The last answers to an Alice file's questions, so an import that's cancelled or can't be saved
   * doesn't ask them all again. For the pupil whose folder is open, and never written down: they
   * can hold somebody's name.
   */
  const aliceAnswers = useRef<{
    readonly folder: PupilFolder;
    readonly file: string | null;
    readonly fields: readonly LicenceFields[];
  } | null>(null);
  const aliceInput = useRef<HTMLInputElement>(null);
  const editors = useEditorHost(studio.session, setSaid, host.policy.editor.locked);
  // The frames Rehearse has played since they last changed (07-ux 2.3), for this session only.
  const [rehearsed, setRehearsed] = useState<Rehearsed>(NONE_REHEARSED);
  // Each film's last whole Rehearse runs, by its session, while the studio is open (07-ux 7.7):
  // the last few films opened, so a study task's film doesn't lose the learner's own.
  const [timingsByFilm, setTimingsByFilm] = useState<readonly (readonly [object, RunTimings])[]>(
    [],
  );
  // How long each scene is now, from whatever last played it (0097).
  const sceneLengths = useSceneLengths(studio.session);
  // The open film's imported sounds' bytes, kept while it's open so Undo and Redo work across a
  // save (07-ux 7.7); each save gives them to the packer, and writes those the film names.
  const filmSounds = useMemo(() => new FilmSounds(), []);
  const pictures = useMemo(
    () => ({ files: filmPictures, canAdd: host.policy.pictures.add }),
    [filmPictures, host],
  );
  // Code or Sound under the scene view, for as long as the studio is open (07-ux 7.7).
  const [codeView, setCodeView] = useState<CodeView>('code');
  /** Shows a block in the code, which Sound may be lying over. */
  const showBlock = (node: NodeId) => {
    setCodeView('code');
    setReveal((r) => ({ node, n: (r?.n ?? 0) + 1 }));
  };
  // One packer for the host: a new one each render would make every save look new to useSaving.
  const pack = useMemo(
    () => packingPictures(packingSounds(classPacking(host), filmSounds), filmPictures),
    [host, filmSounds, filmPictures],
  );
  // Backstage's Alice models for an Alice world: the shipped ones, read when the first world is
  // opened, then kept, and the class's own, read at each.
  const aliceModels = useMemo(() => aliceModelSource(host), [host]);
  // Nothing of a study task is saved: saving waits while one is open (spec 14 6.4).
  const saving = useSaving(studio.production, studio.inTask ? null : film, studio.readOnly, pack);
  /** Saves the film now, and says whether it's saved: a study task's film never is. */
  const saveNow = async () => film !== null && !studio.inTask && (await saving.saveAll());
  const { closeToUpdate, cover: updateCover } = useCloseToUpdate({
    updates: host.updates,
    exporting: exportState.kind === 'running' || exportState.kind === 'unsaved',
    save: saving.saveAll,
  });
  /** There's no class list, so there may be no teacher to ask. */
  const atHome = !hasClass;
  /** The browser version, where reloading the page is how to update. */
  const inBrowser = host.version === null;
  const asked = useMemo(() => ({ atHome, inBrowser }), [atHome, inBrowser]);
  const ask = (message: string) => askWho(message, atHome, inBrowser);
  /** Why a save failed. Reloading loses what's only in this tab, so a copy comes first. */
  const notSaved = ({ code, message }: SaveProblem) =>
    code === 'newer' && inBrowser ? words.t('lesson.reloadUnsaved') : ask(message);
  const failed = saving.status.kind === 'failed' ? notSaved(saving.status.problem) : null;
  const closingQuestion = useClosing({
    closing: host.closing,
    save: saving.saveAll,
    exporting: () => {
      const kind = exports.get()?.state.kind;
      return kind === 'running' || kind === 'unsaved';
    },
    problem: failed,
  });
  const storageKept = useStorageKept(host);
  const p = studio.production;
  // The film's own models, for **Where the models came from…**: all but the class's, and none
  // while the class's can't be read.
  const hasModels = p.manifest.models.length > 0;
  const [classIds, setClassIds] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!hasModels) return;
    let live = true;
    void usedModelIds(host).then((ids) => live && setClassIds(ids && new Set(ids)));
    return () => {
      live = false;
    };
  }, [host, film, hasModels]);
  const own = useMemo(
    () => (classIds && studio.readOnly === null ? filmModelAsks(p, classIds) : null),
    [p, classIds, studio.readOnly],
  );
  const settableModels = useMemo(() => new Set(own?.asks.flatMap((ask) => ask.ids)), [own]);
  const [askingModels, setAskingModels] = useState(false);
  // Study mode (spec 14 section 6): a session while a taking-part learner's folder is open.
  const study = useStudy({ host, folder, hasClass, inStudio: phase.kind === 'studio', studio });
  // Learn's guided film under way (decision 0077): its step card, over the studio.
  const guide = useGuide(
    {
      production: p,
      mode,
      scene: currentPlace(p, place).scene,
      exportOpen,
      exported: exportState.kind,
    },
    folder?.pupil.id ?? null,
  );
  // Learn's first-time tips (decision 0077; 13c): not over Learn or Settings, a guided film's card,
  // or a study task.
  const tips = useTips(
    folder?.pupil.id ?? null,
    phase.kind !== 'studio' || study.session !== null || overlayOpen || guide.open !== null,
  );
  // The Prompter for the open film, on the pupil's level (WP13c); none in the browser version.
  const prompter = usePrompter({
    host,
    studio,
    scene: currentPlace(p, place).scene,
    models,
    pupil: folder?.pupil.id ?? null,
    heldOff: studio.inTask,
  });
  // Set up… in the panel and in Settings, and the wizard both open (WP13.6; the owner's choice).
  const setup = usePrompterSetup({ host, panel: prompter, onAnnounce: setSaid });
  const [tasksOpen, setTasksOpen] = useState(false);
  const tasks = useStudyTasks({
    study,
    studio,
    host,
    models,
    beforeOpen: saving.saveAll,
    onAnnounce: setSaid,
  });

  // Somebody's place in the film that's open (spec 22, section 3).
  const saver = film?.saver;
  const { readOnly } = studio;
  const { saveAsked } = saving;
  const savedPlace = useMemo(
    () =>
      folder && saver
        ? placeKeeper(folder, () => saver.key, {
            // The apps have a version; the browser keeps films itself, and may clear them.
            keptIn: host.version === null ? 'browser' : 'device',
            // `clear` is only for an "off" that was read, and that the school set.
            off: host.policy.progress.save
              ? null
              : host.policy.progress.clear
                ? 'school'
                : 'unread',
            keepFilm: readOnly === null ? saveAsked : null,
          })
        : null,
    [folder, saver, host, readOnly, saveAsked],
  );

  /** Starts working on `production`, saved with `saver`. */
  const begin = (
    production: Production,
    saver: ProductionSaver,
    files: ProductionFiles,
    readOnly: string | null,
    message: string | null,
  ) => {
    filmSounds.reset(files.sounds, production);
    filmPictures.reset(files.pictures);
    studio.open(production, readOnly);
    setFilm({ saver, files });
    setPlace(NOWHERE);
    setMode('storyboard');
    let shown = message;
    // The browser version says once where its films are kept (07-ux 9.2).
    if (host.version === null && !browserNoteShown()) {
      rememberBrowserNote();
      shown = message ?? words.t('save.browserNote');
    }
    setNote(shown);
    setPhase({ kind: 'studio' });
  };

  const newFilm = (into: PupilFolder, kind: FilmKind = 'linear') =>
    begin(
      filmOfKind(newProduction(), kind),
      new ProductionSaver(into, { key: null }),
      NO_FILES,
      null,
      null,
    );

  /** A film read from a folder, a backup or the picker: into the studio, or why it can't be. */
  const opened = async (
    into: PupilFolder,
    result: OpenedFilm,
    key: string | null,
    saveAtOnce = false,
  ) => {
    if (result.status === 'broken') {
      const message = ask(result.message);
      if (!key) return setNote(message);
      // Its earlier versions are only a newer StoryStage's to read too, so none is offered.
      const backups = result.problems.includes('newer')
        ? null
        : await into.backups(key).catch(() => []);
      return setPhase({ kind: 'problem', key, message, backups });
    }
    const readOnly = result.status === 'readOnly' && result.message ? ask(result.message) : null;
    // Opening checked each kept sound, so the first save doesn't hash them again.
    const saver = new ProductionSaver(into, {
      key,
      original: result.original,
      readOnly,
      ...('soundNames' in result && result.soundNames ? { soundNames: result.soundNames } : {}),
    });
    let message =
      result.status === 'migrated'
        ? updatedMessage(result.production, result.mayLookDifferent)
        : readOnly;
    if (result.picturesLost?.length) {
      const lost = lostPicturesMessage(result.production, result.picturesLost, {
        readOnly: readOnly !== null,
        canAdd: host.policy.pictures.add,
      });
      message = message ? `${message} ${lost}` : lost;
    }
    // An earlier version opened in place of a broken film becomes the film at once: the broken
    // one is kept as a backup, and the next lesson opens this one. An Alice world, opened as a
    // new film, is saved at once too, so it's in My films straight away.
    if (saveAtOnce && readOnly === null) {
      const saved = await saver.save(result.production, result.files, 'asked');
      if (!saved.ok) message = notSaved(saved.problem);
    }
    begin(result.production, saver, result.files, readOnly, message);
  };

  /** New film: the starters to choose from, or a blank film straight away when there are none. */
  const askNewFilm = (into: PupilFolder) => {
    if (starters.length === 0) return newFilm(into);
    setChoosing({ opening: null, problem: null });
  };

  /** A starter, opened as a copy in the folder and saved at once, so it's in My films. */
  const openStarter = async (into: PupilFolder, starter: Starter) => {
    setChoosing({ opening: starter, problem: null });
    const bytes = await starterBytes(starter);
    const result = bytes ? openProduction(bytes) : null;
    if (!result || result.status === 'broken')
      return setChoosing({
        opening: null,
        problem: words.t('starters.cantOpen', { title: starter.title }),
      });
    setChoosing(null);
    await opened(into, result, null, true);
  };

  /** A folder's films, with those StoryStage can't open (issue 1496). */
  const listFilms = (into: PupilFolder) =>
    lookForFilms(
      () => into.unread(),
      () => into.list(),
    );
  const showFilms = async (into: PupilFolder) => {
    setFolder(into);
    const found = await listFilms(into);
    if (found.films.length === 0 && found.unopened?.length === 0) newFilm(into);
    else setPhase({ kind: 'films', ...found });
  };

  const backToNames = async () => {
    await host.classes.close();
    setFolder(null);
    setFilm(null);
    setPhase({ kind: 'names', pupils: await host.classes.pupils() });
  };

  // The start of a lesson: the name page with a class list, or the device's own folder.
  useEffect(() => {
    if (phase.kind !== 'starting') return;
    let gone = false;
    const start = async (tries: number): Promise<void> => {
      const pupils = await host.classes.pupils();
      if (gone) return;
      if (pupils.length > 0) {
        setHasClass(true);
        setPhase({ kind: 'names', pupils });
        return;
      }
      try {
        const device = await host.classes.openDevice();
        if (!gone) await showFilms(device);
      } catch (error) {
        // A name added since (another window, or Settings on this device): the name page.
        if (codeOf(error) === 'invalid' && tries > 0) return start(tries - 1);
        throw error;
      }
    };
    start(1).catch((error: unknown) => {
      if (!gone) setPhase({ kind: 'unavailable', message: folderProblem(error, atHome) });
    });
    return () => {
      gone = true;
    };
    // This runs as a lesson starts; `host` and the helpers stay the same for the lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.kind]);

  const choosePupil = (id: string, pupils: readonly Pupil[]) =>
    void host.classes
      .open(id)
      .then(showFilms)
      .catch((error: unknown) =>
        setPhase({ kind: 'names', pupils, problem: folderProblem(error, atHome) }),
      );

  const onFilmAction = async (action: FilmAction) => {
    if (!folder) return;
    if (action === 'saveCopy') {
      // A copy carries the film's class models too, so it opens on any device.
      const copy = await saving.packed();
      const copied = await saveCopy(host.picker, copy.production, copy.files);
      if (!copied.ok && copied.problem.code !== 'cancelled') setNote(ask(copied.problem.message));
      return;
    }
    if (action === 'whereModels') return setAskingModels(true);
    if (action === 'openAlice') {
      // The file is picked first; the film open now is saved once the world has come in.
      aliceInput.current?.click();
      return;
    }
    if (action === 'openCopy') {
      const picked = await openFromPicker(host.picker);
      if ('problem' in picked) {
        if (picked.problem.code !== 'cancelled') setNote(ask(picked.problem.message));
        return;
      }
      if (!(await saving.saveAll())) return;
      // A copy opens as a new film in this folder, so the file picked is never changed.
      return opened(folder, picked, null);
    }
    // A film whose save failed stays open: its words show with Try again, and nothing is lost.
    if (!(await saving.saveAll())) return;
    if (action === 'new') return askNewFilm(folder);
    if (action === 'myFilms') return showFilms(folder);
    return backToNames();
  };

  /**
   * An .a3p or .a3w the learner picked: imported in S6's worker, then opened as a new film. An
   * .a3w brings its own models and sounds (decision 0095). The sounds are decoded here, since a
   * worker can't. Its film is complete as it comes in, each of them "not sure" where it came from;
   * the learner is asked about them all at once before it opens.
   */
  const openAlice = async (file: File | undefined) => {
    if (!file || !folder) return;
    if (file.size > FILE_LIMIT) return setNote(words.t('alice.tooBig'));
    setNote(null);
    let worker: ImportWorker | null = null;
    let stopped = false;
    const start = () => (worker = startAlice());
    const show = (progress: AliceProgress) =>
      setAliceStep({
        kind: 'opening',
        progress,
        stop: () => {
          stopped = true;
          worker?.terminate();
          setAliceStep(null);
        },
      });
    show(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const [found, taken] = await Promise.all([aliceModels(), usedModelIds(host)]);
      if (stopped) return;
      const result = await importAliceInWorker(start, bytes, file.name, found, {
        taken: taken ?? [],
        onModel: (n, total) => !stopped && show({ n, total }),
      });
      if (stopped) return;
      if (!result.ok) {
        setAliceStep(null);
        return setNote(result.problem.message);
      }
      // The class's models are read from the device before anything needs one.
      await prepare(
        result.production.storyboard.cards.flatMap((c) =>
          c.cast.flatMap((m) => (typeof m === 'string' ? [m] : [])),
        ),
      ).catch(() => undefined);
      const { withPoses } = await import('@storystage/a3p-import/poses');
      const posed = await withPoses(
        result,
        (id) => modelFileOf(models.source, id),
        async (file, cls) => (await import('@storystage/stage/standing')).standingTurns(file, cls),
        async (file, cls, turns) =>
          (await import('@storystage/stage/standing')).poseFromAlice(file, cls, turns),
      );
      if (stopped) return;
      const { addAliceSounds } = await import('@storystage/a3p-import/sounds');
      const added = await addAliceSounds(posed, (b, type) => readSound().measure(b, type));
      if (stopped) return;
      const { addAlicePictures } = await import('@storystage/a3p-import/pictures');
      const pictured = await addAlicePictures(
        { ...added, pictures: result.pictures },
        redrawPicture,
        host.policy.pictures.add
          ? null
          : settingsFrom(host.policy) === 'school'
            ? 'school'
            : 'device',
        () => stopped,
      );
      if (stopped) return;
      // The world's models, drawn on its first frame.
      const { drawFirstFrame } = await import('@storystage/a3p-import/first-frame');
      const production = await drawFirstFrame(pictured.production, result.modelFiles, (id) =>
        drawingOf(sketchSource, id),
      );
      if (stopped) return;
      const world: AliceWorld = {
        production,
        files: {
          audio: new Map(),
          models: result.modelFiles,
          sounds: added.files,
          pictures: pictured.files,
        },
        report: pictured.report,
        models: result.broughtModels.map((m) => m.name),
      };
      const asks = asksOf(world.production, result.broughtModels, added.files);
      if (asks.length > 0) {
        const mark = await fileMark(file);
        if (stopped) return;
        const last = aliceAnswers.current;
        const same = mark !== null && last?.folder === folder && last.file === mark;
        const kept = same ? last.fields : undefined;
        return setAliceStep({ kind: 'asking', world, asks, file: mark, kept });
      }
      await openWorld(world);
    } catch (error) {
      if (stopped) return;
      setAliceStep(null);
      throw error;
    }
  };

  /**
   * An Alice world, all there: this film is saved, then the world opens as a new one. A dialog stays
   * up through both saves, so nobody can change film or pupil until the new film is open.
   */
  const openWorld = async (
    { production, files, report, models }: AliceWorld,
    asked?: Extract<AliceStep, { kind: 'asking' }>,
  ) => {
    if (!folder) return setAliceStep(null);
    setAliceStep((step) => ({
      kind: 'opening',
      progress: step?.kind === 'opening' ? step.progress : null,
    }));
    try {
      // This film's save failed: it stays open, and the failure's words show. With questions
      // answered, they come back as they were, to try again.
      if (!(await saving.saveAll()))
        return setAliceStep(
          asked ? { ...asked, kept: aliceAnswers.current?.fields, notSaved: true } : null,
        );
      await opened(
        folder,
        { status: 'ok', production, files, message: null, original: null },
        null,
        true,
      );
    } catch (error) {
      setAliceStep(null);
      throw error;
    }
    setAliceStep({
      kind: 'report',
      title: production.manifest.title,
      filmKind: isInteractive(production) ? 'interactive' : 'linear',
      captions: hasCaptions(production.program),
      report,
      models,
      sounds: soundsOf(production, files.sounds ?? new Map()).map((sound) => sound.name),
      pictures: usedPictures(production).length,
    });
  };

  const newFilmDialog =
    choosing && folder ? (
      <NewFilm
        starters={starters}
        opening={choosing.opening}
        problem={choosing.problem}
        onBlank={(kind) => {
          setChoosing(null);
          newFilm(folder, kind);
        }}
        onStarter={(starter) =>
          void openStarter(folder, starter).catch((error: unknown) =>
            setChoosing({ opening: null, problem: folderProblem(error, atHome) }),
          )
        }
        onClose={() => setChoosing(null)}
      />
    ) : null;

  const mustSee = () => (thisVersionHasAFault(host.updates) ? ('checks' as const) : null);
  // The browser version has no Prompter, and its tab says so.
  const prompterCards = (
    <>
      {setup.card ?? <NeutralNote>{messages.t('note.prompterNotInBrowser')}</NeutralNote>}
      <PrompterUseCard host={host} />
    </>
  );

  if (phase.kind !== 'studio') {
    const page = (
      <ThemeRoot theme={appearance.theme} textSize={appearance.textSize}>
        <div className="ls-shell">
          {phase.kind === 'names' && (
            <NamePage
              pupils={phase.pupils}
              problem={phase.problem}
              onChoose={(id) => choosePupil(id, phase.pupils)}
              onSettings={() => setPhase({ kind: 'settings' })}
            />
          )}
          {phase.kind === 'settings' && (
            <main className="ls-settings" aria-labelledby="ls-settings-title">
              <h1 id="ls-settings-title" className="ls-title">
                {words.t('shell.settings.title')}
              </h1>
              <Button
                variant="quiet"
                icon="arrow_back"
                onPress={() => {
                  void models.relistClass();
                  setPhase({ kind: 'starting' });
                }}
              >
                {words.t('lesson.backToNames')}
              </Button>
              <SettingsTabs
                start="class"
                mustSee={mustSee}
                pages={[
                  {
                    id: 'class',
                    mark: <SettingsInForceMark policy={host.policy} />,
                    cards: (
                      <>
                        <SettingsInForceCard policy={host.policy} />
                        <ClassSetup host={host} />
                      </>
                    ),
                  },
                  ...(host.updates
                    ? [
                        {
                          id: 'checks' as const,
                          mark: <UpdateMark updates={host.updates} />,
                          cards: (
                            <WithUpdates
                              version={host.version}
                              updates={host.updates}
                              onCloseToUpdate={closeToUpdate}
                            />
                          ),
                        },
                      ]
                    : []),
                  ...(setup.card ? [{ id: 'prompter' as const, cards: prompterCards }] : []),
                ]}
              />
            </main>
          )}
          {phase.kind === 'unavailable' && (
            <FolderProblem message={phase.message} onRetry={() => setPhase({ kind: 'starting' })} />
          )}
          {phase.kind === 'films' && folder && (
            <FilmList
              pupilName={folder.pupil.name || null}
              films={phase.films}
              unopened={phase.unopened}
              onNew={() => askNewFilm(folder)}
              onUnopened={(film) => setPhase({ kind: 'unopened', film })}
              onOpen={(key) =>
                void openFromFolder(folder, key).then((r) =>
                  opened(folder, unavailableAsBroken(r), key),
                )
              }
              onSwitch={
                hasClass
                  ? () =>
                      void backToNames().catch((error: unknown) =>
                        setPhase({ kind: 'unavailable', message: folderProblem(error, atHome) }),
                      )
                  : undefined
              }
              onBin={
                hasClass
                  ? undefined
                  : async (key) => {
                      await folder.remove(key);
                      // The film just left, saved as it was, is closed too: nothing saves it back.
                      if (film?.saver.key === key) setFilm(null);
                      setPhase({ kind: 'films', ...(await listFilms(folder)) });
                    }
              }
            >
              {!hasClass && (
                <UpdateNotice
                  updates={host.updates}
                  onCloseToUpdate={closeToUpdate}
                  waits={choosing !== null}
                />
              )}
            </FilmList>
          )}
          {phase.kind === 'unopened' && folder && (
            <UnopenedFilm
              folder={folder}
              film={phase.film}
              atHome={atHome}
              inBrowser={inBrowser}
              onKept={({ production, files }, { saver }, message) =>
                begin(production, saver, files, null, message)
              }
              onBack={() =>
                void showFilms(folder).catch((error: unknown) =>
                  setPhase({ kind: 'unavailable', message: folderProblem(error, atHome) }),
                )
              }
            />
          )}
          {phase.kind === 'problem' && folder && (
            <OpenProblem
              message={phase.message}
              backups={phase.backups}
              onOpenBackup={(index) =>
                // As the film itself opens, with the kept sounds that version names.
                void openFromFolder(folder, phase.key, { backup: index })
                  .then((r) => opened(folder, unavailableAsBroken(r), phase.key, true))
                  .catch(() => setPhase({ ...phase, message: words.t('lesson.cantOpen') }))
              }
              onBack={() =>
                void showFilms(folder).catch((error: unknown) =>
                  setPhase({ kind: 'unavailable', message: folderProblem(error, atHome) }),
                )
              }
            />
          )}
        </div>
        {newFilmDialog}
        {updateCover}
        {closingQuestion}
        {setup.wizard}
      </ThemeRoot>
    );
    return <AskWhoContext value={asked}>{page}</AskWhoContext>;
  }

  const title = p.manifest.title.trim() || words.t('storyboard.untitled');
  const status =
    saving.status.kind === 'saving'
      ? words.t('save.saving')
      : saving.status.kind === 'saved'
        ? words.t('save.saved')
        : null;
  const missing = saving.status.kind === 'saved' ? saving.status.missing : [];
  const page = (
    <ThemeRoot theme={appearance.theme} textSize={appearance.textSize}>
      <input
        ref={aliceInput}
        type="file"
        // `.zip` too: a world is one, and some computers add it to the name. S6's import goes by
        // what's in the file, and refuses any other zip.
        accept={acceptFor('.a3p,.a3w,.zip')}
        hidden
        aria-label={words.t('alice.file')}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          void openAlice(file).catch((error: unknown) => setNote(folderProblem(error, atHome)));
        }}
      />
      <StudyQuestion isOpen={study.asking} onAnswer={study.answer} />
      {study.session && (
        <TasksDialog
          session={study.session}
          isOpen={tasksOpen}
          onClose={() => setTasksOpen(false)}
          onStart={(task) => {
            setMode('production');
            void tasks.start(task);
          }}
        />
      )}
      <QuestionsDialog tasks={tasks} />
      {askingModels && own && (
        <AliceLicences
          production={p}
          asks={own.asks}
          before={own.fields}
          onDone={(production) => {
            if (production !== p) studio.commit(words.t('film.models.step'), production);
            setAskingModels(false);
          }}
          onCancel={() => setAskingModels(false)}
        />
      )}
      {aliceStep?.kind === 'opening' && (
        <AliceOpening
          progress={aliceStep.progress}
          {...(aliceStep.stop ? { onCancel: aliceStep.stop } : {})}
        />
      )}
      {aliceStep?.kind === 'asking' && (
        <AliceLicences
          production={aliceStep.world.production}
          asks={aliceStep.asks}
          kept={aliceStep.kept}
          onAnswers={(fields) => {
            if (folder) aliceAnswers.current = { folder, file: aliceStep.file, fields };
          }}
          problem={aliceStep.notSaved ? failed : null}
          onDone={(production) =>
            void openWorld({ ...aliceStep.world, production }, aliceStep).catch((error: unknown) =>
              setNote(folderProblem(error, atHome)),
            )
          }
          onCancel={() => setAliceStep(null)}
        />
      )}
      {aliceStep?.kind === 'report' && (
        <AliceReport {...aliceStep} picker={host.picker} onClose={() => setAliceStep(null)} />
      )}
      <SketchSourceProvider source={sketchSource}>
        <TalkToType
          host={host}
          seal={() => studio.seal()}
          {...(makeDictation ? { makeDictation } : {})}
        >
          <Shell
            badges={
              exporting ? { screening: { text: exporting.short, spoken: exporting.label } } : {}
            }
            onOverlayChange={(open, overlay) => {
              setOverlayOpen(open);
              // Settings may have changed the class's models, so Backstage lists them as it closes.
              if (overlayShown.current === 'settings') void models.relistClass();
              overlayShown.current = overlay;
              if (overlay === 'learn') study.learnOpened();
            }}
            learn={(close) => (
              <LearnPanel
                progress={guide.progress}
                studying={study.session !== null}
                onStart={(film, again) => {
                  guide.start(film, again);
                  close();
                }}
                tips={tips.settings}
                onTips={({ show, read }) => {
                  if (show !== undefined) tips.setShow(show);
                  if (read !== undefined) tips.setRead(read);
                }}
              />
            )}
            {...(study.session
              ? {
                  studyBar: (
                    <StudyBar
                      session={study.session}
                      inTask={studio.inTask}
                      onTasks={() => setTasksOpen(true)}
                    />
                  ),
                }
              : {})}
            title={
              folder && !studio.inTask ? (
                <FilmMenu
                  title={title}
                  pupilName={folder.pupil.name || null}
                  canSwitch={hasClass}
                  ownModels={(own?.asks.length ?? 0) > 0}
                  onAction={(action) =>
                    void onFilmAction(action).catch((error: unknown) =>
                      setNote(folderProblem(error, atHome)),
                    )
                  }
                />
              ) : (
                title
              )
            }
            subtitle={status && <span role="status">{status}</span>}
            notice={
              failed ? (
                <NeutralNote>
                  <span role="alert">{failed}</span>{' '}
                  <Button
                    variant="secondary"
                    icon="history"
                    onPress={() => void saving.save('asked')}
                  >
                    {words.t('save.tryAgain')}
                  </Button>
                </NeutralNote>
              ) : note || missing.length > 0 ? (
                <>
                  {missing.length > 0 && <NeutralNote>{missingWords(missing)}</NeutralNote>}
                  {note && (
                    <NeutralNote>
                      {note}
                      {/* The browser's one note also says when the browser may clear films. */}
                      {note === words.t('save.browserNote') &&
                        storageKept === false &&
                        ` ${words.t('save.mayClear')}`}
                    </NeutralNote>
                  )}
                </>
              ) : undefined
            }
            film={studio.production}
            history={(onStep) => (
              <StageHistory studio={studio} announce={setSaid} onStep={onStep} />
            )}
            mode={mode}
            onModeChange={(next) => {
              // Changing tab is a moment to save.
              void saving.save('auto');
              // Back to the Screening room while an export needs the learner: its dialog, open.
              if (next === 'screening' && exporting) setExportOpen(true);
              // The learner chose a tab: a block Fix asked to show is no longer wanted.
              setReveal(null);
              setMode(next);
            }}
            settings={
              <SettingsTabs
                start={hasClass ? 'class' : 'access'}
                mustSee={mustSee}
                pages={[
                  {
                    id: 'class',
                    mark: <SettingsInForceMark policy={host.policy} />,
                    cards: (
                      <>
                        <SettingsInForceCard policy={host.policy} />
                        <ClassSetup
                          host={host}
                          open={{ pupil: folder?.pupil.id ?? null, film: film?.saver.key ?? null }}
                        />
                      </>
                    ),
                  },
                  {
                    id: 'checks',
                    mark: <UpdateMark updates={host.updates} />,
                    cards: (
                      <WithUpdates
                        version={host.version}
                        updates={host.updates}
                        onCloseToUpdate={closeToUpdate}
                      >
                        <SelfTestCard
                          models={models}
                          {...(phase.kind === 'studio'
                            ? { film: () => studio.session.production() }
                            : {})}
                        />
                        <GamepadCard />
                        <ReportProblemCard host={host} models={models} />
                      </WithUpdates>
                    ),
                  },
                  {
                    id: 'access',
                    cards: (
                      <>
                        <AccessibilityCard />
                        <TalkToTypeCard host={host} />
                      </>
                    ),
                  },
                  {
                    id: 'voices',
                    cards: (
                      <VoicesCard
                        studio={phase.kind === 'studio' ? studio : null}
                        voices={voices}
                      />
                    ),
                  },
                  { id: 'prompter', cards: prompterCards },
                  { id: 'help', cards: <HelpCard openLink={host.openLink} /> },
                  {
                    id: 'about',
                    cards: (
                      <AboutCard
                        version={host.version}
                        credits={models.credits}
                        openLink={host.openLink}
                      />
                    ),
                  },
                ]}
              />
            }
            panels={{
              storyboard: (
                <Storyboard
                  studio={studio}
                  place={place}
                  onPlaceChange={setPlace}
                  lengths={sceneLengths.lengths}
                  models={models}
                  importing={host.policy.backstage.import}
                  picker={host.picker}
                />
              ),
              production: (
                <ProductionStage
                  production={p}
                  scene={currentPlace(p, place).scene}
                  frame={currentPlace(p, place).frame}
                  onPlaceChange={setPlace}
                  rehearsed={rehearsed}
                  onRehearsed={setRehearsed}
                  lengths={sceneLengths.lengths}
                  onPlayed={sceneLengths.onPlayed}
                  timings={
                    timingsByFilm.find(([film]) => film === studio.session)?.[1] ?? NO_TIMINGS
                  }
                  onTimings={(next) =>
                    setTimingsByFilm((kept) => [
                      ...kept.filter(([film]) => film !== studio.session).slice(-3),
                      [studio.session, next],
                    ])
                  }
                  studio={studio}
                  voices={voices}
                  onReveal={showBlock}
                  host={editors}
                  editorDefault={host.policy.editor.default}
                  allowImportedWithoutStoryboard={
                    host.policy.storyboard.allowImportedWithoutStoryboard
                  }
                  onGoToStoryboard={() => setMode('storyboard')}
                  announcement={said}
                  reveal={reveal}
                  models={models}
                  onAnnounce={setSaid}
                  active={!overlayOpen}
                  saveFilm={saveNow}
                  prompter={prompter}
                  {...(setup.openSetUp ? { onSetUp: setup.openSetUp } : {})}
                  learner={folder?.pupil.id ?? null}
                  report={{ version: host.version, openReportEmail: host.openReportEmail }}
                  {...(tasks.open ? { taskCard: <TaskCard tasks={tasks} /> } : {})}
                  heldEditor={tasks.heldNote}
                  sounds={filmSounds}
                  pictures={pictures}
                  soundOut={soundOut}
                  view={codeView}
                  onViewChange={setCodeView}
                  onGoToBlock={(scene, node) => {
                    setPlace({ scene, frame: null });
                    showBlock(node);
                  }}
                />
              ),
              screening: (
                <Suspense fallback={null}>
                  <ScreeningTab
                    studio={studio}
                    // The export's voices: the same sounds as Rehearse (spec 08 section 4, S2's #367).
                    {...(voices ? { voices: voices.forFilm() } : {})}
                    // The browser version's voices download, offered here too (spec 06 section 4.6).
                    voicesOffer={voices ? <VoicesDownload voices={voices} /> : null}
                    // Its Sound FX and music: the film's imported sounds (S2, decision 0076).
                    sounds={filmSounds}
                    // The rough cut's music and sounds play through the studio's one output.
                    soundOut={soundOut}
                    {...(savedPlace ? { savedPlace } : {})}
                    host={host}
                    models={models}
                    settableModels={settableModels}
                    exports={exports}
                    exportOpen={exportOpen}
                    onExportOpenChange={setExportOpen}
                    active={!overlayOpen}
                    saveNow={saveNow}
                    onPlaceChange={setPlace}
                    onPlayed={sceneLengths.onPlayed}
                    onOpenProductionStage={(node, at) => {
                      if (at) setPlace(at);
                      showBlock(node);
                      setMode('production');
                    }}
                  />
                </Suspense>
              ),
            }}
          />
          {/* Not during a study task, which logs Learn as help (spec 14 section 6). */}
          {/* Learn reads in StoryStage's own voice; the study's card keeps the browser's. */}
          <ReadingVoiceContext value={learnVoice}>
            {phase.kind === 'studio' && !study.session && !overlayOpen && (
              <StepCard guide={guide} />
            )}
            <TipBubble
              watching={tips.watching}
              open={tips.open}
              read={tips.settings.read}
              onDismiss={tips.dismiss}
            />
          </ReadingVoiceContext>
        </TalkToType>
      </SketchSourceProvider>
      {newFilmDialog}
      {updateCover}
      {closingQuestion}
      {setup.wizard}
    </ThemeRoot>
  );
  return <AskWhoContext value={asked}>{page}</AskWhoContext>;
}
