/**
 * The class folders contract's test suite (decision 0065, threat model PS1 and PS4). Every
 * implementation runs it: the memory one here, and the Tauri and browser ones in WP24.4.
 */
import { describe, expect, it } from 'vitest';
import { storedClassFolders } from '../class-folders.ts';
import {
  BACKUPS_KEPT,
  BinChangedError,
  DEVICE_PUPIL,
  FileError,
  UNREAD_ORIGINAL,
  type ClassFolders,
  type KeptFile,
  type WriteOptions,
} from '../files.ts';
import type { Progress } from '../progress.ts';
import type { FileStore, StorePath } from '../store.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array) => new TextDecoder().decode(data);

/** A sound to keep, named as spec 03 1.4.1 names it: by its bytes' SHA-256. */
const sound = async (content: string, type = 'mp3'): Promise<KeptFile> => {
  const data = bytes(content);
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data));
  const hex = [...digest.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { name: `sound-${hex}.${type}`, bytes: data };
};

const failsWith = async (code: string, action: () => Promise<unknown>) => {
  await expect(action()).rejects.toBeInstanceOf(FileError);
  await expect(action()).rejects.toMatchObject({ code });
};

export function describeClassFoldersContract(
  name: string,
  make: () => ClassFolders | Promise<ClassFolders>,
) {
  describe(`${name} meets the class folders contract`, () => {
    const withPupil = async (pupilName = 'Ava') => {
      const folders = await make();
      const pupil = await folders.addPupil(pupilName);
      return { folders, pupil, folder: await folders.open(pupil.id) };
    };

    it('keeps the class list, with names trimmed and pictures by name', async () => {
      const folders = await make();
      const ava = await folders.addPupil('  Ava ', 'owl');
      const ben = await folders.addPupil('Ben');
      expect(ava).toMatchObject({ name: 'Ava', picture: 'owl' });
      expect(ben.picture).toBeNull();
      expect(ava.id).not.toBe(ben.id);
      expect((await folders.pupils()).map((pupil) => pupil.name)).toEqual(['Ava', 'Ben']);

      const renamed = await folders.renamePupil(ben.id, 'Benji');
      expect(renamed).toMatchObject({ id: ben.id, name: 'Benji' });
      await folders.removePupil(ava.id);
      expect((await folders.pupils()).map((pupil) => pupil.name)).toEqual(['Benji']);
    });

    it('refuses an empty or very long name', async () => {
      const folders = await make();
      await failsWith('invalid', () => folders.addPupil('   '));
      await failsWith('invalid', () => folders.addPupil('x'.repeat(81)));
    });

    it('says when a pupil or production isn’t there', async () => {
      const { folders, folder } = await withPupil();
      await failsWith('not_found', () => folders.open('nobody'));
      await failsWith('not_found', () => folders.renamePupil('nobody', 'X'));
      await failsWith('not_found', () => folder.read('missing'));
      await failsWith('not_found', () => folder.write('missing', 'Film', bytes('x')));
    });

    it('saves a new production, gives it a key, and reads it back', async () => {
      const { folder } = await withPupil();
      expect(await folder.list()).toEqual([]);
      const { kept, ...saved } = await folder.write(null, 'The Owl', bytes('first'));
      expect(saved).toMatchObject({ name: 'The Owl', bytes: 5, backups: 0, hasOriginal: false });
      expect(kept).toEqual([]);
      expect(typeof saved.key).toBe('string');
      expect(Number.isNaN(Date.parse(saved.savedAt))).toBe(false);
      expect(text(await folder.read(saved.key))).toBe('first');
      expect(await folder.list()).toEqual([saved]);
    });

    it('keeps what was saved, even if the caller changes its bytes afterwards', async () => {
      const { folder } = await withPupil();
      const data = bytes('first');
      const saved = await folder.write(null, 'Film', data);
      data[0] = 0;
      const read = await folder.read(saved.key);
      expect(text(read)).toBe('first');
      read[0] = 0;
      expect(text(await folder.read(saved.key))).toBe('first');
    });

    it('keeps one pupil’s work out of another’s folder (threat PS1)', async () => {
      const folders = await make();
      const ava = await folders.open((await folders.addPupil('Ava')).id);
      const saved = await ava.write(null, 'Ava’s film', bytes('mine'));
      const ben = await folders.open((await folders.addPupil('Ben')).id);
      expect(await ben.list()).toEqual([]);
      await failsWith('not_found', () => ben.read(saved.key));
      await failsWith('not_found', () => ben.remove(saved.key));
    });

    it(`keeps the ${BACKUPS_KEPT} most recent earlier versions, newest first`, async () => {
      const { folder } = await withPupil();
      const { key } = await folder.write(null, 'Film', bytes('v1'));
      for (let version = 2; version <= BACKUPS_KEPT + 3; version += 1) {
        await folder.write(key, 'Film', bytes(`v${version}`));
      }
      const last = BACKUPS_KEPT + 3;
      expect(text(await folder.read(key))).toBe(`v${last}`);
      const backups = await folder.backups(key);
      expect(backups.map((backup) => backup.index)).toEqual([...Array(BACKUPS_KEPT).keys()]);
      expect(text(await folder.readBackup(key, 0))).toBe(`v${last - 1}`);
      expect(text(await folder.readBackup(key, BACKUPS_KEPT - 1))).toBe(`v${last - BACKUPS_KEPT}`);
      await failsWith('not_found', () => folder.readBackup(key, BACKUPS_KEPT));
      expect((await folder.list())[0]?.backups).toBe(BACKUPS_KEPT);
    });

    it('keeps no backup for an autosave, so backups are of sessions (S4, #191)', async () => {
      const { folder } = await withPupil();
      const { key } = await folder.write(null, 'Film', bytes('opened'));
      await folder.write(key, 'Film', bytes('autosave 1'), { backup: false });
      await folder.write(key, 'Film', bytes('autosave 2'), { backup: false });
      expect(await folder.backups(key)).toEqual([]);
      expect(text(await folder.read(key))).toBe('autosave 2');

      await folder.write(key, 'Film', bytes('next session'));
      expect((await folder.backups(key)).length).toBe(1);
      expect(text(await folder.readBackup(key, 0))).toBe('autosave 2');
    });

    it('finishes writes in progress before closing', async () => {
      const { folders, folder, pupil } = await withPupil();
      const pending = folder.write(null, 'Film', bytes('last words'));
      await folders.close();
      const { key } = await pending;
      const reopened = await folders.open(pupil.id);
      expect(text(await reopened.read(key))).toBe('last words');
    });

    it('takes a new name with a new version', async () => {
      const { folder } = await withPupil();
      const { key } = await folder.write(null, 'Draft', bytes('a'));
      await folder.write(key, 'The Owl and the Cat', bytes('b'));
      expect((await folder.list())[0]?.name).toBe('The Owl and the Cat');
    });

    it('keeps the first original beside a migrated production, untouched (spec 03 1.2)', async () => {
      const { folder } = await withPupil();
      const { key } = await folder.write(null, 'Film', bytes('migrated'));
      expect(await folder.readOriginal(key)).toBeNull();
      await folder.keepOriginal(key, bytes('original'));
      await folder.keepOriginal(key, bytes('another'));
      expect(text((await folder.readOriginal(key)) ?? new Uint8Array())).toBe('original');
      expect((await folder.list())[0]?.hasOriginal).toBe(true);
    });

    it('moves a deleted production to the bin with its backups, and can bring it back', async () => {
      const { folders, folder, pupil } = await withPupil();
      const { key } = await folder.write(null, 'Film', bytes('v1'));
      await folder.write(key, 'Film', bytes('v2'));
      await folder.keepOriginal(key, bytes('original'));
      await folder.remove(key);

      expect(await folder.list()).toEqual([]);
      await failsWith('not_found', () => folder.read(key));
      const [binned] = await folders.bin();
      expect(binned).toMatchObject({ key, pupil: pupil.id, backups: 1, hasOriginal: true });

      await folders.restore(pupil.id, key);
      expect(text(await folder.read(key))).toBe('v2');
      expect(text(await folder.readBackup(key, 0))).toBe('v1');
      expect(await folders.bin()).toEqual([]);
    });

    it('empties the bin for good', async () => {
      const { folders, folder, pupil } = await withPupil();
      const { key } = await folder.write(null, 'Film', bytes('x'));
      await folder.remove(key);
      await folders.emptyBin(await folders.unreadInBin());
      expect(await folders.bin()).toEqual([]);
      await failsWith('not_found', () => folders.restore(pupil.id, key));
    });

    it('can undo removing a pupil, from the bin, with the same id', async () => {
      const { folders, folder, pupil } = await withPupil();
      const { key } = await folder.write(null, 'Film', bytes('x'));
      await folders.addPupil('Ben');
      await folders.removePupil(pupil.id);
      await failsWith('not_found', () => folders.restore(pupil.id, key));
      expect((await folders.binnedPupils()).map((entry) => entry.pupil)).toEqual([pupil]);

      expect(await folders.restorePupil(pupil.id)).toEqual(pupil);
      expect((await folders.pupils()).map((each) => each.id)).toContain(pupil.id);
      expect(await folders.binnedPupils()).toEqual([]);
      await folders.restore(pupil.id, key);
      expect(text(await (await folders.open(pupil.id)).read(key))).toBe('x');
      await failsWith('not_found', () => folders.restorePupil(pupil.id));
    });

    it('forgets removed pupils when the bin is emptied', async () => {
      const { folders, pupil } = await withPupil();
      await folders.removePupil(pupil.id);
      await folders.emptyBin(await folders.unreadInBin());
      expect(await folders.binnedPupils()).toEqual([]);
      await failsWith('not_found', () => folders.restorePupil(pupil.id));
    });

    it('sends a removed pupil’s work to the bin, not away', async () => {
      const { folders, folder, pupil } = await withPupil();
      await folder.write(null, 'Film', bytes('x'));
      await folders.removePupil(pupil.id);
      expect(await folders.pupils()).toEqual([]);
      expect((await folders.bin()).map((entry) => entry.pupil)).toEqual([pupil.id]);
    });

    it('knows whose folder is open, for autosave', async () => {
      const folders = await make();
      expect(folders.current()).toBeNull();
      const pupil = await folders.addPupil('Ava');
      const opened = await folders.open(pupil.id);
      expect(folders.current()?.pupil.id).toBe(pupil.id);
      expect(opened.pupil.id).toBe(pupil.id);
      await folders.close();
      expect(folders.current()).toBeNull();
    });

    it('reaches a pupil’s folder without making it current, for Collect and Hand back', async () => {
      const folders = await make();
      const ava = await folders.open((await folders.addPupil('Ava')).id);
      const ben = await folders.addPupil('Ben');
      const reached = await folders.folder(ben.id);
      const { key } = await reached.write(null, 'Handed back', bytes('x'));
      expect(folders.current()?.pupil.id).toBe(ava.pupil.id);
      expect((await (await folders.open(ben.id)).list()).map((info) => info.key)).toEqual([key]);
      expect(await ava.list()).toEqual([]);
      await failsWith('not_found', () => folders.folder('nobody'));
    });

    it('won’t write into the folder of a pupil who has been removed', async () => {
      const { folders, folder, pupil } = await withPupil();
      await folders.removePupil(pupil.id);
      await failsWith('not_found', () => folder.write(null, 'Film', bytes('x')));
      expect(await folders.bin()).toEqual([]);
    });

    it('keeps a folder for a device with no class list, outside the class list', async () => {
      const folders = await make();
      const device = await folders.openDevice();
      expect(device.pupil).toEqual(DEVICE_PUPIL);
      expect(folders.current()?.pupil.id).toBe('device');
      const { key } = await device.write(null, 'At home', bytes('x'));
      expect(await folders.pupils()).toEqual([]);
      await failsWith('not_found', () => folders.folder('device'));
      await failsWith('not_found', () => folders.open('device'));
      await failsWith('not_found', () => folders.removePupil('device'));

      const again = await folders.openDevice();
      expect(text(await again.read(key))).toBe('x');
      await again.remove(key);
      expect((await folders.bin()).map((entry) => entry.pupil)).toEqual(['device']);
      await folders.restore('device', key);
      expect((await again.list()).map((info) => info.key)).toEqual([key]);
    });

    it('keeps the device’s folder apart from every pupil’s', async () => {
      const folders = await make();
      await (await folders.openDevice()).write(null, 'At home', bytes('x'));
      const ava = await folders.addPupil('Ava');
      expect(await (await folders.open(ava.id)).list()).toEqual([]);
    });

    it('moves the device’s films into a pupil’s folder once there’s a class list', async () => {
      const folders = await make();
      const device = await folders.openDevice();
      const { key } = await device.write(null, 'At home', bytes('one'));
      await device.write(key, 'At home', bytes('two'));
      await device.write(null, 'Another', bytes('x'));
      await folders.close();
      const ava = await folders.addPupil('Ava');
      expect((await folders.deviceFilms()).map((info) => info.name).sort()).toEqual([
        'Another',
        'At home',
      ]);
      await failsWith('not_found', () => folders.moveDeviceFilms('nobody'));
      await failsWith('not_found', () => folders.moveDeviceFilms('device'));
      expect(await folders.moveDeviceFilms(ava.id)).toBe(2);
      expect(await folders.deviceFilms()).toEqual([]);
      const moved = await folders.open(ava.id);
      expect(text(await moved.read(key))).toBe('two');
      expect((await moved.backups(key)).length).toBe(1);
      expect(await folders.moveDeviceFilms(ava.id)).toBe(0);
    });

    describe('where somebody had got to in a film (spec 05 section 6.8)', () => {
      const place = (scene: number): Progress => ({
        film: '0123456789abcdef0123456789abcdef',
        scene,
        values: { scorevar: 7, haskeyvar: true },
        places: { doorvar1: 2 },
      });

      it('is saved beside the film, over the last one, and deleted by "Start again"', async () => {
        const { folder } = await withPupil();
        const { key } = await folder.write(null, 'Film', bytes('one'));
        const { key: other } = await folder.write(null, 'Other', bytes('x'));
        expect(await folder.progress(key)).toBeNull();
        await folder.clearProgress(key); // Nothing to delete is fine.

        expect(await folder.saveProgress(key, place(1))).toBe(true);
        expect(await folder.saveProgress(key, place(4))).toBe(true);
        expect(await folder.progress(key)).toEqual(place(4));
        expect(await folder.progress(other)).toBeNull();
        // It isn't a version of the film, or anything the film's list shows.
        expect(text(await folder.read(key))).toBe('one');
        expect(await folder.backups(key)).toEqual([]);

        await folder.clearProgress(key);
        expect(await folder.progress(key)).toBeNull();
      });

      it('outlasts each save of the film, its backups and its time in the bin', async () => {
        const { folders, folder, pupil } = await withPupil();
        const { key } = await folder.write(null, 'Film', bytes('one'));
        await folder.saveProgress(key, place(2));
        for (let i = 0; i < BACKUPS_KEPT + 2; i++) await folder.write(key, 'Film', bytes(`v${i}`));
        expect(await folder.progress(key)).toEqual(place(2));

        await folder.remove(key);
        await failsWith('not_found', () => folder.progress(key));
        await folders.restore(pupil.id, key);
        expect(await folder.progress(key)).toEqual(place(2));
      });

      it('goes when the bin is emptied', async () => {
        const { folders, folder } = await withPupil();
        const { key } = await folder.write(null, 'Film', bytes('one'));
        await folder.saveProgress(key, place(2));
        await folder.remove(key);
        await folders.emptyBin([]);
        await failsWith('not_found', () => folder.progress(key));
      });

      it('isn’t saved for a film that isn’t there', async () => {
        const { folders, folder } = await withPupil();
        const { key } = await folder.write(null, 'Film', bytes('one'));
        await failsWith('not_found', () => folder.saveProgress('missing', place(1)));
        await folder.remove(key);
        await failsWith('not_found', () => folder.saveProgress(key, place(1)));
        expect((await folders.bin()).map((film) => film.name)).toEqual(['Film']);
        expect(await folder.list()).toEqual([]);
      });

      it('refuses words, and keeps the last one', async () => {
        const { folder } = await withPupil();
        const { key } = await folder.write(null, 'Film', bytes('one'));
        await folder.saveProgress(key, place(1));
        const words = { ...place(2), values: { namevar1: 'Ava' } } as unknown as Progress;
        await failsWith('invalid', () => folder.saveProgress(key, words));
        expect(await folder.progress(key)).toEqual(place(1));
      });

      it('goes when the device’s films become a pupil’s, as nobody can tell whose it was', async () => {
        const folders = await make();
        const device = await folders.openDevice();
        const { key } = await device.write(null, 'At home', bytes('one'));
        expect(await folders.deviceFilmsHaveProgress()).toBe(false);
        await device.saveProgress(key, place(1));
        await folders.close();
        const ava = await folders.addPupil('Ava');
        // Asked before the move, when the device's folder can't be opened any more.
        expect(await folders.deviceFilmsHaveProgress()).toBe(true);
        await folders.moveDeviceFilms(ava.id);
        expect(await folders.deviceFilmsHaveProgress()).toBe(false);
        const folder = await folders.open(ava.id);
        expect(text(await folder.read(key))).toBe('one');
        expect(await folder.progress(key)).toBeNull();
      });

      it('is deleted from every pupil’s films and the bin’s, and the films stay', async () => {
        const { folders, folder, pupil } = await withPupil();
        const { key } = await folder.write(null, 'Film', bytes('one'));
        const { key: binned } = await folder.write(null, 'Binned', bytes('two'));
        await folder.saveProgress(key, place(1));
        await folder.saveProgress(binned, place(1));
        await folder.remove(binned);
        const ben = await folders.addPupil('Ben');
        const bens = await folders.open(ben.id);
        const { key: his } = await bens.write(null, 'Ben’s', bytes('three'));
        await bens.saveProgress(his, place(1));

        await folders.clearAllProgress();
        await folders.restore(pupil.id, binned);
        expect(await bens.progress(his)).toBeNull();
        const again = await folders.open(pupil.id);
        expect(await again.progress(key)).toBeNull();
        expect(await again.progress(binned)).toBeNull();
        expect(text(await again.read(key))).toBe('one');
        expect(text(await again.read(binned))).toBe('two');
        await folders.clearAllProgress(); // Nothing left is fine.
      });
    });

    it('won’t open the device’s folder once there’s a class list', async () => {
      const folders = await make();
      await folders.addPupil('Ava');
      await failsWith('invalid', () => folders.openDevice());
      expect(folders.current()).toBeNull();
    });

    it('closes a pupil’s folder when the pupil is removed', async () => {
      const { folders, pupil } = await withPupil();
      await folders.removePupil(pupil.id);
      expect(folders.current()).toBeNull();
    });
  });

  describe(`${name} keeps each sound once (spec 03 1.4.1)`, () => {
    const withFolder = async () => {
      const folders = await make();
      const pupil = await folders.addPupil('Ava');
      return { folders, pupil, folder: await folders.open(pupil.id) };
    };

    it('keeps a sound once, with every version pointing at it', async () => {
      const { folder } = await withFolder();
      const owl = await sound('hoot');
      const saved = await folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      expect(saved.kept).toEqual([owl.name]);
      // The whole film: the version and its sound.
      expect(saved.bytes).toBe(2 + 4);
      expect(text(await folder.readKept(saved.key, owl.name))).toBe('hoot');

      // A later save only names it.
      const next = await folder.write(saved.key, 'Film', bytes('v22'), {
        kept: { uses: [owl.name] },
      });
      expect(next.kept).toEqual([owl.name]);
      expect(await folder.kept(saved.key)).toEqual([owl.name]);
      expect((await folder.list())[0]?.bytes).toBe(3 + 4);
      expect((await folder.backups(saved.key))[0]?.bytes).toBe(2 + 4);
      expect(text(await folder.read(saved.key))).toBe('v22');
    });

    it('skips an add it already keeps, and keeps what was added, whatever the caller does', async () => {
      const { folder } = await withFolder();
      const owl = await sound('hoot');
      const { key } = await folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      owl.bytes[0] = 0;
      // Its bytes no longer match its name, but the folder has it already, so it isn't read.
      await folder.write(key, 'Film', bytes('v2'), { kept: { uses: [owl.name], add: [owl] } });
      const read = await folder.readKept(key, owl.name);
      expect(text(read)).toBe('hoot');
      read[0] = 0;
      expect(text(await folder.readKept(key, owl.name))).toBe('hoot');
    });

    it('refuses kept files that aren’t right, and writes nothing', async () => {
      const { folder } = await withFolder();
      const owl = await sound('hoot');
      const cat = await sound('miaow', 'wav');
      const { key } = await folder.write(null, 'Film', bytes('whole'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      const tries: [string, WriteOptions['kept']][] = [
        ['invalid', { uses: ['sound-1234.mp3'] }],
        ['invalid', { uses: [owl.name.toUpperCase()] }],
        ['invalid', { uses: [owl.name.replace('.mp3', '.ogg')] }],
        ['invalid', { uses: [owl.name], add: [cat] }],
        ['invalid', { uses: [cat.name], add: [{ name: cat.name, bytes: bytes('purr') }] }],
        ['not_found', { uses: [owl.name, cat.name] }],
      ];
      for (const [code, kept] of tries) {
        await failsWith(code, () => folder.write(key, 'Film', bytes('half'), { kept }));
      }
      expect(text(await folder.read(key))).toBe('whole');
      expect(await folder.backups(key)).toEqual([]);
      expect(await folder.kept(key)).toEqual([owl.name]);
    });

    it('deletes a sound once no version uses it, so the next save must add it again', async () => {
      const { folder } = await withFolder();
      const owl = await sound('hoot');
      const { key } = await folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      // An autosave drops the version it replaces, so nothing uses the sound now.
      const saved = await folder.write(key, 'Film', bytes('v2'), { backup: false });
      expect(saved.kept).toEqual([]);
      expect(await folder.kept(key)).toEqual([]);
      await failsWith('not_found', () => folder.readKept(key, owl.name));
      // An Undo brings the sound back: the saver's list says it's gone, so it adds it.
      await failsWith('not_found', () =>
        folder.write(key, 'Film', bytes('v3'), { kept: { uses: [owl.name] } }),
      );
      await folder.write(key, 'Film', bytes('v3'), { kept: { uses: [owl.name], add: [owl] } });
      expect(text(await folder.readKept(key, owl.name))).toBe('hoot');
    });

    it('keeps a sound while a backup still uses it', async () => {
      const { folder } = await withFolder();
      const owl = await sound('hoot');
      const { key } = await folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      const saved = await folder.write(key, 'Film', bytes('v2'));
      expect(saved.kept).toEqual([owl.name]);
      expect(saved.bytes).toBe(2);
      expect((await folder.backups(key))[0]?.bytes).toBe(2 + 4);
      expect(text(await folder.readKept(key, owl.name))).toBe('hoot');
    });

    it('reads only a kept file a version uses, and only from its own production', async () => {
      const { folders, folder } = await withFolder();
      const owl = await sound('hoot');
      const { key } = await folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      const other = await folder.write(null, 'Other', bytes('x'));
      await failsWith('invalid', () => folder.readKept(key, '../meta.json'));
      await failsWith('invalid', () => folder.readKept(key, 'meta.json'));
      await failsWith('not_found', () => folder.readKept(other.key, owl.name));
      await failsWith('not_found', () => folder.kept('missing'));
      const ben = await folders.open((await folders.addPupil('Ben')).id);
      await failsWith('not_found', () => ben.readKept(key, owl.name));
    });

    it('takes a production’s sounds with it to the bin, back, and to a pupil’s folder', async () => {
      const folders = await make();
      const device = await folders.openDevice();
      const owl = await sound('hoot');
      const { key } = await device.write(null, 'At home', bytes('v1'), {
        kept: { uses: [owl.name], add: [owl] },
      });
      await device.remove(key);
      expect((await folders.bin())[0]?.bytes).toBe(2 + 4);
      await folders.restore('device', key);
      expect(text(await device.readKept(key, owl.name))).toBe('hoot');

      await folders.close();
      const ava = await folders.addPupil('Ava');
      await folders.moveDeviceFilms(ava.id);
      const moved = await folders.open(ava.id);
      expect(await moved.kept(key)).toEqual([owl.name]);
      expect(text(await moved.readKept(key, owl.name))).toBe('hoot');
    });
  });

  describe(`${name} meets the study store contract (spec 14 section 6.7)`, () => {
    it('keeps the study’s files, and lists, moves and removes them', async () => {
      const study = (await make()).study();
      expect(await study.list([])).toEqual([]);
      await study.write(['sessions', 'abcd2345.json'], bytes('{"events":[]}'));
      await study.write(['taking-part.json'], bytes('[]'));
      expect(text((await study.read(['sessions', 'abcd2345.json']))!)).toBe('{"events":[]}');
      expect([...(await study.list([]))].sort()).toEqual(['sessions', 'taking-part.json']);
      await study.move(['sessions', 'abcd2345.json'], ['sessions', 'efgh6789.json']);
      expect(await study.list(['sessions'])).toEqual(['efgh6789.json']);
      await study.remove(['sessions', 'efgh6789.json']);
      expect(await study.read(['sessions', 'efgh6789.json'])).toBeNull();
    });

    it('is apart from every pupil’s folder: removing pupils and emptying the bin leave it', async () => {
      const folders = await make();
      const pupil = await folders.addPupil('Ava');
      const folder = await folders.open(pupil.id);
      const study = folders.study();
      await study.write(['taking-part.json'], bytes(JSON.stringify([pupil.id])));
      await folder.write(null, 'The Owl', bytes('film'));
      expect((await folder.list()).map((production) => production.name)).toEqual(['The Owl']);
      await folders.removePupil(pupil.id);
      await folders.emptyBin(await folders.unreadInBin());
      expect(text((await study.read(['taking-part.json']))!)).toBe(JSON.stringify([pupil.id]));
    });

    it('refuses an unsafe path, and can’t remove or move the study folder itself', async () => {
      const study = (await make()).study();
      for (const path of [[], ['..'], ['Sessions'], ['a/b'], ['con'], ['sessions', '']]) {
        await failsWith('internal', () => study.write(path, bytes('x')));
      }
      await failsWith('internal', () => study.remove([]));
      await failsWith('internal', () => study.move([], ['elsewhere']));
      await failsWith('internal', () => study.list(['..']));
    });
  });

  describe(`${name} meets the class Backstage contract (decision 0066)`, () => {
    const model = (path = 'models/robot/model.glb', data = 'glb') => ({ path, bytes: bytes(data) });
    const robot = [model(), model('thumbnail.webp', 'webp'), model('sketches/front.svg', '<svg/>')];
    const record = { id: 'class/Cast/robot', name: 'Robot', origin: 'imported' };

    it('keeps an item’s record exactly, and each of its files', async () => {
      const backstage = (await make()).backstage();
      const added = await backstage.add('class', 'class/Cast/robot', record, robot);
      expect(added).toMatchObject({ id: 'class/Cast/robot', owner: 'class', record });
      expect(added.files).toEqual([
        { path: 'models/robot/model.glb', bytes: 3 },
        { path: 'thumbnail.webp', bytes: 4 },
        { path: 'sketches/front.svg', bytes: 6 },
      ]);
      expect(await backstage.list()).toEqual([added]);
      expect(text(await backstage.read('class/Cast/robot', 'sketches/front.svg'))).toBe('<svg/>');
      await failsWith('not_found', () => backstage.read('class/Cast/robot', 'other.glb'));
      await failsWith('not_found', () => backstage.read('class/Cast/nobody', 'thumbnail.webp'));
    });

    it('belongs to the class or one pupil, and the teacher can promote it', async () => {
      const folders = await make();
      const ava = await folders.addPupil('Ava');
      const backstage = folders.backstage();
      await backstage.add(ava.id, 'class/Cast/ava-robot', record, robot);
      expect((await backstage.list())[0]?.owner).toBe(ava.id);
      await backstage.promote('class/Cast/ava-robot');
      expect((await backstage.list())[0]?.owner).toBe('class');
      await failsWith('not_found', () =>
        backstage.add('pupil-nobody', 'class/Cast/x', record, robot),
      );
    });

    it('never uses an id twice, even after the bin is emptied', async () => {
      const backstage = (await make()).backstage();
      await backstage.add('class', 'class/Cast/robot', record, robot);
      await failsWith('invalid', () => backstage.add('class', 'class/Cast/robot', record, robot));
      await backstage.remove('class/Cast/robot');
      await failsWith('invalid', () => backstage.add('class', 'class/Cast/robot', record, robot));
      await backstage.emptyBin();
      await failsWith('invalid', () => backstage.add('class', 'class/Cast/robot', record, robot));
    });

    it('refuses paths that aren’t plain and relative, and a path twice, adding nothing', async () => {
      const backstage = (await make()).backstage();
      for (const path of [
        '../model.glb',
        '/model.glb',
        'models//model.glb',
        'a\\b.glb',
        '',
        './x',
      ]) {
        await failsWith('invalid', () =>
          backstage.add('class', 'class/Cast/x', record, [model(path)]),
        );
      }
      await failsWith('invalid', () =>
        backstage.add('class', 'class/Cast/x', record, [model('a.glb'), model('a.glb')]),
      );
      await failsWith('invalid', () => backstage.add('class', '', record, robot));
      expect(await backstage.list()).toEqual([]);
    });

    it('sends an item to the bin, and back, as a production goes', async () => {
      const backstage = (await make()).backstage();
      await backstage.add('class', 'class/Cast/robot', record, robot);
      await backstage.remove('class/Cast/robot');
      expect(await backstage.list()).toEqual([]);
      expect((await backstage.bin()).map((item) => item.id)).toEqual(['class/Cast/robot']);
      await backstage.restore('class/Cast/robot');
      expect(text(await backstage.read('class/Cast/robot', 'models/robot/model.glb'))).toBe('glb');
      expect(await backstage.bin()).toEqual([]);
    });

    it('sends a removed pupil’s own items to the bin, and brings them back as the class’s', async () => {
      const folders = await make();
      const ava = await folders.addPupil('Ava');
      const backstage = folders.backstage();
      await backstage.add(ava.id, 'class/Cast/ava-robot', record, robot);
      await backstage.add('class', 'class/Cast/robot', record, robot);
      await folders.removePupil(ava.id);
      expect((await backstage.list()).map((item) => item.id)).toEqual(['class/Cast/robot']);
      await backstage.restore('class/Cast/ava-robot');
      expect(
        (await backstage.list()).find((item) => item.id === 'class/Cast/ava-robot')?.owner,
      ).toBe('class');
    });

    it('refuses a record it can’t keep as JSON', async () => {
      const backstage = (await make()).backstage();
      const looped: Record<string, unknown> = {};
      looped.self = looped;
      await failsWith('invalid', () => backstage.add('class', 'class/Cast/x', looped, robot));
      await failsWith('invalid', () => backstage.add('class', 'class/Cast/y', undefined, robot));
    });
  });
}

/**
 * Films that are there but can't be read (issue 1496, spec 05 section 6.2), over a host's own
 * store: this damages files behind the folders' back, so it needs the store itself. `wrap` is for
 * folders a host puts something round, as the Tauri apps do to count the Prompter's use.
 */
export function describeUnreadFilmsContract(
  name: string,
  makeStore: () => FileStore,
  wrap: (folders: ClassFolders) => ClassFolders = (folders) => folders,
) {
  describe(`${name} says which films can’t be read (spec 05 section 6.2)`, () => {
    const setUp = async () => {
      const inner = makeStore();
      /** Reading or listing a path here fails, as when another program holds it. */
      const held = new Set<string>();
      const check = (path: StorePath) => {
        if (held.has(path.join('/'))) throw new FileError('locked');
      };
      const store: FileStore = {
        read: async (path) => (check(path), inner.read(path)),
        write: (path, data) => inner.write(path, data),
        remove: (path) => inner.remove(path),
        list: async (path) => (check(path), inner.list(path)),
        move: (from, to) => inner.move(from, to),
      };
      let time = Date.parse('2026-12-27T10:00:00Z');
      const folders = wrap(storedClassFolders(store, { clock: () => new Date(time) }));
      const pupil = await folders.addPupil('Ava');
      const folder = await folders.open(pupil.id);
      /** A film with two versions, saved at the times given back, newest first. */
      const film = async (title: string) => {
        const first = await folder.write(null, title, bytes('one'));
        time += 60_000;
        const { key, savedAt } = await folder.write(first.key, title, bytes('two'));
        const meta = ['pupils', pupil.id, key, 'meta.json'];
        return { key, meta, saved: [savedAt, first.savedAt] };
      };
      return { inner, held, folders, folder, pupil, film };
    };
    type Made = Awaited<ReturnType<typeof setUp>>;
    const states = async ({ folder }: Made) =>
      Object.fromEntries((await folder.unread()).map((each) => [each.key, each.state]));

    it('none, when every film can be read, or there are no films', async () => {
      const { folders, folder, film } = await setUp();
      expect(await folder.unread()).toEqual([]);
      expect(await folders.unreadInBin()).toEqual([]);
      const { key } = await film('Fine');
      expect(await folder.unread()).toEqual([]);
      await folder.remove(key);
      expect(await folders.unreadInBin()).toEqual([]);
    });

    it('a damaged one, with its versions newest first, beside those it can read', async () => {
      const { inner, folder, pupil, film } = await setUp();
      await film('Fine');
      const { key, meta, saved } = await film('Damaged');
      for (const data of ['{"layout":2,"na', '{}', 'null', '']) {
        await inner.write(meta, bytes(data));
        const [one, ...rest] = await folder.unread();
        expect(rest).toEqual([]);
        expect(one).toMatchObject({ pupil: pupil.id, key, state: 'damaged' });
        expect(one?.versions.map((version) => version.savedAt)).toEqual(saved);
        for (const { id } of one?.versions ?? []) {
          expect(await inner.read(['pupils', pupil.id, key, id])).not.toBeNull();
        }
        expect((await folder.list()).map((each) => each.name)).toEqual(['Fine']);
      }
      await inner.remove(meta);
      expect((await folder.unread()).map((each) => each.state)).toEqual(['damaged']);
    });

    it('not a first save that never finished', async () => {
      const { inner, folder, pupil } = await setUp();
      const at = (key: string, file: string) => ['pupils', pupil.id, key, file];
      await inner.write(at('production-a', 'v-mabc-x.storystage'), bytes('half'));
      // In the browser, a file is made empty, then filled as it's closed.
      await inner.write(at('production-b', 'v-mabc-x.storystage'), bytes('whole'));
      await inner.write(at('production-b', 'meta.json'), bytes(''));
      await inner.write(at('production-c', 'v-mabc-x.storystage'), bytes(''));
      await inner.write(at('production-d', 'meta.json'), bytes(''));
      expect(await folder.unread()).toEqual([]);
    });

    it('one with an original, which proves it was a film (S4’s review)', async () => {
      const { inner, folders, folder, pupil } = await setUp();
      const { key } = await folder.write(null, 'Old', bytes('one'));
      await folder.keepOriginal(key, bytes('as it was'));
      for (const empty of [true, false]) {
        const meta = ['pupils', pupil.id, key, 'meta.json'];
        await (empty ? inner.write(meta, bytes('')) : inner.remove(meta));
        expect(await folder.unread()).toMatchObject([{ key, state: 'damaged' }]);
      }
      await folders.removePupil(pupil.id);
      expect(await folders.unreadInBin()).toMatchObject([{ key }]);
      expect(await inner.read(['bin', pupil.id, key, 'original.storystage'])).not.toBeNull();
    });

    it('one from a newer StoryStage, which isn’t damaged', async () => {
      const made = await setUp();
      const { key, meta } = await made.film('Newer');
      await made.inner.write(meta, bytes('{"layout":3,"title":"Newer","versions":[]}'));
      expect(await states(made)).toEqual({ [key]: 'newer' });
      // One it can still list is in the list, as it always has been.
      const current = { file: 'v-mabc-x.storystage', savedAt: '2026-12-27', bytes: 1 };
      const listed = { layout: 3, name: 'Newer', current, backups: [], original: null };
      await made.inner.write(meta, bytes(JSON.stringify(listed)));
      expect(await states(made)).toEqual({});
      expect((await made.folder.list()).map((each) => each.name)).toEqual(['Newer']);
    });

    it('one that’s only held just now, until it’s let go', async () => {
      const made = await setUp();
      const { key, meta } = await made.film('Held');
      for (const path of [meta, meta.slice(0, -1)]) {
        if (path !== meta) await made.inner.remove(meta);
        made.held.add(path.join('/'));
        expect(await states(made)).toEqual({ [key]: 'held' });
        made.held.clear();
        expect(await states(made)).toEqual(path === meta ? {} : { [key]: 'damaged' });
      }
    });

    it('fails, never “none”, if the folder or the bin can’t be looked in', async () => {
      const { held, folders, folder, pupil, film } = await setUp();
      await film('Fine');
      held.add(`pupils/${pupil.id}`);
      await failsWith('locked', () => folder.unread());
      held.add('bin');
      await failsWith('locked', () => folders.unreadInBin());
    });

    it('in the bin with a removed pupil, back with them, and gone once it’s emptied', async () => {
      const { inner, folders, pupil, film } = await setUp();
      await film('Fine');
      const { key, meta, saved } = await film('Damaged');
      await inner.write(meta, bytes('{'));
      await folders.removePupil(pupil.id);
      const binned = await folders.unreadInBin();
      expect(binned).toMatchObject([{ pupil: pupil.id, key, state: 'damaged' }]);
      expect(binned[0]?.versions.map((version) => version.savedAt)).toEqual(saved);
      expect((await folders.bin()).map((each) => each.name)).toEqual(['Fine']);

      await folders.restorePupil(pupil.id);
      expect(await folders.unreadInBin()).toEqual([]);
      expect(await (await folders.folder(pupil.id)).unread()).toMatchObject([{ key }]);

      await folders.removePupil(pupil.id);
      await folders.emptyBin(await folders.unreadInBin());
      expect(await folders.unreadInBin()).toEqual([]);
    });

    it('and the bin isn’t emptied of one the teacher wasn’t shown', async () => {
      const { inner, held, folders, folder, pupil, film } = await setUp();
      const { key: shownKey, meta: shownMeta } = await film('Shown');
      const { key, meta } = await film('Not shown');
      const fine = await folder.write(null, 'Fine', bytes('fine'));
      await folder.remove(fine.key);
      for (const path of [shownMeta, meta]) await inner.write(path, bytes('{'));
      await folders.removePupil(pupil.id);
      const shown = [{ pupil: pupil.id, key: shownKey }];
      const all = async () => [await folders.bin(), await folders.unreadInBin()].flat().length;

      await expect(folders.emptyBin(shown)).rejects.toBeInstanceOf(BinChangedError);
      await expect(folders.emptyBin([])).rejects.toBeInstanceOf(BinChangedError);
      held.add('bin');
      await failsWith('locked', () => folders.emptyBin([...shown, { pupil: pupil.id, key }]));
      held.clear();
      expect(await all()).toBe(3);
      expect((await folders.binnedPupils()).length).toBe(1);

      await folders.emptyBin(await folders.unreadInBin());
      expect(await all()).toBe(0);
    });

    it('for the device’s own folder too, and moves them with its other films', async () => {
      const store = makeStore();
      const folders = wrap(storedClassFolders(store));
      const device = await folders.openDevice();
      const { key } = await device.write(null, 'Film', bytes('x'));
      await device.write(null, 'Fine', bytes('x'));
      expect(await folders.unreadDeviceFilms()).toEqual([]);
      await store.write(['pupils', DEVICE_PUPIL.id, key, 'meta.json'], bytes('{'));
      expect(await device.unread()).toMatchObject([{ pupil: DEVICE_PUPIL.id, key }]);
      expect(await folders.unreadDeviceFilms()).toEqual(await device.unread());
      const pupil = await folders.addPupil('Ava');
      expect(await folders.moveDeviceFilms(pupil.id)).toBe(2);
      expect(await folders.unreadDeviceFilms()).toEqual([]);
      expect(await (await folders.folder(pupil.id)).unread()).toMatchObject([{ key }]);
    });

    it('gives a damaged one’s versions, sounds and original, and changes nothing', async () => {
      const { inner, folder, pupil } = await setUp();
      const ring = await sound('ring');
      const kept = { uses: [ring.name], add: [ring] };
      const { key } = await folder.write(null, 'Bell', bytes('one'), { kept });
      await folder.write(key, 'Bell', bytes('two'), { kept });
      expect(await folder.unread()).toEqual([]);
      const meta = ['pupils', pupil.id, key, 'meta.json'];
      await inner.write(meta, bytes('{'));
      expect(await folder.unread()).toMatchObject([{ original: false }]);
      await failsWith('not_found', () => folder.readUnread(key, UNREAD_ORIGINAL));

      await inner.write(['pupils', pupil.id, key, UNREAD_ORIGINAL], bytes('as it was'));
      const before = await inner.list(meta.slice(0, -1));
      const [film] = await folder.unread();
      expect(film?.original).toBe(true);
      const read = (film?.versions ?? []).map(({ id }) => folder.readUnread(key, id));
      expect((await Promise.all(read)).map(text).sort()).toEqual(['one', 'two']);
      expect(text(await folder.readUnread(key, UNREAD_ORIGINAL))).toBe('as it was');
      expect(text(await folder.readUnreadKept(key, ring.name))).toBe('ring');
      expect([...(await inner.list(meta.slice(0, -1)))].sort()).toEqual([...before].sort());
      expect(text((await inner.read(meta))!)).toBe('{');
    });

    it('gives nothing by a name that isn’t a version’s or a kept file’s, or that’s gone', async () => {
      const { inner, folder, film } = await setUp();
      const { key, meta } = await film('Damaged');
      await inner.write(meta, bytes('{'));
      for (const name of ['meta.json', '../x', '', 'v-1-a.storystage/..', (await sound('x')).name])
        await failsWith('invalid', () => folder.readUnread(key, name));
      await failsWith('invalid', () => folder.readUnreadKept(key, 'meta.json'));
      await failsWith('not_found', () => folder.readUnread(key, 'v-mabc-x.storystage'));
      await failsWith('not_found', () => folder.readUnread('../class', 'v-mabc-x.storystage'));
      await failsWith('not_found', async () => folder.readUnreadKept(key, (await sound('x')).name));
    });

    it('gives no version of a film that’s held, newer or fine, so no older one is offered', async () => {
      const { inner, held, folder, film } = await setUp();
      const { key, meta } = await film('Film');
      const version = (await inner.list(meta.slice(0, -1))).find((name) => name.startsWith('v-'))!;
      await failsWith('invalid', () => folder.readUnread(key, version));
      await inner.write(meta, bytes('{"layout":3,"versions":[]}'));
      await failsWith('invalid', () => folder.readUnread(key, version));
      await failsWith('unreadable', () => folder.remove(key));
      await inner.write(meta, bytes('{'));
      held.add(meta.join('/'));
      await failsWith('locked', () => folder.readUnread(key, version));
      await failsWith('locked', () => folder.remove(key));
      held.clear();
      // The film's record can be read, and this one version can't.
      held.add([...meta.slice(0, -1), version].join('/'));
      await failsWith('locked', () => folder.readUnread(key, version));
      expect(await folder.unread()).toHaveLength(1);
    });

    it('goes to the bin and comes back as it is', async () => {
      const { inner, folders, folder, pupil, film } = await setUp();
      const { key, meta } = await film('Damaged');
      await inner.write(meta, bytes('{'));
      const names = [...(await inner.list(meta.slice(0, -1)))].sort();
      await folder.remove(key);
      expect(await folder.unread()).toEqual([]);
      expect(await folders.unreadInBin()).toMatchObject([{ pupil: pupil.id, key }]);
      expect([...(await inner.list(['bin', pupil.id, key]))].sort()).toEqual(names);
      expect(text((await inner.read(['bin', pupil.id, key, 'meta.json']))!)).toBe('{');
      await folders.restore(pupil.id, key);
      expect(await folders.unreadInBin()).toEqual([]);
      expect(await folder.unread()).toMatchObject([{ key, state: 'damaged' }]);
      await failsWith('not_found', () => folder.remove('production-none'));
    });
  });
}
