import {
  BYLINE_MAX,
  captionsFor,
  creditsLength,
  estimateBytes,
  fitsResolution,
  hasSound,
  longestFilm,
  offeredByline,
  sizesOn,
  type CreditBlock,
  type FilmDevice,
  type Resolution,
} from '@storystage/export';
import type { Timeline } from '@storystage/playback';
import { plannedLength, sceneAsks, type Production } from '@storystage/production';
import { Button, Dialog, NeutralNote, Segmented, TextField, Toggle } from '@storystage/ui';
import { useId, useState, type ReactNode } from 'react';
import type { FilmFlag } from './CheckPanel.tsx';
import type { ExportJobState } from './export-job.ts';
import { words } from './strings.ts';

/** What the learner chooses before exporting. */
export interface ExportChoices {
  readonly titleCard: boolean;
  readonly byline: string;
  readonly captionsOnPicture: boolean;
  readonly resolution: Resolution;
}

export interface ExportDialogProps {
  readonly isOpen: boolean;
  onOpenChange(isOpen: boolean): void;
  readonly production: Production;
  /**
   * The measured film, for its length and the scenes that wait; `null` while measuring. For one
   * whose measuring stopped early (`goesOn`), the film as the export will play it, once that's known.
   */
  readonly timeline: Timeline | null;
  /** While how long such a film will be is still being worked out. */
  readonly workingOut?: boolean;
  /** The film's whole credits, for its length; left out until they're known. */
  readonly credits?: readonly CreditBlock[] | null;
  /**
   * Whether this computer can make a film in 4K (`canMake4K`): offered only where it can, and the
   * dialog says so where it can't. Left out, or `null`, outside the Windows app (0103), and while it
   * isn't known: the dialog says nothing of 4K.
   */
  readonly fourK?: boolean | null;
  /**
   * Whether this device can put sound into a film (`canMakeSound`). Where it can't, the dialog says
   * so before a film with sound is exported. Left out, or `null`, while it isn't known.
   */
  readonly canSound?: boolean | null;
  /**
   * What decides how long a film this device can export (`longestFilm`), and its sizes (`sizesOn`),
   * which are all but 4K unless this says it's an iPad or iPhone. By default it holds the film
   * in memory, so 10 minutes: where that's not enough, the dialog says so, and where to go instead.
   */
  readonly device?: FilmDevice;
  /** Why the film can't leave the school (non-commercial or unchecked models), in plain words. */
  readonly refusals: readonly string[];
  readonly job: ExportJobState;
  /**
   * The whole-film check, which runs before Export and lists its flags; the learner can export
   * anyway (spec 08 sections 4 and 9.1). `null` before it has run.
   */
  readonly check?:
    | { readonly kind: 'checking' }
    | { readonly kind: 'ready'; readonly flags: readonly FilmFlag[] }
    | { readonly kind: 'failed' }
    | null;
  /** Runs the check again after it couldn't finish. */
  onCheck?(): void;
  /** `seconds`: how long the film will be, with its title and credits, for the room it needs. */
  onExport(choices: ExportChoices, seconds: number): void;
  onStop(): void;
  onSaveAgain(): void;
  /**
   * `folder` in a browser that asks, as the export starts, for a folder for the film and its captions
   * (Chrome, Edge), so the words can say so before it does; else `file`, the default.
   */
  readonly saveTo?: 'folder' | 'file';
  /**
   * The browser version's offer to download the voices (the studio's `VoicesDownload`), shown
   * before Export: without them a film's speak lines are silent. It shows nothing once they're
   * here, and the apps, which bundle them, give none.
   */
  readonly voices?: ReactNode;
}

const HELD: FilmDevice = { toDisk: false };
const minutes = (length: number) => length / 60_000_000;

/** Which words say where a longer film can be made than this one's `limit`. */
const longerWhere = (device: FilmDevice, limit: number) => {
  if (longestFilm(device) > limit) return 'export.longerAt720p';
  // The Windows app is named only while it makes longer ones itself (`LONGEST_ON`).
  const app = longestFilm({ toDisk: true, computer: 'windowsApp' });
  if (app === longestFilm({ toDisk: true })) return 'export.longerElsewhere';
  // Somebody in the app may not know that StoryStage runs in a browser too (D).
  return device.computer === 'windowsApp' ? 'export.longerFromApp' : 'export.longerInBrowser';
};

const STEPS = ['frames', 'credits', 'saving'] as const;
/** A film with speak lines prepares their voices first (section 4). */
const VOICED_STEPS = ['voices', ...STEPS] as const;

