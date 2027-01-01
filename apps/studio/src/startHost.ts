/**
 * Which host the studio starts on (spec 05; decision 0003): the Tauri apps' native layer when the
 * studio runs inside one, and the browser version's otherwise. Inside an app, Tauri's own API is
 * loaded here, only there, and `tauriHost` reads the policy, the version, the picker, the shipped
 * Backstage and speech from it. The Prompter reaches Claude through the native layer
 * (`tauriTransport`, over S8's `prompter_send`), with the same `invoke` and `Channel` as speech;
 * the browser version's host keeps it off.
 */
import { logProblem } from '@storystage/diagnostics';
import type { FilmDevice } from '@storystage/export';
import { onIPadOrIPhone } from '@storystage/stage/quality';
import {
  browserHost,
  tauriHost,
  type ChannelClass,
  type HostInterface,
  type Invoke,
} from '@storystage/host';
import { tauriTransport } from '@storystage/prompter';

/** What `@tauri-apps/api/core` gives the studio. */
export interface TauriCore {
  readonly invoke: Invoke;
  readonly Channel: ChannelClass;
}

/** Whether the page runs inside a Tauri app: Tauri 2 puts its internals on the window. */
export const inTauri = (window: object = globalThis): boolean => '__TAURI_INTERNALS__' in window;

/** Whether the studio is running in the Windows app, by the web view's own name for its system. */
export const inWindowsApp = (
  window: object = globalThis,
  userAgent: string = navigator.userAgent,
): boolean => inTauri(window) && /\bWindows NT\b/.test(userAgent);

/**
 * A Chromebook, a Mac, an iPad or iPhone, or the Windows app, whose longest film or sizes may differ
 * (`longestFilm`, `sizesOn`; spec 08 section 4).
 */
export const whichComputer = (
  userAgent: string = navigator.userAgent,
  window: object = globalThis,
  maxTouchPoints: number = navigator.maxTouchPoints,
): FilmDevice['computer'] => {
  // Before the Mac, as Safari on an iPad says it's one.
  if (onIPadOrIPhone({ userAgent, maxTouchPoints })) return 'iPadOrIPhone';
  if (/\bCrOS\b/.test(userAgent)) return 'chromebook';
  if (/\bMacintosh\b/.test(userAgent)) return 'mac';
  return inWindowsApp(window, userAgent) ? 'windowsApp' : undefined;
};

const loadTauri = async (): Promise<TauriCore> => {
  const core = await import('@tauri-apps/api/core');
  return { invoke: core.invoke as Invoke, Channel: core.Channel as unknown as ChannelClass };
};

/**
 * The host to start the studio on. Inside an app that can't read its native layer, the browser
 * version's host keeps the studio working, and the problem is logged for whoever looks into it.
 */
export async function startHost(
  options: { window?: object; load?: () => Promise<TauriCore> } = {},
): Promise<HostInterface> {
  if (!inTauri(options.window)) {
    // A scripted Prompter, study mode on, or updates to step through, for the browser tests, in development only: a
    // release build drops it.
    if (
      import.meta.env.DEV &&
      globalThis.window &&
      ('__storystagePrompter' in globalThis.window ||
        '__storystageStudy' in globalThis.window ||
        '__storystagePolicy' in globalThis.window ||
        '__storystageUpdates' in globalThis.window ||
        '__storystageClosing' in globalThis.window)
    ) {
      const { devAsked, devHost } = await import('./prompter/devPrompter.ts');
      if (devAsked()) return devHost();
    }
    return browserHost;
  }
  try {
    const { invoke, Channel } = await (options.load ?? loadTauri)();
    return await tauriHost(invoke, tauriTransport(invoke, Channel), Channel, () =>
      logProblem('A film went into its place by its path: the disk refused the usual way.'),
    );
  } catch (e) {
    logProblem(
      'StoryStage could not reach the app’s native layer; it runs as the browser version.',
      e,
    );
    return browserHost;
  }
}
