import { offTransport, scriptedTransport } from '@storystage/prompter';
import { describe, expect, it } from 'vitest';
import fixture from '../../../apps/desktop/src-tauri/policy/fixtures/policy-in-force.json';
import { browserHost, tauriHost, VERSION_COMMAND } from './host.ts';
import { POLICY_COMMAND } from './policy.ts';

const native = scriptedTransport(() => [{ type: 'end' }]);

const answering =
  (version: unknown) =>
  async (command: string): Promise<unknown> => {
    if (command === POLICY_COMMAND) return fixture;
    if (command === VERSION_COMMAND) return version;
    throw new Error(`Unexpected command: ${command}`);
  };

describe('the Tauri host', () => {
  it('finds the shipped Backstage through the app’s own protocol', async () => {
    const invoke = async (command: string): Promise<unknown> =>
      command === 'backstage_folder' ? 'http://backstage.localhost/' : answering('1.4.2')(command);
    expect((await tauriHost(invoke, native)).backstageFolder).toBe('http://backstage.localhost/');
  });

  it('never takes another address for the Backstage from the native layer', async () => {
    const invoke = async (command: string): Promise<unknown> =>
      command === 'backstage_folder' ? 'https://example.com/' : answering('1.4.2')(command);
    expect((await tauriHost(invoke, native)).backstageFolder).toMatch(/\/backstage\/$/);
    expect((await tauriHost(invoke, native)).backstageFolder).not.toContain('example.com');
  });

  it('opens credit links through the native layer', async () => {
    const asked: unknown[] = [];
    const invoke = async (command: string, args?: unknown): Promise<unknown> => {
      if (command === 'open_link') return void asked.push(args);
      return answering('1.4.2')(command);
    };
    const host = await tauriHost(invoke, native);
    expect(await host.openLink?.('https://kenney.nl/assets')).toBe(true);
    expect(asked).toEqual([{ url: 'https://kenney.nl/assets' }]);
  });

  it("opens a Prompter report in the device's email through the native layer", async () => {
    const asked: unknown[] = [];
    const invoke = async (command: string, args?: unknown): Promise<unknown> => {
      if (command === 'open_report_email') return void asked.push(args);
      return answering('1.4.2')(command);
    };
    const host = await tauriHost(invoke, native);
    expect(await host.openReportEmail?.('Report', 'It said\nthis')).toBe(true);
    expect(asked).toEqual([{ subject: 'Report', body: 'It said\nthis' }]);
  });

  it('says false when the native layer refuses the report or has no email app', async () => {
    const invoke = async (command: string): Promise<unknown> => {
      if (command === 'open_report_email') throw new Error('too_long');
      return answering('1.4.2')(command);
    };
    const host = await tauriHost(invoke, native);
    expect(await host.openReportEmail?.('Report', 'x')).toBe(false);
  });

  it('keeps files for sure, as the native store is never cleared by a browser', async () => {
    const host = await tauriHost(answering('1.4.2'), native);
    expect(await host.storagePersistent()).toBe(true);
  });

  it('keeps pupil folders through the native store', async () => {
    const asked: string[] = [];
    const invoke = async (command: string): Promise<unknown> => {
      asked.push(command);
      if (command === 'classes_read') throw 'not_found';
      return answering('1.4.2')(command);
    };
    const host = await tauriHost(invoke, native);
    expect(await host.classes.pupils()).toEqual([]);
    expect(asked).toContain('classes_read');
  });

  it('asks the native layer for the policy and the version', async () => {
    const host = await tauriHost(answering('1.4.2'), native);
    expect(host.policy.prompter.level).toBe('planOnly');
    expect(host.version).toBe('1.4.2');
    expect(host.prompter).toBe(native);
  });

  it('still starts if the native layer can’t answer, with the Prompter off', async () => {
    const host = await tauriHost(() => Promise.reject(new Error('no answer')), native);
    expect(host.policy.source).toBe('unreadable');
    expect(host.policy.prompter.level).toBe('off');
    expect(host.version).toBeNull();
  });

  // S5's review of #100: defence in depth, as well as the native layer refusing.
  it('gives the studio no way to reach the Prompter when the policy is unreadable', async () => {
    const broken = async (command: string): Promise<unknown> =>
      command === POLICY_COMMAND ? { prompter: { level: 'full' } } : '1.4.2';
    const host = await tauriHost(broken, native);
    expect(host.policy.source).toBe('unreadable');
    expect(host.prompter).toBe(offTransport);
  });

  it.each([['1.4.2-beta'], ['v1.4.2'], ['x'.repeat(500)], [7], [null]])(
    'shows no version for %s',
    async (reply) => {
      expect((await tauriHost(answering(reply), native)).version).toBeNull();
    },
  );
});

describe('speech models in the Tauri host', () => {
  const Channel = class {
    onmessage = () => {};
  };
  const withPolicy =
    (prompter: Record<string, unknown>, dictation = true) =>
    async (command: string): Promise<unknown> =>
      command === POLICY_COMMAND
        ? { ...fixture, prompter: { ...fixture.prompter, ...prompter }, speech: { dictation } }
        : '1.4.2';

  it('are there when dictation is allowed', async () => {
    const host = await tauriHost(answering('1.4.2'), native, Channel);
    expect(host.speech).not.toBeNull();
  });

  // Decision 0060: dictation doesn't depend on the Prompter.
  it.each([
    ['the Prompter is Off', { level: 'off' }],
    ['the Prompter has no voice input', { voiceInput: false }],
  ])('are still there when %s', async (_name, prompter) => {
    expect((await tauriHost(withPolicy(prompter), native, Channel)).speech).not.toBeNull();
  });

  it('are absent when the school turns dictation off', async () => {
    expect((await tauriHost(withPolicy({}, false), native, Channel)).speech).toBeNull();
  });

  it('are absent when the policy is unreadable', async () => {
    const host = await tauriHost(() => Promise.reject(new Error('no answer')), native, Channel);
    expect(host.speech).toBeNull();
  });

  it('are absent without Tauri’s Channel', async () => {
    expect((await tauriHost(answering('1.4.2'), native)).speech).toBeNull();
  });
});

describe('the browser host', () => {
  it('has no installed version', () => {
    expect(browserHost.version).toBeNull();
  });

  it('has no speech models', () => {
    expect(browserHost.speech).toBeNull();
  });

  it('leaves links to the browser, as a plain link opens a new tab', () => {
    expect(browserHost.openLink).toBeNull();
  });

  it('has no report email, as it has no Prompter', () => {
    expect(browserHost.openReportEmail).toBeNull();
  });
});

describe('the Claude key’s commands', () => {
  it('are the native layer’s three, and none takes or gives the key', async () => {
    const calls: [string, unknown][] = [];
    const invoke = async (command: string, args?: unknown): Promise<unknown> => {
      calls.push([command, args]);
      if (command === 'key_status') return 'present';
      if (command === 'key_add') return 'saved';
      if (command === 'key_remove') return null;
      return answering('1.4.2')(command);
    };
    const key = (await tauriHost(invoke, native)).prompterKey!;
    expect(await key.status()).toBe('present');
    expect(await key.add()).toBe('saved');
    await key.remove();
    expect(calls.filter(([c]) => c.startsWith('key_'))).toEqual([
      ['key_status', undefined],
      ['key_add', undefined],
      ['key_remove', undefined],
    ]);
  });

  it('are not in the browser version', () => {
    expect(browserHost.prompterKey).toBeNull();
  });
});
