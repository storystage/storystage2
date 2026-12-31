/**
 * The browser tests' host, in development only: a scripted Prompter (WP13c), and study mode on
 * (WP7.13). `startHost` loads this behind `import.meta.env.DEV`, so a release build has no way to
 * reach it. A test puts what it wants on the window before the page loads:
 *
 *     window.__storystagePrompter = { level: 'full', replies: [testReply([...]), …] };
 *     window.__storystagePrompter = { replies: [], key: 'absent' }; // the set-up wizard
 *     window.__storystageStudy = true;
 *     window.__storystagePolicy = { source: 'unreadable', … }; // this device's settings (spec 05)
 *     window.__storystageUpdates = { phase: 'available', … }; // the apps' updates (15.10), then
 *     window.__storystagePretendUpdates.set({ … }); // each state after it
 *     window.__storystageClosing = true; // the desktop apps' window: then
 *     await window.__storystagePretendClosing.press(); // the person's X
 *     window.__storystageReportEmails = []; // Report this reply's email, kept here, not opened
 *     window.__storystagePrompterRequests = []; // each request sent, kept for a test
 *
 * Each Prompter request takes the next reply, built with `@storystage/prompter/testing`'s
 * `testReply`. Study mode on is a policy from a trusted source with `study.enabled`, as a school's
 * would be (spec 14 section 6.1); the browser version's own policy never has it.
 */
import {
  browserHost,
  type HostInterface,
  type PolicyInForce,
  type PrompterLevel,
  type UpdateState,
} from '@storystage/host';
import { pretendUpdates, type PretendUpdates } from '@storystage/host/testing/pretend-updates';
import { pretendClosing, type PretendClosing } from '@storystage/host/testing/pretend-closing';
import {
  scriptedTransport,
  type KeyStatus,
  type PrompterEvent,
  type PrompterKey,
} from '@storystage/prompter';

export interface DevPrompter {
  /** The class's level. Full by default. */
  readonly level?: PrompterLevel;
  /** One reply for each request, in order. A request after the last is told there's no more. */
  readonly replies: readonly (readonly PrompterEvent[])[];
  /**
   * The key's commands, for the set-up wizard (WP13.6), starting with a key stored or not. Add
   * key stores one at once, with no system dialog; while there's none the Prompter isn't set up.
   * Left out, the host has no key commands and the Prompter is set up.
   */
  readonly key?: KeyStatus;
}

declare global {
  interface Window {
    __storystagePrompter?: DevPrompter;
    __storystageStudy?: boolean;
    /** What this device's settings say, over the browser version's (spec 05 section 3.8). */
    __storystagePolicy?: Partial<PolicyInForce>;
    /** The state the apps' updates start in. */
    __storystageUpdates?: Partial<UpdateState>;
    /** Those updates, for a test to step on. */
    __storystagePretendUpdates?: PretendUpdates;
    /** A window that asks before it closes, as the desktop apps' does (spec 05 section 6.7). */
    __storystageClosing?: boolean;
    /** That window, for a test to close. */
    __storystagePretendClosing?: PretendClosing;
    /** Each report's email "opened" (spec 04 section 4.6): the apps' `openReportEmail` stand-in. */
    __storystageReportEmails?: { subject: string; body: string }[];
    /** Each Prompter request sent, kept here for a test to read (spec 04 section 4.6). */
    __storystagePrompterRequests?: unknown[];
  }
}

/** Whether a test has asked for anything here. */
export const devAsked = (): boolean =>
  globalThis.window?.__storystagePrompter !== undefined ||
  globalThis.window?.__storystageStudy === true ||
  globalThis.window?.__storystagePolicy !== undefined ||
  globalThis.window?.__storystageUpdates !== undefined ||
  globalThis.window?.__storystageClosing === true;

/** The browser version's host with the scripted Prompter in it. */
export function devPrompterHost(script: DevPrompter, host = browserHost): HostInterface {
  let next = 0;
  const transport = scriptedTransport((request) => {
    const kept = globalThis.window?.__storystagePrompterRequests;
    if (Array.isArray(kept)) kept.push(JSON.parse(JSON.stringify(request)));
    return script.replies[next++] ?? [{ type: 'error', code: 'internal' }];
  });
  let stored = script.key;
  const keys: PrompterKey = {
    add: async () => {
      stored = 'present';
      return 'saved';
    },
    status: async () => stored ?? 'absent',
    remove: async () => {
      stored = 'absent';
    },
  };
  return {
    ...host,
    ...(script.key ? { prompterKey: keys } : {}),
    policy: {
      ...host.policy,
      prompter: { ...host.policy.prompter, level: script.level ?? 'full' },
    },
    prompter: {
      status: async () =>
        stored === 'absent' ? { available: false, reason: 'no_key' } : transport.status(),
      send: (request, signal) => transport.send(request, signal),
    },
    ...(Array.isArray(globalThis.window?.__storystageReportEmails)
      ? {
          openReportEmail: async (subject: string, body: string) => {
            globalThis.window.__storystageReportEmails!.push({ subject, body });
            return true;
          },
        }
      : {}),
  };
}

/** With updates to step through, as in the Windows app, if the test asked for them. */
function withUpdates(host: HostInterface): HostInterface {
  const start = globalThis.window?.__storystageUpdates;
  if (!start) return host;
  const updates = pretendUpdates(start);
  globalThis.window.__storystagePretendUpdates = updates;
  return { ...host, version: '1.0.0', updates };
}

/** With a window that asks before it closes, as the desktop apps' does, if the test wants one. */
function withClosing(host: HostInterface): HostInterface {
  if (globalThis.window?.__storystageClosing !== true) return host;
  const closing = pretendClosing();
  globalThis.window.__storystagePretendClosing = closing;
  return { ...host, closing };
}

/** The browser version's host with what the test put on the window. */
export function devHost(): HostInterface {
  const script = globalThis.window?.__storystagePrompter;
  const given = globalThis.window?.__storystagePolicy;
  const start = given
    ? { ...browserHost, policy: { ...browserHost.policy, ...given } }
    : browserHost;
  const host = withClosing(withUpdates(script ? devPrompterHost(script, start) : start));
  if (globalThis.window?.__storystageStudy !== true) return host;
  return { ...host, policy: { ...host.policy, trusted: true, study: { enabled: true } } };
}
