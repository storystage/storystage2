/**
 * Contract: the host interface (decision 0028, spec 00 sections 1 and 6). The build hands one to
 * the studio at start-up, so the browser build and the Tauri build differ only in what they
 * pass. The studio never asks which host it is in.
 *
 * Owners: S8 and S5, and S7 for `speech`. `classes` and `picker` are S4's to use (8.4) and S8's to provide.
 */

import {
  offTransport,
  tauriKey,
  type PrompterKey,
  type PrompterTransport,
} from '@storystage/prompter';
import { bytesInvoke } from './bodies.ts';
import { browserPicker } from './browser-picker.ts';
import { browserStore } from './browser-store.ts';
import { storedClassFolders } from './class-folders.ts';
import { tauriClosing, type AppClosing } from './closing.ts';
import type { ClassFolders, FilePicker } from './files.ts';
import {
  tauriOpenLink,
  tauriOpenReportEmail,
  type OpenLink,
  type OpenReportEmail,
} from './links.ts';
import { readPickerKind, tauriPicker } from './tauri-picker.ts';
import { tauriStore } from './tauri-store.ts';
import { countingFor, tauriUsage, type PrompterUsage } from './usage.ts';
import { BROWSER_POLICY, readPolicy, type PolicyInForce } from './policy.ts';
import { tauriSpeech, type ChannelClass, type Invoke, type SpeechModels } from './speech.ts';
import { tauriUpdates, type AppUpdates } from './updates.ts';

export interface HostInterface {
  /** The policy in force, read once at start-up. */
  readonly policy: PolicyInForce;
  /** The native layer in the Tauri apps. `offTransport` in the browser version: no Prompter. */
  readonly prompter: PrompterTransport;
  /**
   * The Claude key's three commands, for the set-up wizard (spec 05 section 1.3; spec 04 section
   * 4.4). None of them takes or gives the key. `null` in the browser version, which has no Prompter.
   */
  readonly prompterKey: PrompterKey | null;
  /** The installed version, for About (spec 05 section 4.6). `null` in the browser version. */
  readonly version: string | null;
  /**
   * The speech models (spec 05 section 5). `null` in the browser version, and whenever the policy
   * in force doesn't allow dictation (`speech.dictation`, decision 0060), whatever the Prompter's level.
   */
  readonly speech: SpeechModels | null;
  /**
   * The pupil folders (spec 05 section 6, decision 0065). The Origin Private File System in the
   * browser version, and the native store in the Tauri apps (6.4).
   */
  readonly classes: ClassFolders;
  /**
   * The system's own file picker, for Save a copy, Open, Collect and Hand back (spec 05 section
   * 6.5). In the Tauri desktop apps, the system's dialog
   * opened by the native layer: on desktop, Android and iPad (iPad's own Files dialogs).
   */
  readonly picker: FilePicker;
  /**
   * The Prompter's use today on this device, per pupil, for the teacher (24.5, spec 05 section
   * 2.4). `null` in the browser version, which has no Prompter.
   */
  readonly prompterUsage: PrompterUsage | null;
  /**
   * Whether this device keeps the pupil folders' files for sure (spec 05 section 6.1). Always
   * `true` in the Tauri apps. In the browser version, whether the browser agreed to keep them, so
   * Settings can say "This browser may clear your films if space runs low" when it didn't.
   */
  storagePersistent(): Promise<boolean>;
  /**
   * Where the shipped Backstage is (decision 0062), for `openBackstage(folder)`: a URL ending in
   * `/`, with `backstage.json`, `models/`, `thumbnails/` and `sketches/` in it. In the Tauri apps,
   * the app's own read-only `backstage` protocol; in the browser version, `backstage/` beside the
   * app (spec 05 section 7).
   */
  readonly backstageFolder: string;
  /**
   * Opens a shipped credit's link, a licence's deed or an item's own page, in the system's
   * browser (spec 07 section 9.6a; spec 05 section 7b). The native layer opens only those links.
   * `null` in the browser version, where a plain link opens a new tab.
   */
  readonly openLink: OpenLink | null;
  /**
   * Opens the device's email with a Prompter report to StoryStage (spec 04 section 4.6), where
   * "Email it to StoryStage" is offered. `null` in the browser version, which has no Prompter.
   */
  readonly openReportEmail: OpenReportEmail | null;
  /**
   * Closing the window, in the desktop apps, which wait for the film to be saved first (spec 05
   * section 6.7). `null` in the browser version, where the page's own `beforeunload` asks, and in
   * the iPad and Android apps, which have no window to close.
   */
  readonly closing: AppClosing | null;
  /**
   * Updates people choose, in the desktop apps (15.10, spec 05 section 4). `null` wherever the app
   * doesn't update itself: the browser version, the iPad and Android apps, a build with no update
   * key, and an app whose native layer is older than this. Then Settings shows the version only.
   */
  readonly updates: AppUpdates | null;
}

