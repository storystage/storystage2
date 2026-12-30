/**
 * Contract: updates people choose, in the desktop apps (15.10, spec 05 section 4). The native
 * layer checks, downloads, checks the signature and installs. The studio shows what it says and
 * passes on what the person chose: no command here takes a version, an address or a file.
 *
 * Owners: S8 (the native side) and S5 (Settings and the notice). A change here is a `contract`
 * pull request reviewed by both.
 */
import type { ChannelClass, Invoke } from './speech.ts';

/**
 * - `idle`: nothing known yet, or the last thing is over.
 * - `onItsWay`: a newer build exists, but the rollout hasn't reached this device (4.3). Never say
 *   "up to date" for it.
 * - `ready`: downloaded and its signature checked, waiting to be installed. It's kept if the app
 *   closes without installing it, and is `ready` again after the next start's look.
 * - `failed`: see `error`. The app is as it was.
 */
export const UPDATE_PHASES = [
  'idle',
  'checking',
  'upToDate',
  'onItsWay',
  'available',
  'downloading',
  'ready',
  'failed',
] as const;
export type UpdatePhase = (typeof UPDATE_PHASES)[number];

/** One code per cause (4.8). D writes the words. */
export const UPDATE_ERROR_CODES = [
  /**
   * With an `offer`, the download stopped, and starts again from the beginning. With none, the look
   * failed: no internet, or something else answered, such as a school's filter.
   */
  'offline',
  /** No room for the update and the copy the installer needs: `needed` says how much. */
  'no_space',
  /** What was downloaded isn't a StoryStage update. It has been deleted. Never for a look. */
  'check_failed',
  /** The last install didn't finish: this is still the old version. */
  'install_failed',
  /** `installNow` while a file is being written, or with nothing ready. Nothing closed, and an
   * update that was `ready` still is. */
  'busy',
  /** `installNow` with another copy of StoryStage open, which installing would end with its film
   * unsaved. The update is still `ready`. */
  'other_copy',
  'internal',
] as const;
export type UpdateErrorCode = (typeof UPDATE_ERROR_CODES)[number];

export class UpdateError extends Error {
  readonly code: UpdateErrorCode;

  constructor(code: UpdateErrorCode) {
    super(`Update: ${code}`);
    this.name = 'UpdateError';
    this.code = code;
  }
}

/** Who else looks after updates here. Then there are no buttons, only the version and this. */
export const UPDATE_MANAGERS = ['school', 'installer'] as const;
/** `school`: its settings turn updates off or hold a version. `installer`: the .msi was used. */
export type UpdateManager = (typeof UPDATE_MANAGERS)[number];

/**
 * The longest `notes` or `reason`, in characters as `Array.from` counts them, so an emoji is one
 * here and in Rust. The manifest isn't signed (4.5). Anything longer is cut, never refused.
 */
export const UPDATE_TEXT_LIMIT = 600;

export interface UpdateOffer {
  readonly version: string;
  /** `newer`, or `replacement` where this version was withdrawn: it may be an older one. */
  readonly kind: 'newer' | 'replacement';
  /** The download's size, or `null` if the manifest doesn't say. */
  readonly bytes: number | null;
  /** What's new. Plain text: never links or formatting. Always empty for a `replacement`. */
  readonly notes: string;
  /** Why this version was withdrawn, for a `replacement`. Plain text; may be empty. */
  readonly reason: string;
  /** A small update to this version failed here, so this is the full one: a bigger download. */
  readonly afterSmall: boolean;
}

export interface UpdateState {
  readonly phase: UpdatePhase;
  /** Who looks after updates here, or `null` for the person at the computer. */
  readonly managedBy: UpdateManager | null;
  /** The version the school holds this device on (`update.pin`), or `null`. */
  readonly heldAt: string | null;
  /** Why the installed version was withdrawn, or `null` if it wasn't. Kept with `heldAt` too. */
  readonly withdrawn: string | null;
  /**
   * Update automatically. Turned on while an update is `available`, it starts the download at
   * once.
   */
  readonly automatic: boolean;
  /** The school chose `automatic`: show the control disabled. */
  readonly automaticLocked: boolean;
  /** Whether the update that's `ready` installs when the app closes: chosen, or `automatic`. */
  readonly onClose: boolean;
  /**
   * Whether the notice is due: an update is `available`, a download someone asked for is under way
   * or `ready`, or a download or an install `failed`; and Not now isn't in force for it. Never for
   * a look that failed, nor for what `automatic` does by itself. The studio still decides where and
   * when it may show (4.8).
   */
  readonly notice: boolean;
  /** When the last look that worked finished, as an ISO date and time, or `null`. */
  readonly checkedAt: string | null;
  /**
   * In `available`, `downloading` and `ready`, and in `failed` after a download. `null` otherwise,
   * so with `install_failed` it's `null` until the next look has finished.
   */
  readonly offer: UpdateOffer | null;
  /** Bytes so far, in `downloading`. About once a second. */
  readonly received: number;
  /** With `no_space`, how many bytes have to be free in all; otherwise `null`. */
  readonly needed: number | null;
  readonly error: UpdateErrorCode | null;
}

