/**
 * Updates people choose, in the desktop apps (15.10; spec 05 section 4.8, spec 07 section 9.7):
 * the Updates card in Settings, and the row at the foot of My films. Both show what the native
 * layer says (`HostInterface.updates`) and pass on what the person chose. Where the app doesn't
 * update itself, neither is here.
 */
import {
  UpdateError,
  type AppUpdates,
  type UpdateErrorCode,
  type UpdateOffer,
  type UpdateState,
} from '@storystage/host';
import { Button, Dialog, Toggle } from '@storystage/ui';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { sinceWords } from '../lesson/LessonPages.tsx';
import { words, type WordKey } from '../strings.ts';
import { TabMark } from './SettingsTabs.tsx';
import { useSettingsFrom } from './settingsFrom.ts';

/** Why Close and update now didn't: an update error, or the studio's own work isn't done. */
export type UpdateStop = UpdateErrorCode | 'exporting' | 'not_saved';

/** Saves the film, then closes and updates: why it couldn't, or `null` as StoryStage closes. */
export type CloseToUpdate = () => Promise<UpdateStop | null>;

const NEVER = () => () => undefined;

/** The state now, or `null` where the app doesn't update itself. */
export function useUpdateState(updates: AppUpdates | null): UpdateState | null {
  return useSyncExternalStore(updates?.subscribe ?? NEVER, () => updates?.state() ?? null);
}

/** Megabytes, or gigabytes to one place, as Windows and shops count them. */
export const sizeWords = (bytes: number): string =>
  bytes < 999_500_000
    ? words.t('update.mb', { n: Math.max(1, Math.round(bytes / 1e6)) })
    : words.t('update.gb', { n: (bytes / 1e9).toFixed(1) });

const STOP_WORDS: Readonly<Record<UpdateStop, WordKey>> = {
  offline: 'update.stop.offline',
  no_space: 'update.stop.noSpace',
  check_failed: 'update.stop.checkFailed',
  install_failed: 'update.stop.installFailed',
  busy: 'update.stop.busy',
  other_copy: 'update.stop.otherCopy',
  internal: 'update.stop.internal',
  exporting: 'update.stop.exporting',
  not_saved: 'update.stop.notSaved',
};

function stopWords(stop: UpdateStop, state: UpdateState): string {
  if (stop === 'offline' && !state.offer) return words.t('update.stop.lookOffline');
  if (stop === 'no_space' && state.needed !== null)
    return words.t('update.stop.noSpaceFor', { size: sizeWords(state.needed) });
  return words.t(STOP_WORDS[stop]);
}

/** The one line that says how things are. */
function headline(state: UpdateState): string | null {
  const { phase, offer } = state;
  const version = offer?.version ?? '';
  switch (phase) {
    case 'available':
      return offer?.kind === 'replacement'
        ? words.t('update.replacement')
        : words.t('update.available', { version });
    case 'downloading':
      return words.t('update.downloading', { version });
    case 'ready':
      return state.onClose
        ? words.t('update.onClose', { version })
        : words.t('update.ready', { version });
    case 'failed':
      return stopWords(state.error ?? 'internal', state);
    case 'checking':
      return words.t('update.checking');
    case 'upToDate':
      return words.t('update.upToDate');
    case 'onItsWay':
      return words.t('update.onItsWay');
    case 'idle':
      return null;
  }
}

/** How much has come, with Cancel beside it: not where Download was, or Close and update now. */
function Progress({
  state,
  offer,
  onCancel,
}: {
  state: UpdateState;
  offer: UpdateOffer;
  onCancel: () => void;
}) {
  const { bytes } = offer;
  // The manifest's size isn't signed, so what has come can pass it.
  const got = bytes === null ? state.received : Math.min(state.received, bytes);
  return (
    <div className="st-update-progress">
      <progress
        aria-label={words.t('update.progress')}
        {...(bytes === null ? {} : { max: bytes, value: got })}
      />
      <span>
        {bytes === null
          ? words.t('update.got', { got: sizeWords(got) })
          : words.t('update.gotOf', { got: sizeWords(got), size: sizeWords(bytes) })}
      </span>
      <Button onPress={onCancel}>{words.t('update.cancel')}</Button>
    </div>
  );
}