/** The flags the learner hasn't kept: those are the ones to look at before exporting. */
const open = (flags: readonly FilmFlag[]) => flags.filter((f) => !f.kept);

/** "About 21 MB". */
function size(bytes: number): string {
  const mb = Math.round(bytes / 1_000_000);
  return mb < 1 ? words.t('export.underOne') : words.t('export.megabytes', { n: mb });
}

function timeLeft(seconds: number): string {
  if (seconds < 60) return words.t('export.secondsLeft', { n: Math.max(1, seconds) });
  return words.plural('export.minutesLeft', Math.round(seconds / 60));
}

/** "1 second", "3 seconds", "2 min" or "1 min 20 s". */
function planned(length: number): string {
  const whole = Math.round(length / 1_000_000);
  if (whole < 60) return words.plural('export.planned', whole);
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return seconds === 0
    ? words.t('export.plannedMinutes', { minutes })
    : words.t('export.plannedMinutesSeconds', { minutes, seconds });
}

/**
 * Export film (WP11.3, spec 08 section 4; Direction A screen 09): the choices, the reasons it can't
 * go, the size, then the three steps with the time left. **Keep working** closes the dialog while
 * the export goes on; opening it again shows where it is.
 */
export function ExportDialog(props: ExportDialogProps) {
  const { production: p, timeline, job } = props;
  const [titleCard, setTitleCard] = useState(true);
  // The byline follows the names in the Credits section until the learner types one of their own.
  const [typed, setByline] = useState<string | null>(null);
  const byline = typed ?? offeredByline(p);
  const [captionsOnPicture, setCaptions] = useState(true);
  const [chosen, setResolution] = useState<Resolution>('720p');
  // 4K stays chosen only while the device can make it.
  const resolution = chosen === '4k' && !props.fourK ? '1080p' : chosen;
  const running = job.kind === 'running';
  // Its last scene here may go on for as long as a film can.
  const unsure = timeline?.end.kind === 'goesOn';
  // Until the film is measured it's taken to have captions, as most do.
  const captioned = timeline === null || unsure || captionsFor(timeline.lines, p.script).length > 0;
  const willBeSilent = props.canSound === false && timeline !== null && hasSound(p, timeline);
  const order = p.manifest.runningOrder.map((r) => r.scene);
  const waiting = (timeline?.scenes ?? []).filter((s) => s.waits);
  const device = props.device ?? HELD;
  const sizes = sizesOn(device);
  const limit = longestFilm(device, resolution);
  const most = longestFilm({ toDisk: true });
  const never = timeline?.end.kind === 'cap';
  // Longer than this device can make, whatever its last scene does.
  const longer = timeline !== null && timeline.length > limit;
  // The scene still playing when the film reaches its limit, by its place in the running order. The
  // last one measured may go on, so it's that one unless the film stops before it.
  const last =
    never || longer
      ? timeline.scenes.filter((s) => s.start < limit).at(-1)
      : unsure
        ? timeline?.scenes.at(-1)
        : undefined;
  const cutAt = last ? order.indexOf(last.scene) : -1;
  const endless = never ? order.indexOf(timeline.scenes.at(-1)!.scene) : -1;
  const seconds =
    ((unsure ? limit : Math.min(timeline?.length ?? 0, limit)) +
      (props.credits ? creditsLength(props.credits) : 0)) /
      1_000_000 +
    (titleCard ? 4 : 0);
  const fits = fitsResolution(seconds, resolution);
  const canStart = timeline !== null && props.refusals.length === 0 && !running && fits;
  const folderNote = useId();
  const captionsLeft = job.kind === 'done' && job.captionsLeft === true;
  // Beside Export film alone, which it names: a learner with another button to press has read it.
  const folderFirst =
    props.saveTo === 'folder' &&
    (job.kind === 'idle' || job.kind === 'refused' || (job.kind === 'done' && !captionsLeft));
  const start = () => props.onExport({ titleCard, byline, captionsOnPicture, resolution }, seconds);
  const steps = timeline?.lines.some((l) => l.kind === 'caption') ? VOICED_STEPS : STEPS;

  return (
    <Dialog
      isOpen={props.isOpen}
      onOpenChange={props.onOpenChange}
      title={words.t('export.title')}
      icon="movie"
    >
      <div className="sr-export">
        {props.refusals.length > 0 && (
          <NeutralNote>
            <span role="status">{words.t('export.refused')}</span>
            <ul>
              {props.refusals.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </NeutralNote>
        )}
        {props.check?.kind === 'checking' && (
          <NeutralNote>
            <span role="status">{words.t('export.checking')}</span>
          </NeutralNote>
        )}
        {props.check?.kind === 'failed' && (
          <NeutralNote>
            <span role="status">{words.t('export.checkFailed')}</span>
            {props.onCheck && (
              <>
                {' '}
                <Button variant="quiet" onPress={props.onCheck} isDisabled={running}>
                  {words.t('export.checkAgain')}
                </Button>
              </>
            )}
          </NeutralNote>
        )}
        {props.check?.kind === 'ready' && (
          <NeutralNote>
            {open(props.check.flags).length > 0 ? (
              <>
                {words.plural('export.flags', open(props.check.flags).length)}
                <ul>
                  {open(props.check.flags).map((f) => (
                    <li key={`${f.frame}/${f.id}`}>
                      {words.t('check.flag', { frame: f.frameNumber, words: f.words })}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              words.t('export.noFlags')
            )}
          </NeutralNote>
        )}
        {[...new Set(waiting.map((s) => s.scene))].map((scene) => {
          const n = order.indexOf(scene) + 1;
          const plan = plannedLength(p, scene);
          return (
            <NeutralNote key={scene}>
              {plan === null
                ? words.t('export.waitsUnplanned', { n })
                : words.t('export.waits', { n, time: planned(plan) })}
            </NeutralNote>
          );
        })}
        {[...new Set(order)]
          .filter((scene) => sceneAsks(p, scene))
          .map((scene) => (
            <NeutralNote key={`asks ${scene}`}>
              {words.t('export.asks', { n: order.indexOf(scene) + 1 })}
            </NeutralNote>
          ))}
        {cutAt >= 0 && (
          <NeutralNote>
            {unsure && !longer ? (
              <>
                {props.workingOut && <>{words.t('export.workingOut')} </>}
                {words.t('export.mayBeTooLong', { n: cutAt + 1, minutes: minutes(limit) })}
              </>
            ) : (
              <>
                {words.t('export.tooLong', { n: cutAt + 1, minutes: minutes(limit) })}
                {cutAt < order.length - 1 && <> {words.t('export.tooLongMissing')}</>}
                {/* One that never ends stops at any limit, so nowhere else would help it (D). It
                    can't be told from one longer than the longest, as measuring stops there: in
                    the last scene measured, which can be after the one this film stops in. */}
                {never ? (
                  <> {words.t('export.tooLongLoop', { n: endless + 1 })}</>
                ) : (
                  <> {words.t(longerWhere(device, limit), { most: minutes(most) })}</>
                )}
              </>
            )}
          </NeutralNote>
        )}

        <Toggle isSelected={titleCard} onChange={setTitleCard} isDisabled={running}>
          {words.t('export.titleCard')}
        </Toggle>
        <TextField
          label={words.t('export.byline')}
          placeholder={words.t('export.bylinePlaceholder')}
          value={byline}
          maxLength={BYLINE_MAX}
          onChange={setByline}
          isDisabled={running || !titleCard}
        />
        {captioned && (
          <>
            <Toggle isSelected={captionsOnPicture} onChange={setCaptions} isDisabled={running}>
              {words.t('export.captions')}
            </Toggle>
            <p className="sr-export-note">{words.t('export.captionsNote')}</p>
          </>
        )}
        {sizes.length > 1 ? (
          <Segmented
            label={words.t('export.resolution')}
            options={[
              ...sizes.map((id) => ({ id, label: words.t(`export.${id}`) })),
              ...(props.fourK ? [{ id: '4k' as const, label: words.t('export.4k') }] : []),
            ]}
            value={resolution}
            onChange={setResolution}
            isDisabled={running}
          />
        ) : (
          <>
            <p className="sr-export-size">{words.t('export.only720p')}</p>
            <p className="sr-export-note">{words.t('export.only720pWhere')}</p>
          </>
        )}
        {props.fourK === false && <p className="sr-export-note">{words.t('export.no4k')}</p>}
        {resolution === '4k' && <p className="sr-export-note">{words.t('export.about4k')}</p>}
        {timeline && !fits && (
          <NeutralNote>
            <span role="status">{words.t('export.tooLongFor4k')}</span>
          </NeutralNote>
        )}
        {timeline && fits && (
          <p className="sr-export-note">
            {words.t('export.size', { size: size(estimateBytes(seconds, resolution)) })}
          </p>
        )}
        {!running && props.voices}
        {/* The film that's made says so itself, below. */}
        {willBeSilent && (job.kind !== 'done' || !job.sound?.unencoded) && (
          <NeutralNote>
            <span role="status">
              {words.t('export.willBeSilent')}
              {captioned && <> {words.t('export.willHaveCaptions')}</>}{' '}
              {words.t('export.soundElsewhere')}
            </span>
          </NeutralNote>
        )}

        {job.kind === 'running' && (
          <div className="sr-export-progress">
            <ol className="sr-export-steps">
              {steps.map((step) => (
                <li key={step} aria-current={step === job.step ? 'step' : undefined}>
                  {words.t(`export.step.${step}`)}
                </li>
              ))}
            </ol>
            <div
              className="sr-export-bar"
              role="progressbar"
              aria-label={words.t('export.progress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(job.fraction * 100)}
            >
              <span style={{ width: `${Math.round(job.fraction * 100)}%` }} />
            </div>
            {job.secondsLeft !== null && <p role="status">{timeLeft(job.secondsLeft)}</p>}
          </div>
        )}
        {/* Always here, so that a screen reader says what's put in it, once, as the film starts. */}
        <div className={running ? undefined : 'sr-export-idle'}>
          <p className="sr-export-note" aria-live="polite">
            {running && words.t(device.toDisk ? 'export.keepInSight' : 'export.keepOnScreen')}
          </p>
        </div>
        {running && device.toDisk && (
          <p className="sr-export-note">{words.t('export.savedAsMade')}</p>
        )}
        {job.kind === 'done' && (
          <NeutralNote>
            {captionsLeft ? (
              <span role="alert">{words.t('export.captionsLeft', { name: job.name })}</span>
            ) : (
              <span role="status">
                {words.t(job.captions === false ? 'export.doneAlone' : 'export.done', {
                  name: job.name,
                })}
              </span>
            )}
            {job.capped && (
              <> {words.t('export.capped', { minutes: minutes(job.limit ?? longestFilm(HELD)) })}</>
            )}
            {job.sound?.unencoded ? (
              <>
                {' '}
                {words.t('export.noSound')}
                {job.captions !== false && <> {words.t('export.hasCaptions')}</>}{' '}
                {words.t('export.soundElsewhere')}
              </>
            ) : (
              <>
                {job.sound && job.sound.silent > 0 && (
                  <> {words.plural('export.silent', job.sound.silent)}</>
                )}
                {job.sound?.unplayed ? (
                  <> {words.plural('export.unplayed', job.sound.unplayed)}</>
                ) : null}
              </>
            )}
          </NeutralNote>
        )}
        {job.kind === 'unsaved' && (
          <NeutralNote>
            {job.words ? (
              <span role="alert">{job.words}</span>
            ) : (
              <span role="status">{words.t('export.unsaved', { name: job.name })}</span>
            )}
          </NeutralNote>
        )}
        {job.kind === 'refused' && (
          <NeutralNote>
            <span role="alert">{job.reasons.join(' ')}</span>
          </NeutralNote>
        )}
        {job.kind === 'failed' && (
          <NeutralNote>
            <span role="alert">{job.words}</span>
          </NeutralNote>
        )}

        {folderFirst && (
          <p className="sr-export-note" id={folderNote}>
            {words.t('export.folderFirst')}
          </p>
        )}
        <div className="sr-export-actions">
          {running ? (
            <>
              <Button variant="stop" icon="stop" onPress={props.onStop}>
                {words.t('export.stop')}
              </Button>
              <Button variant="secondary" onPress={() => props.onOpenChange(false)}>
                {words.t('export.keepWorking')}
              </Button>
            </>
          ) : job.kind === 'unsaved' || captionsLeft ? (
            <>
              <Button variant="primary" icon="download" onPress={props.onSaveAgain}>
                {words.t(job.kind === 'done' ? 'export.saveCaptions' : 'export.saveAgain')}
              </Button>
              {/* A learner who changed the film can export it afresh without saving this one. */}
              <Button variant="secondary" icon="movie" isDisabled={!canStart} onPress={start}>
                {words.t('export.start')}
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              icon="movie"
              isDisabled={!canStart}
              onPress={start}
              aria-describedby={folderFirst ? folderNote : undefined}
            >
              {job.kind === 'failed' ? words.t('export.again') : words.t('export.start')}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
