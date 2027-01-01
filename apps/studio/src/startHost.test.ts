import { browserHost, POLICY_COMMAND, type Invoke } from '@storystage/host';
import { NATIVE_COMMANDS, offTransport } from '@storystage/prompter';
import { describe, expect, it, vi } from 'vitest';
import policyInForce from '../../desktop/src-tauri/policy/fixtures/policy-in-force.json';
import { inTauri, inWindowsApp, startHost, whichComputer } from './startHost.ts';

// The host the studio starts on: the apps' native layer inside Tauri, the browser's otherwise.

class FakeChannel {
  onmessage: (message: unknown) => void = () => {};
}

/** A Tauri app's native layer, answering what it's given and logging what it's asked. */
function fakeApp(answers: Record<string, unknown>) {
  const commands: string[] = [];
  const invoke: Invoke = async (command) => {
    commands.push(command);
    if (command in answers) return answers[command];
    throw new Error('not here');
  };
  const window = { __TAURI_INTERNALS__: {} };
  return { commands, window, load: async () => ({ invoke, Channel: FakeChannel }) };
}

describe('startHost', () => {
  it('starts on the browser version’s host outside an app, without loading Tauri', async () => {
    const load = vi.fn();
    expect(inTauri({})).toBe(false);
    expect(await startHost({ window: {}, load })).toBe(browserHost);
    expect(load).not.toHaveBeenCalled();
  });

  it('knows the Windows app from the browser version and the other apps', () => {
    const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/158.0.0.0';
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
    const app = { __TAURI_INTERNALS__: {} };
    expect(inWindowsApp(app, windows)).toBe(true);
    expect(inWindowsApp(app, mac)).toBe(false);
    expect(inWindowsApp({}, windows)).toBe(false);
  });

  it('knows a Chromebook, a Mac and the Windows app', () => {
    const chrome = (system: string) =>
      `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36`;
    expect(whichComputer(chrome('X11; CrOS x86_64 14541.0.0'))).toBe('chromebook');
    expect(whichComputer(chrome('Macintosh; Intel Mac OS X 10_15_7'))).toBe('mac');
    const windows = chrome('Windows NT 10.0; Win64; x64');
    expect(whichComputer(windows)).toBeUndefined();
    expect(whichComputer(windows, { __TAURI_INTERNALS__: {} })).toBe('windowsApp');
    expect(whichComputer(chrome('X11; Linux x86_64'))).toBeUndefined();
  });

  it('knows an iPad or iPhone, and takes no computer with a touch screen for one', () => {
    const on = (system: string, touches: number) =>
      whichComputer(`Mozilla/5.0 (${system}) AppleWebKit/605.1.15 Safari/605.1.15`, {}, touches);
    // Safari on an iPad says it's a Mac, unless it's asked for a phone's pages.
    const mac = 'Macintosh; Intel Mac OS X 10_15_7';
    expect(on(mac, 5)).toBe('iPadOrIPhone');
    expect(on('iPad; CPU OS 18_7 like Mac OS X', 5)).toBe('iPadOrIPhone');
    expect(on('iPhone; CPU iPhone OS 18_7 like Mac OS X', 5)).toBe('iPadOrIPhone');
    expect(on(mac, 0)).toBe('mac');
    expect(on('Windows NT 10.0; Win64; x64', 10)).toBeUndefined();
    expect(on('X11; CrOS x86_64 14541.0.0', 10)).toBe('chromebook');
    expect(on('Linux; Android 16; Pixel Tablet', 5)).toBeUndefined();
  });

  it('starts on the native layer inside an app, reading its version through Tauri', async () => {
    const app = fakeApp({ app_version: '1.2.3' });
    expect(inTauri(app.window)).toBe(true);
    const host = await startHost(app);
    expect(host).not.toBe(browserHost);
    expect(host.version).toBe('1.2.3');
    expect(app.commands).toContain('app_version');
    // No policy could be read, so the studio has no way to the Prompter.
    expect(host.prompter).toBe(offTransport);
  });

  it('gives the Prompter the native layer’s transport when the app’s policy is read', async () => {
    const app = fakeApp({
      app_version: '1.2.3',
      [POLICY_COMMAND]: policyInForce,
      [NATIVE_COMMANDS.status]: { available: true },
    });
    const host = await startHost(app);
    expect(host.policy.source).not.toBe('unreadable');
    expect(host.prompter).not.toBe(offTransport);
    // Asked of the app's own `prompter_status`, through the same `invoke` as the rest.
    expect(await host.prompter.status()).toEqual({ available: true });
    expect(app.commands).toContain(NATIVE_COMMANDS.status);
  });

  it('keeps the studio working as the browser version when the native layer can’t be loaded', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = await startHost({
      window: { __TAURI_INTERNALS__: {} },
      load: async () => {
        throw new Error('no Tauri');
      },
    });
    expect(host).toBe(browserHost);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