/** What's there to choose, with its buttons: the same in Settings and on My films. */
function Choice({
  updates,
  state,
  onCloseToUpdate,
  onNotNow,
}: {
  updates: AppUpdates;
  state: UpdateState;
  onCloseToUpdate: CloseToUpdate;
  /** Left out where the notice isn't showing. */
  onNotNow?: (() => void) | undefined;
}) {
  const { phase, offer, error } = state;
  const box = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState<UpdateStop | null>(null);
  /** Times StoryStage couldn't close to update. The focus then goes to the line that says why. */
  const [refused, setRefused] = useState(0);
  const reason = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (refused > 0) reason.current?.focus();
  }, [refused]);
  const [showNew, setShowNew] = useState(false);

  /**
   * Each step's buttons are new ones, so a second press never lands on the next step's: Download
   * twice isn't Cancel. The focus goes with the old button, so it comes here, for the next Tab.
   * React says nothing of a blur as it takes a focused button away, so `inside` stays true.
   */
  const step = `${phase} ${state.onClose}`;
  const inside = useRef(false);
  useEffect(() => {
    if (inside.current && document.activeElement === document.body) box.current?.focus();
  }, [step]);

  const ask = (request: () => Promise<void>) => {
    setStop(null);
    setRefused(0);
    request().catch((e: unknown) => setStop(e instanceof UpdateError ? e.code : 'internal'));
  };
  const closeNow = async () => {
    setStop(null);
    const why = await onCloseToUpdate();
    setStop(why);
    if (why) setRefused((times) => times + 1);
  };

  const notNow = onNotNow && (
    <Button
      variant="quiet"
      onPress={() => {
        ask(updates.notNow);
        onNotNow();
      }}
    >
      {words.t('update.notNow')}
    </Button>
  );
  const download = (label: WordKey) => (
    <Button icon="download" onPress={() => ask(updates.download)}>
      {words.t(label)}
    </Button>
  );

  const whatsNew = (phase === 'available' || phase === 'ready') && offer?.notes && (
    <Button
      variant="quiet"
      icon={showNew ? 'expand_circle_up' : 'expand_circle_down'}
      aria-expanded={showNew}
      onPress={() => setShowNew(!showNew)}
    >
      {words.t('update.new')}
    </Button>
  );

  let buttons: ReactNode = null;
  if (phase === 'available')
    buttons = (
      <>
        {download('update.download')}
        {whatsNew}
        {notNow}
      </>
    );
  else if (phase === 'ready')
    buttons = (
      <>
        <Button onPress={() => void closeNow()}>{words.t('update.closeNow')}</Button>
        {!state.automatic && (
          <Button onPress={() => ask(() => updates.installOnClose(!state.onClose))}>
            {words.t(state.onClose ? 'update.notOnClose' : 'update.whenIClose')}
          </Button>
        )}
        {whatsNew}
        {notNow}
      </>
    );
  else if (phase === 'failed')
    buttons = (
      <>
        {offer ? (
          download('update.tryAgain')
        ) : (
          <Button onPress={() => ask(updates.check)}>{words.t('update.tryAgain')}</Button>
        )}
        {notNow}
      </>
    );

  const line = headline(state);
  const replacement = offer?.kind === 'replacement' ? offer : null;
  const saysStop = stop !== null && error === null;
  // Trying again may fetch more than before: the full update after a small one (spec 05, 4.10).
  const saysSize = phase === 'available' || error === 'install_failed' || error === 'check_failed';
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="st-update"
      data-strong={replacement !== null}
      onFocus={() => (inside.current = true)}
      onBlur={() => (inside.current = false)}
    >
      {line && (
        <p ref={saysStop ? null : reason} tabIndex={-1} className="st-update-line">
          {line}
        </p>
      )}
      {phase === 'available' && replacement && (
        <p className="st-note">
          {replacement.reason && `${replacement.reason} `}
          {words.t('update.replacementWith', { version: replacement.version })}
        </p>
      )}
      {saysSize && offer && offer.bytes !== null && (
        <p className="st-note">
          {phase === 'failed' && offer.afterSmall && `${words.t('update.nowFull')} `}
          {words.t('update.size', { size: sizeWords(offer.bytes) })}
        </p>
      )}
      {phase === 'downloading' && offer && (
        <Progress state={state} offer={offer} onCancel={() => ask(updates.cancel)} />
      )}
      {phase === 'ready' && state.onClose && (
        <p className="st-note">{words.t('update.staysClosed')}</p>
      )}
      {saysStop && (
        // An alert, unless the focus comes here: then it would be said twice.
        <p
          ref={reason}
          tabIndex={-1}
          role={refused > 0 ? undefined : 'alert'}
          className="st-update-stop"
        >
          {stopWords(stop, state)}
        </p>
      )}
      {whatsNew && showNew && <p className="st-update-notes">{offer?.notes}</p>}
      {buttons && (
        <div key={step} className="st-update-actions">
          {buttons}
        </div>
      )}
    </div>
  );
}