const browserFiles = browserStore();

/** `backstage/` beside the app, where the browser version's Backstage is served. */
export function browserBackstageFolder(
  page: string | undefined = globalThis.location?.href,
): string {
  return new URL('backstage/', page ?? 'http://localhost/').href;
}

/** The Tauri command that gives the Backstage's address. It takes no arguments. */
export const BACKSTAGE_COMMAND = 'backstage_folder';

/** The two addresses the app's `backstage` protocol has: one on Windows and Android, one elsewhere. */
const BACKSTAGE_PROTOCOL = /^(backstage:\/\/localhost\/|http:\/\/backstage\.localhost\/)$/;

async function readBackstageFolder(invoke: Invoke): Promise<string> {
  try {
    const reply = await invoke(BACKSTAGE_COMMAND);
    return typeof reply === 'string' && BACKSTAGE_PROTOCOL.test(reply)
      ? reply
      : browserBackstageFolder();
  } catch {
    return browserBackstageFolder();
  }
}

/** The browser version's host (0022, 15.6): the Prompter has no way to reach anything. */
export const browserHost: HostInterface = {
  policy: BROWSER_POLICY,
  prompter: offTransport,
  prompterKey: null,
  version: null,
  speech: null,
  classes: storedClassFolders(browserFiles),
  picker: browserPicker(),
  prompterUsage: null,
  storagePersistent: () => browserFiles.persistent(),
  backstageFolder: browserBackstageFolder(),
  openLink: null,
  openReportEmail: null,
  closing: null,
  updates: null,
};

/** The Tauri command that returns the installed version. It takes no arguments. */
export const VERSION_COMMAND = 'app_version';

/** Three whole numbers, such as `1.4.2`: the versions the release workflow makes. */
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

async function readVersion(invoke: Invoke): Promise<string | null> {
  try {
    const reply = await invoke(VERSION_COMMAND);
    return typeof reply === 'string' && VERSION.test(reply) ? reply : null;
  } catch {
    return null;
  }
}

/**
 * The Tauri apps' host. `invoke` is Tauri's, and `prompter` is the native transport, both passed
 * in by the Tauri entry point so this package has no Tauri in it. If the policy can't be read,
 * the studio gets no way to reach the Prompter at all, as well as the native layer refusing.
 * `Channel` is Tauri's: without it there are no speech models. `filmWentByPath` is told when a film
 * couldn't be put in its place the usual way (`tauriPicker`).
 */
export async function tauriHost(
  invoke: Invoke,
  prompter: PrompterTransport,
  Channel?: ChannelClass,
  filmWentByPath?: () => void,
): Promise<HostInterface> {
  const [policy, version, pickerKind, backstageFolder, updates, files] = await Promise.all([
    readPolicy(invoke),
    readVersion(invoke),
    readPickerKind(invoke),
    readBackstageFolder(invoke),
    Channel ? tauriUpdates(invoke, Channel) : null,
    bytesInvoke(invoke),
  ]);
  const reachable = policy.source === 'unreadable' ? offTransport : prompter;
  const speech = policy.speech.dictation && Channel ? tauriSpeech(invoke, Channel) : null;
  const folders = storedClassFolders(tauriStore(files), { saveProgress: policy.progress.save });
  // Before anybody's folder opens. One that couldn't go is never read, and goes at a later start.
  if (policy.progress.clear) void folders.clearAllProgress().catch(() => undefined);
  return {
    policy,
    prompter: reachable,
    // The native layer refuses `key_add` itself while the level is Off (`refusedByPolicy`).
    prompterKey: tauriKey(invoke),
    version,
    speech,
    // Requests count against whoever's folder is open (24.5).
    classes: countingFor(folders, invoke),
    picker:
      pickerKind === 'browser'
        ? browserPicker()
        : tauriPicker(files, pickerKind === 'native-films', undefined, filmWentByPath),
    prompterUsage: tauriUsage(invoke),
    // The native store, in the app's own data: never cleared by a browser.
    storagePersistent: async () => true,
    backstageFolder,
    openLink: tauriOpenLink(invoke),
    openReportEmail: tauriOpenReportEmail(invoke),
    closing: Channel ? tauriClosing(invoke, Channel) : null,
    updates,
  };
}