export interface AppUpdates {
  /** The state now. The same object until it changes, so it suits `useSyncExternalStore`. */
  state(): UpdateState;
  /** Calls `listener` after each change. Returns how to stop. */
  subscribe(listener: () => void): () => void;
  /**
   * Check for updates: at once, whenever the last look was. It does nothing in `downloading`. A
   * `ready` update stays ready unless a different build is now the right one. A look that fails
   * leaves an `available` or `ready` update as it was, and never `failed`.
   */
  check(): Promise<void>;
  download(): Promise<void>;
  cancel(): Promise<void>;
  /** Hides the notice: for a week for a newer version, until the next start for a replacement. */
  notNow(): Promise<void>;
  /**
   * Close and update now. **Save the film first, and call this only if that worked.** The app
   * closes, updates and opens again, so this normally never settles. It rejects with an
   * `UpdateError`, with nothing closed, if it can't start.
   */
  installNow(): Promise<void>;
  /** Update when I close. The app stays closed afterwards. */
  installOnClose(on: boolean): Promise<void>;
  /** Ignored where `automaticLocked`. */
  setAutomatic(on: boolean): Promise<void>;
}

/** The Tauri commands (4.8). Those with `on` take only that. */
export const UPDATE_COMMANDS = {
  /** Takes `{ channel }`, answers with the state, then sends each new one on the channel. */
  watch: 'update_watch',
  check: 'update_check',
  download: 'update_download',
  cancel: 'update_cancel',
  notNow: 'update_not_now',
  installNow: 'update_install_now',
  installOnClose: 'update_install_on_close',
  setAutomatic: 'update_automatic',
} as const;

const isOneOf = <T>(list: readonly T[], value: unknown): value is T => list.includes(value as T);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const cut = (text: string): string =>
  text.length <= UPDATE_TEXT_LIMIT ? text : [...text].slice(0, UPDATE_TEXT_LIMIT).join('');
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const isVersion = (value: unknown): value is string =>
  typeof value === 'string' && VERSION.test(value);

function isOffer(value: unknown): value is UpdateOffer {
  return (
    isObject(value) &&
    isVersion(value.version) &&
    isOneOf(['newer', 'replacement'] as const, value.kind) &&
    (value.bytes === null || isCount(value.bytes)) &&
    typeof value.notes === 'string' &&
    typeof value.reason === 'string' &&
    typeof value.afterSmall === 'boolean'
  );
}

/** True if a reply from the native layer has the shape of `UpdateState`. */
export function isUpdateState(value: unknown): value is UpdateState {
  return (
    isObject(value) &&
    isOneOf(UPDATE_PHASES, value.phase) &&
    (value.managedBy === null || isOneOf(UPDATE_MANAGERS, value.managedBy)) &&
    (value.heldAt === null || isVersion(value.heldAt)) &&
    (value.withdrawn === null || typeof value.withdrawn === 'string') &&
    typeof value.automatic === 'boolean' &&
    typeof value.automaticLocked === 'boolean' &&
    typeof value.onClose === 'boolean' &&
    typeof value.notice === 'boolean' &&
    (value.checkedAt === null || typeof value.checkedAt === 'string') &&
    (value.offer === null || isOffer(value.offer)) &&
    isCount(value.received) &&
    (value.needed === null || isCount(value.needed)) &&
    (value.error === null || isOneOf(UPDATE_ERROR_CODES, value.error))
  );
}

/** The state in a reply, with any long text cut, or `null` if it isn't one. */
function readState(value: unknown): UpdateState | null {
  if (!isUpdateState(value)) return null;
  const { offer, withdrawn } = value;
  return {
    ...value,
    withdrawn: withdrawn === null ? null : cut(withdrawn),
    offer: offer && { ...offer, notes: cut(offer.notes), reason: cut(offer.reason) },
  };
}

/** A command that failed answers with its code as text. Anything else is `internal`. */
const asError = (reason: unknown): UpdateError =>
  new UpdateError(isOneOf(UPDATE_ERROR_CODES, reason) ? reason : 'internal');

/**
 * The desktop apps' updates, over the native commands. `null` if the native layer has none, or
 * answers with something else, so the studio then shows the version only.
 */
export async function tauriUpdates(
  invoke: Invoke,
  Channel: ChannelClass,
): Promise<AppUpdates | null> {
  const listeners = new Set<() => void>();
  let heard: UpdateState | null = null;
  const channel = new Channel();
  channel.onmessage = (message) => {
    const state = readState(message);
    if (!state) return;
    heard = state;
    for (const listener of [...listeners]) listener();
  };
  let first: UpdateState;
  try {
    const reply = readState(await invoke(UPDATE_COMMANDS.watch, { channel }));
    if (!reply) return null;
    first = reply;
  } catch {
    return null;
  }

  const call = async (command: string, args?: Record<string, unknown>) => {
    try {
      await invoke(command, args);
    } catch (reason) {
      throw asError(reason);
    }
  };
  return {
    // Anything heard on the channel is newer than the first answer.
    state: () => heard ?? first,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    check: () => call(UPDATE_COMMANDS.check),
    download: () => call(UPDATE_COMMANDS.download),
    cancel: () => call(UPDATE_COMMANDS.cancel),
    notNow: () => call(UPDATE_COMMANDS.notNow),
    installNow: () => call(UPDATE_COMMANDS.installNow),
    installOnClose: (on) => call(UPDATE_COMMANDS.installOnClose, { on }),
    setAutomatic: (on) => call(UPDATE_COMMANDS.setAutomatic, { on }),
  };
}