/** Says each new state once: a line that's there before its words, so every reader hears them. */
function Said({ state }: { state: UpdateState | null }) {
  return (
    <p role="status" className="ss-visually-hidden">
      {state && headline(state)}
    </p>
  );
}

/**
 * The row at the foot of My films (the owner, 26 Dec 2026): never while a film is open, never on
 * a device with a class list, whose films page is a pupil's, and never under a dialog. It's the
 * last thing on the page and sticks to its foot, so it moves no film as it comes.
 */
export function UpdateNotice({
  updates,
  onCloseToUpdate,
  waits,
}: {
  updates: AppUpdates | null;
  onCloseToUpdate: CloseToUpdate;
  /** A dialog is open: the notice waits for it to close. */
  waits: boolean;
}) {
  const state = useUpdateState(updates);
  if (!updates) return null;
  const due = state?.notice && !state.managedBy && !waits ? state : null;
  return (
    <>
      <Said state={due} />
      {due && (
        <section className="ls-update" aria-label={words.t('update.title')}>
          <Choice
            updates={updates}
            state={due}
            onCloseToUpdate={onCloseToUpdate}
            onNotNow={() => document.querySelector<HTMLElement>('.ls-films [role="row"]')?.focus()}
          />
        </section>
      )}
    </>
  );
}

const MANAGER_WORDS = {
  school: 'update.bySchool',
  installer: 'update.byInstaller',
} as const satisfies Record<NonNullable<UpdateState['managedBy']>, WordKey>;

function UpdatesCard({
  version,
  updates,
  state,
  onCloseToUpdate,
}: {
  version: string | null;
  updates: AppUpdates;
  state: UpdateState;
  onCloseToUpdate: CloseToUpdate;
}) {
  const { phase, managedBy, heldAt, withdrawn } = state;
  const from = useSettingsFrom();
  const lookable = phase === 'idle' || phase === 'upToDate' || phase === 'onItsWay';
  const replacing = state.offer?.kind === 'replacement' && phase === 'available';
  return (
    <section className="st-card" aria-labelledby="st-updates-title">
      <h2 id="st-updates-title" className="st-card-title">
        {words.t('update.title')}
      </h2>
      {version !== null && <p className="st-note">{words.t('about.version', { version })}</p>}
      <Said state={managedBy ? null : state} />
      {/* A version with a fault, where the offer below doesn't already say so. */}
      {withdrawn !== null && !replacing && (
        <p className="st-update-stop">
          {words.t('update.replacement')} {withdrawn}
        </p>
      )}
      {managedBy ? (
        <p className="st-note">
          {heldAt
            ? words.t('update.held', { version: heldAt })
            : managedBy === 'school' && from !== 'school'
              ? words.t('update.offHere')
              : words.t(MANAGER_WORDS[managedBy])}
        </p>
      ) : (
        <>
          <Choice
            updates={updates}
            state={state}
            onCloseToUpdate={onCloseToUpdate}
            onNotNow={state.notice ? () => undefined : undefined}
          />
          {(lookable || phase === 'checking') && (
            <div className="st-update-actions">
              <Button
                icon="replay"
                isDisabled={phase === 'checking'}
                onPress={() => void updates.check().catch(() => undefined)}
              >
                {words.t('update.check')}
              </Button>
            </div>
          )}
          {lookable && state.checkedAt && (
            <p className="st-note">
              {words.t('update.looked', { when: sinceWords(state.checkedAt) })}
            </p>
          )}
          <Toggle
            isSelected={state.automatic}
            isDisabled={state.automaticLocked}
            onChange={(on) => void updates.setAutomatic(on).catch(() => undefined)}
          >
            {words.t('update.automatic')}
          </Toggle>
          <p className="st-note">
            {words.t(state.automaticLocked ? 'update.automaticSchool' : 'update.automaticHelp')}
          </p>
        </>
      )}
    </section>
  );
}

