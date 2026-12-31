import { offTransport } from '@storystage/prompter';
import { describe, expect, it } from 'vitest';
import policy from '../../../apps/desktop/src-tauri/policy/fixtures/policy-in-force.json';
import parts from '../../../apps/desktop/src-tauri/classes/fixtures/parts.json';
import { storedClassFolders } from './class-folders.ts';
import { FileError } from './files.ts';
import { tauriHost, VERSION_COMMAND } from './host.ts';
import { POLICY_COMMAND } from './policy.ts';
import type { Invoke } from './speech.ts';
import { isSafePart, type StorePath } from './store.ts';
import { CLASSES_COMMANDS, PATH_HEADER, tauriStore } from './tauri-store.ts';
import {
  describeClassFoldersContract,
  describeUnreadFilmsContract,
} from './testing/conformance.ts';
import { memoryStore } from './testing/memory-files.ts';

interface Call {
  readonly command: string;
  readonly args: unknown;
  readonly headers?: Record<string, string>;
}

/**
 * The native commands, as the Tauri side answers them, over a memory store: raw bytes for a read,
 * `not_found` for nothing there, and codes as text for every failure.
 */
function nativeCommands(calls: Call[] = []): Invoke {
  const store = memoryStore();
  const answer = async (promise: Promise<unknown>) =>
    promise.catch((error: unknown) => {
      throw error instanceof FileError ? error.code : 'internal';
    });
  return async (command, args, options) => {
    calls.push({ command, args, headers: options?.headers });
    const named = (args ?? {}) as Record<string, StorePath>;
    switch (command) {
      case CLASSES_COMMANDS.read:
        return answer(
          store.read(named.path ?? []).then((bytes) => {
            if (bytes === null) throw new FileError('not_found');
            return bytes.slice().buffer;
          }),
        );
      case CLASSES_COMMANDS.write: {
        const path = (options?.headers?.[PATH_HEADER] ?? '').split('/');
        if (!(args instanceof Uint8Array)) throw 'internal';
        return answer(store.write(path, args));
      }
      case CLASSES_COMMANDS.remove:
        return answer(store.remove(named.path ?? []));
      case CLASSES_COMMANDS.list:
        return answer(store.list(named.path ?? []));
      case CLASSES_COMMANDS.move:
        return answer(store.move(named.from ?? [], named.to ?? []));
      default:
        throw `unknown command ${command}`;
    }
  };
}

describeClassFoldersContract('the native store', () =>
  storedClassFolders(tauriStore(nativeCommands())),
);

describeUnreadFilmsContract('the native store', () => tauriStore(nativeCommands()));

describe('the school’s switch for saved progress, as the app starts (spec 05 section 6.8)', () => {
  const place = { film: '0123456789abcdef0123456789abcdef', scene: 1, values: {}, places: {} };
  const start = (files: Invoke, progress: { save: boolean; clear: boolean }) =>
    tauriHost(async (command, args, options) => {
      if (command === POLICY_COMMAND) return { ...policy, progress };
      if (command === VERSION_COMMAND) return '1.4.2';
      return files(command, args, options);
    }, offTransport);
  const withPlace = async () => {
    const files = nativeCommands();
    const host = await start(files, { save: true, clear: false });
    const ava = await host.classes.addPupil('Ava');
    const folder = await host.classes.open(ava.id);
    const { key } = await folder.write(null, 'Film', new Uint8Array([1]));
    expect(await folder.saveProgress(key, place)).toBe(true);
    /** What's there once the switch is on again. */
    const later = async () => {
      const again = await start(files, { save: true, clear: false });
      return (await again.classes.open(ava.id)).progress(key);
    };
    return { files, ava, key, later };
  };

  it('deletes what’s saved when the school has turned it off', async () => {
    const { files, ava, key, later } = await withPlace();
    const host = await start(files, { save: false, clear: true });
    const folder = await host.classes.open(ava.id);
    expect(await folder.saveProgress(key, place)).toBe(false);
    expect(await later()).toBeNull();
  });

  it('only stops saving when nobody plainly said so', async () => {
    const { files, ava, key, later } = await withPlace();
    const host = await start(files, { save: false, clear: false });
    const folder = await host.classes.open(ava.id);
    expect(await folder.progress(key)).toBeNull();
    expect(await folder.saveProgress(key, { ...place, scene: 2 })).toBe(false);
    expect(await later()).toEqual(place);
  });
});

describe('the native store', () => {
  const bytes = new TextEncoder().encode('a film');

  it('sends a write as a raw body, with its path in a header', async () => {
    const calls: Call[] = [];
    await tauriStore(nativeCommands(calls)).write(['pupils', 'pupil-a', 'v-1.storystage'], bytes);
    expect(calls).toEqual([
      {
        command: 'classes_write',
        args: bytes,
        headers: { [PATH_HEADER]: 'pupils/pupil-a/v-1.storystage' },
      },
    ]);
  });

  it('reads nothing there as null, and a failure as its code', async () => {
    const store = tauriStore(nativeCommands());
    expect(await store.read(['class.json'])).toBeNull();
    const failing: Invoke = () => Promise.reject('full');
    await expect(tauriStore(failing).write(['class.json'], bytes)).rejects.toMatchObject({
      code: 'full',
    });
    const odd: Invoke = () => Promise.reject(new Error('the IPC broke'));
    await expect(tauriStore(odd).read(['class.json'])).rejects.toMatchObject({
      code: 'unreadable',
    });
  });

  it('refuses an unsafe path before calling the native layer', async () => {
    const calls: Call[] = [];
    const store = tauriStore(nativeCommands(calls));
    for (const path of [['..'], ['con'], ['a', 'x.'], []]) {
      await expect(store.write(path, bytes)).rejects.toMatchObject({ code: 'internal' });
      await expect(store.read(path)).rejects.toMatchObject({ code: 'internal' });
    }
    expect(calls).toEqual([]);
  });

  it('refuses a reply that isn’t what the command gives', async () => {
    const wrong: Invoke = async () => 'not bytes';
    await expect(tauriStore(wrong).read(['class.json'])).rejects.toMatchObject({
      code: 'internal',
    });
    await expect(tauriStore(wrong).list(['pupils'])).rejects.toMatchObject({ code: 'internal' });
  });
});

describe('safe parts are the same on both sides (fixtures/parts.json)', () => {
  it.each(parts.safe)('allows %j', (part) => {
    expect(isSafePart(part)).toBe(true);
  });

  it.each(parts.unsafe)('refuses %j', (part) => {
    expect(isSafePart(part)).toBe(false);
  });
});
