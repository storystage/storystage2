import { FileError, UNREAD_ORIGINAL, type PupilFolder } from '@storystage/host';
import { memoryClassFolders, memoryStore } from '@storystage/host/testing';
import {
  exampleProduction,
  openUnreadVersion,
  ProductionSaver,
  type ProductionFiles,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { KeepVersion, type OpenedVersion } from './keepVersion.ts';

// Keeping a version of a damaged film (issue 1496, step 2; spec 05 section 6.2).

const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };
const bytes = (words: string) => new TextEncoder().encode(words);

/** A pupil's film whose record is damaged, and its one version, opened. */
async function damaged(original?: string) {
  const store = memoryStore();
  const classes = memoryClassFolders(undefined, undefined, store);
  const pupil = await classes.addPupil('Sam');
  const folder = await classes.folder(pupil.id);
  const saved = await new ProductionSaver(folder, { key: null }).save(
    exampleProduction(),
    NO_FILES,
    'asked',
  );
  if (!saved.ok) throw new Error(saved.problem.message);
  const home = ['pupils', pupil.id, saved.key];
  await store.write([...home, 'meta.json'], bytes('{'));
  if (original) await store.write([...home, UNREAD_ORIGINAL], bytes(original));
  const film = (await folder.unread())[0]!;
  const opened = await openUnreadVersion(folder, film.key, film.versions[0]!.id);
  if (opened.status !== 'ok') throw new Error(opened.status);
  return { folder, film, version: opened as OpenedVersion, classes };
}

/** The folder, with some of its calls replaced. */
const but = (folder: PupilFolder, changed: Partial<PupilFolder>): PupilFolder => ({
  ...folder,
  ...changed,
});

describe('keeping a version of a damaged film', () => {
  it('saves it as a new film, with the original, and then bins the damaged one', async () => {
    const { folder, film, version, classes } = await damaged('as it was');
    const order: string[] = [];
    const watched = but(folder, {
      write: (...a) => (order.push('write'), folder.write(...a)),
      keepOriginal: (...a) => (order.push('original'), folder.keepOriginal(...a)),
      remove: (key) => (order.push('remove'), folder.remove(key)),
    });
    const keeping = new KeepVersion(watched, film, version);
    expect(await keeping.keep()).toEqual({ kind: 'done' });
    expect(order).toEqual(['write', 'original', 'remove']);
    expect((await folder.list()).map((f) => f.key)).toEqual([keeping.saver.key]);
    expect(keeping.saver.key).not.toBe(film.key);
    expect(await folder.readOriginal(keeping.saver.key!)).toEqual(bytes('as it was'));
    expect(await folder.unread()).toEqual([]);
    expect(await classes.unreadInBin()).toMatchObject([{ key: film.key }]);
  });

  it('keeps the version as it was, when only bringing it up to date gave an original', async () => {
    const { folder, film, version } = await damaged();
    const migrated = { ...version, status: 'migrated' as const, original: bytes('older') };
    const keeping = new KeepVersion(folder, film, migrated);
    expect(await keeping.keep()).toEqual({ kind: 'done' });
    expect(await folder.readOriginal(keeping.saver.key!)).toEqual(bytes('older'));
  });

  it('makes one film from two presses', async () => {
    const { folder, film, version } = await damaged();
    const keeping = new KeepVersion(folder, film, version);
    const both = await Promise.all([keeping.keep(), keeping.keep()]);
    expect(both).toEqual([{ kind: 'done' }, { kind: 'done' }]);
    expect(await folder.list()).toHaveLength(1);
  });

  it('leaves the damaged film where it is when the new one can’t be saved', async () => {
    const { folder, film, version } = await damaged();
    let code: 'full' | 'locked' = 'full';
    let failing = true;
    const removed: string[] = [];
    const keeping = new KeepVersion(
      but(folder, {
        write: (...a) => (failing ? Promise.reject(new FileError(code)) : folder.write(...a)),
        remove: (key) => (removed.push(key), folder.remove(key)),
      }),
      film,
      version,
    );
    expect(await keeping.keep()).toEqual({ kind: 'notSaved', message: null });
    code = 'locked';
    expect(await keeping.keep()).toMatchObject({
      kind: 'notSaved',
      message: expect.stringContaining('Another program'),
    });
    expect(removed).toEqual([]);
    expect(await folder.unread()).toHaveLength(1);
    failing = false;
    expect(await keeping.keep()).toEqual({ kind: 'done' });
  });

  it.each(['readUnread', 'keepOriginal', 'remove'] as const)(
    'goes on from where it stopped when %s fails, with no second film',
    async (call) => {
      const { folder, film, version } = await damaged('as it was');
      let failing = true;
      const fail = () => Promise.reject(new FileError('locked'));
      const keeping = new KeepVersion(
        but(folder, {
          [call]: (...a: unknown[]) =>
            failing ? fail() : (folder[call] as (...a: unknown[]) => unknown)(...a),
        }),
        film,
        version,
      );
      expect(await keeping.keep()).toEqual({ kind: 'notBinned' });
      expect(await folder.unread()).toHaveLength(1);
      const { key } = keeping.saver;
      failing = false;
      expect(await keeping.keep()).toEqual({ kind: 'done' });
      expect((await folder.list()).map((f) => f.key)).toEqual([key]);
      expect(await folder.readOriginal(key!)).toEqual(bytes('as it was'));
      expect(await folder.unread()).toEqual([]);
    },
  );

  it('is done when the damaged film has gone already', async () => {
    const { folder, film, version } = await damaged();
    await folder.remove(film.key);
    expect(await new KeepVersion(folder, film, version).keep()).toEqual({ kind: 'done' });
  });
});