/** Whether there's something to choose, or this version has a fault. */
const wantsALook = (state: UpdateState | null) =>
  !!state && (state.notice || state.withdrawn !== null);

/**
 * Whether this version has a fault. Settings opens at Updates then: where there's a class list,
 * nowhere else says so (spec 05, section 4.3).
 */
export const thisVersionHasAFault = (updates: AppUpdates | null): boolean =>
  !!updates && updates.state().withdrawn !== null;

/** On Settings' tab that has the Updates card, while there's something to choose or a fault. */
export function UpdateMark({ updates }: { updates: AppUpdates | null }) {
  const state = useUpdateState(updates);
  if (state && state.withdrawn !== null)
    return <TabMark icon="error" said={words.t('settings.tab.fault')} />;
  return wantsALook(state) ? (
    <TabMark icon="download" said={words.t('settings.tab.update')} />
  ) : null;
}

/**
 * A tab's cards with Updates among them: first while there's something to choose, or this version
 * has a fault, and otherwise last. It keeps its place while Settings is open, so it never moves
 * from under a finger.
 */
export function WithUpdates({
  version,
  updates,
  onCloseToUpdate,
  children,
}: {
  /** The installed version, as About gives it. */
  version: string | null;
  updates: AppUpdates | null;
  onCloseToUpdate: CloseToUpdate;
  children?: ReactNode;
}) {
  const state = useUpdateState(updates);
  const [first] = useState(() => wantsALook(state));
  const card = updates && state && (
    <div className="st-page">
      <UpdatesCard
        version={version}
        updates={updates}
        state={state}
        onCloseToUpdate={onCloseToUpdate}
      />
    </div>
  );
  return (
    <>
      {first && card}
      {children}
      {!first && card}
    </>
  );
}

/** `CloseToUpdate` for the studio: what's unfinished first, then the film, then the app. */
export const closingToUpdate =
  ({
    updates,
    exporting,
    save,
  }: {
    updates: AppUpdates | null;
    /** A film is being exported, or is made and not saved: only the studio knows. */
    exporting: boolean;
    /** Saves the open film; true if there's nothing to save. */
    save: () => Promise<boolean>;
  }): CloseToUpdate =>
  async () => {
    if (!updates) return 'internal';
    if (exporting) return 'exporting';
    // A save that threw is a film not saved: nothing closes.
    if (!(await save().catch(() => false))) return 'not_saved';
    try {
      await updates.installNow();
      return null;
    } catch (e) {
      return e instanceof UpdateError ? e.code : 'internal';
    }
  };

/**
 * Close and update now, with a cover over the whole studio from the press until StoryStage closes
 * or says why it can't. Checking the update again takes seconds, after the film is saved, and
 * anything changed in that time would be lost (S8's review). It's kept here, not by the button,
 * which goes when Settings closes or the update's state changes.
 */
export function useCloseToUpdate(from: Parameters<typeof closingToUpdate>[0]): {
  readonly closeToUpdate: CloseToUpdate;
  readonly cover: ReactNode;
} {
  const [closing, setClosing] = useState(false);
  const said = useId();
  const close = closingToUpdate(from);
  return {
    closeToUpdate: async () => {
      setClosing(true);
      const why = await close();
      if (why) setClosing(false);
      return why;
    },
    cover: closing && (
      <Dialog
        isOpen
        onOpenChange={() => undefined}
        isDismissable={false}
        title={words.t('update.closingTitle')}
        icon="hourglass_empty"
        width={560}
        describedBy={said}
      >
        <p id={said} className="st-update-cover">
          {words.t('update.closing')}
        </p>
      </Dialog>
    ),
  };
}
