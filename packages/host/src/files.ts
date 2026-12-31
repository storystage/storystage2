/**
 * Contract: where productions are kept (decision 0065, WP24.4; save and open in WP8.4). Each
 * pupil has a folder in the app, inside the device user's own data. Work moves between devices
 * through files, with Collect and Hand back. Everything here is bytes in and bytes out:
 * `packages/production` reads and writes the `.storystage` file, so nothing here parses one.
 *
 * Owners: S8 (the Tauri and browser implementations) and S4 (`packages/production`, which saves
 * and opens through it). A change here is a `contract` pull request reviewed by both. Every
 * implementation passes `describeClassFoldersContract` (`@storystage/host/testing`).
 */

import type { Progress } from './progress.ts';
import type { FileStore } from './store.ts';

export type PupilId = string;
export type ProductionKey = string;

/** A pupil in the class list (screen 11). Kept on the device, never in a file (threat PS3). */
export interface Pupil {
  readonly id: PupilId;
  /** A first name, or a word the teacher chose. */
  readonly name: string;
  /** One of the studio's built-in pictures, by name: never a photo. */
  readonly picture: string | null;
}

export interface ProductionInfo {
  readonly key: ProductionKey;
  /** The production's title, for the list. */
  readonly name: string;
  /** When it was last written, as an ISO date and time. */
  readonly savedAt: string;
  /** The whole film's size: the version and the kept files it uses (spec 03 1.4.1). */
  readonly bytes: number;
  /** How many earlier versions are kept (at most `BACKUPS_KEPT`). */
  readonly backups: number;
  /** Whether the untouched original of a migrated production is kept beside it (spec 03 1.2). */
  readonly hasOriginal: boolean;
}

export interface BackupInfo {
  /** 0 is the most recent earlier version. */
  readonly index: number;
  readonly savedAt: string;
  /** The whole film's size, as `ProductionInfo.bytes`. */
  readonly bytes: number;
}

/** What a save gives back: the production, and its kept files left after the save tidied. */
export interface SavedProduction extends ProductionInfo {
  /** Every kept file a listed version uses (spec 03 1.4.1): the saver's list from now on. */
  readonly kept: readonly string[];
}

/**
 * A kept sound's name (spec 03 1.4.1): `sound-`, the first 32 hex digits of its bytes' SHA-256 in
 * lower case, then one of the types decision 0076 imports. `SOUND_TYPES` in
 * `@storystage/production` lists the same types, and a test there is to keep them equal.
 */
export const KEPT_FILE = /^sound-[0-9a-f]{32}\.(mp3|wav|m4a)$/;

/**
 * A kept picture's name (spec 03 1.9), made as a sound's is. `PICTURE_TYPES` in
 * `@storystage/production` lists the same types, and a test there is to keep them equal.
 */
export const KEPT_PICTURE = /^picture-[0-9a-f]{32}\.(png|jpg)$/;

/** Whether a name is a kept sound's or a kept picture's. */
export const isKeptName = (name: string): boolean =>
  KEPT_FILE.test(name) || KEPT_PICTURE.test(name);

/** One kept file a save adds: bytes the folder doesn't have yet, under the name of their hash. */
export interface KeptFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface BinnedProduction extends ProductionInfo {
  readonly pupil: PupilId;
  readonly binnedAt: string;
}

/**
 * Why a film is there but not in the list (spec 05 section 6.2): `damaged`, its record can't be
 * read; `held`, it can't be read just now, as when another program holds it, so it's probably
 * fine; `newer`, a newer StoryStage saved it in a way this one can't read, so it isn't damaged.
 */
export type UnreadState = 'damaged' | 'held' | 'newer';

/** One version of a film whose record can't be read, known only by its file's name. */
export interface UnreadVersion {
  readonly id: string;
  /** When it was saved, as an ISO date and time. */
  readonly savedAt: string;
}

/** A film that's there, but that `list()` or `bin()` leaves out because it can't be read. */
export interface UnreadProduction {
  readonly pupil: PupilId;
  readonly key: ProductionKey;
  readonly state: UnreadState;
  /** Newest first. Empty if its folder can't be looked in just now. */
  readonly versions: readonly UnreadVersion[];
  /**
   * It has the untouched original of a migrated production: `readUnread` gives it by
   * `UNREAD_ORIGINAL`. Nothing says when it was saved, so offer it last, with no date.
   */
  readonly original: boolean;
}

/** What `PupilFolder.readUnread` calls a film's original. */
export const UNREAD_ORIGINAL = 'original.storystage';

/** A pupil removed from the class, kept until the bin is emptied. */
export interface BinnedPupil {
  readonly pupil: Pupil;
  readonly binnedAt: string;
}

/** How many earlier versions of each production are kept. */
export const BACKUPS_KEPT = 5;

/**
 * The largest file kept or read: spec 15 section 3.1, and `ARCHIVE_LIMITS.fileBytes` in
 * `@storystage/production`, which a test there keeps equal. Anything larger is `too_big`, refused
 * before it is read.
 */
export const FILE_LIMIT = 512 * 1024 * 1024;

/** One code per cause, each with a plain message in the studio's words. */
export const FILE_ERROR_CODES = [
  /** The device or the folder is full. */
  'full',
  /** The file is there but can't be read, or the system can't write it. */
  'unreadable',
  /** Only a newer StoryStage can read or change it: this one is too old, and nothing is damaged. */
  'newer',
  /** Another program has the file open. */
  'locked',
  /** No such pupil, production, or kept file. */
  'not_found',
  /**
   * A name that can't be used: empty, too long, the same as another in a Collect, or a kept file
   * whose name isn't its bytes' hash.
   */
  'invalid',
  /** Larger than `FILE_LIMIT`. Nothing is read or written. */
  'too_big',
  /** The person closed the system's file picker. */
  'cancelled',
  /**
   * The folder can't do what's asked. No browser's own folder gives this: only a stand-in, as an
   * old asset kit has.
   */
  'unsupported',
  'internal',
] as const;
export type FileErrorCode = (typeof FILE_ERROR_CODES)[number];

export class FileError extends Error {
  readonly code: FileErrorCode;

  constructor(code: FileErrorCode) {
    super(`Files: ${code}`);
    this.name = 'FileError';
    this.code = code;
  }
}

/**
 * `emptyBin` deleted nothing: the bin has a film that can't be read which the teacher wasn't
 * shown. Ask `unreadInBin()` again and show them what it gives.
 */
export class BinChangedError extends Error {
  constructor() {
    super('Files: the bin has changed');
    this.name = 'BinChangedError';
  }
}

export interface WriteOptions {
  /**
   * Whether the version being replaced becomes a backup. `true` (the default) for the first save
   * after a production is opened, a save the learner asks for, and Collect. `false` for autosaves
   * within a session, so the backups are of sessions, not of the last few minutes (S4, #191).
   */
  readonly backup?: boolean;
  /**
   * The kept files this version uses (spec 03 1.4.1); none if left out. `uses` names every one,
   * and `add` gives the bytes of those the folder lacks. Nothing is written if:
   * - a name isn't a kept file's (`isKeptName`), an add isn't among `uses`, or an add's SHA-256 doesn't match
   *   its name (`invalid`);
   * - an add is larger than `FILE_LIMIT` (`too_big`);
   * - a use is neither kept already nor added (`not_found`): the saver's list is out of date, so
   *   it asks `kept` again and retries once, with the bytes.
   *
   * An add the folder already keeps is skipped.
   */
  readonly kept?: {
    readonly uses: readonly string[];
    readonly add?: readonly KeptFile[];
  };
}

/**
 * One pupil's productions (threat PS1: a folder shows only its own pupil's work). If two windows
 * write the same production, the last write wins.
 */
export interface PupilFolder {
  readonly pupil: Pupil;
  list(): Promise<readonly ProductionInfo[]>;
  /**
   * The films in this folder that `list()` leaves out because they can't be read (spec 05 section
   * 6.2). A first save that never finished isn't one. A film that can't be looked at counts as
   * `held`; if the folder itself can't be looked in, it rejects, so say it couldn't be checked,
   * never that there are none.
   */
  unread(): Promise<readonly UnreadProduction[]>;
  /**
   * One version of a `damaged` film in `unread()`, by its id there, or its original
   * (`UNREAD_ORIGINAL`): to open it, and save it as a new film. Its bytes go through
   * `openFromFolder`'s checks, as any version's do. `locked` if the film can't be read just now:
   * stop there and say so, as an older version isn't the answer. `invalid` for a film that isn't
   * damaged, or an id that isn't a version's; `not_found` for one that's gone.
   */
  readUnread(key: ProductionKey, version: string): Promise<Uint8Array>;
  /** One kept file of a `damaged` film, failing as `readUnread` and `readKept` do. */
  readUnreadKept(key: ProductionKey, name: string): Promise<Uint8Array>;
  read(key: ProductionKey): Promise<Uint8Array>;
  /**
   * Saves a production. `key` is `null` for a new one, which gets a key. The write is atomic: a
   * crash or power cut leaves the last whole version, never half a file (threat PS4). Unless
   * `backup` is false, the version it replaces becomes the newest backup, and only
   * `BACKUPS_KEPT` are kept. `bytes` is a version: since spec 03 1.4.1, a film without the
   * sounds it keeps once beside it (`options.kept`). Kept files no listed version uses go.
   */
  write(
    key: ProductionKey | null,
    name: string,
    bytes: Uint8Array,
    options?: WriteOptions,
  ): Promise<SavedProduction>;
  /** Newest first. */
  backups(key: ProductionKey): Promise<readonly BackupInfo[]>;
  /**
   * `index` is as of the last `backups()`: a save since then moves every backup along by one.
   * Like `read`, it gives a version, so its bytes go through `openFromFolder`, never straight to
   * `openProduction` (spec 03 1.4.1).
   */
  readBackup(key: ProductionKey, index: number): Promise<Uint8Array>;
  /**
   * The production's kept files: every one a version in `meta.json` uses that the folder has. One
   * deleted outside the save that stopped using it is left out, so the saver adds it again.
   */
  kept(key: ProductionKey): Promise<readonly string[]>;
  /**
   * One kept file's bytes: `invalid` for a name that isn't a kept file's, `not_found` for one no
   * version uses or the folder doesn't have, as `kept` counts them. So a missing sound makes its
   * version damaged, not the folder unreadable.
   */
  readKept(key: ProductionKey, name: string): Promise<Uint8Array>;
  /** Keeps the untouched original of a migrated production (spec 03 1.2). The first one stays. */
  keepOriginal(key: ProductionKey, bytes: Uint8Array): Promise<void>;
  readOriginal(key: ProductionKey): Promise<Uint8Array | null>;
  /**
   * Moves a production, its backups and its original to the class's bin. A `damaged` one goes as it
   * is. One that can't be read just now is `locked`, and one only a newer StoryStage can read is
   * `newer`: both stay.
   */
  remove(key: ProductionKey): Promise<void>;
  /**
   * Where somebody had got to in this film (spec 05 section 6.8), or `null` if nothing usable is
   * saved: none, a damaged one, one of another version, or saving is off. The film may have
   * changed since, so compare its fingerprint before using any of it.
   */
  progress(key: ProductionKey): Promise<Progress | null>;
  /**
   * Saves it over the last one: at a change of scene in a real play, never in Rehearse. `false` if
   * saving is off, with nothing written. `invalid` for anything that isn't a `Progress`. If it
   * fails, the film plays on.
   */
  saveProgress(key: ProductionKey, progress: Progress): Promise<boolean>;
  /** "Start again": deletes it at once. Nothing to delete is fine, and it works when saving is off. */
  clearProgress(key: ProductionKey): Promise<void>;
}

/** The device's own folder's pupil (`ClassFolders.openDevice`). No class pupil has this id. */
export const DEVICE_PUPIL: Pupil = { id: 'device', name: '', picture: null };

/** Who a class Backstage item belongs to: the class, or the one pupil who imported it. */
export type BackstageOwner = 'class' | PupilId;

/** One of an item's files, at a relative path the import chose (`models/<folder>/model.glb`). */
export interface BackstageFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** An item in the class Backstage (decision 0066, spec 17 section 5). */
export interface StoredModel {
  /** The import's id, such as `class/<Class>/<name>`. Never reused in the class. */
  readonly id: string;
  readonly owner: BackstageOwner;
  /** The item's Backstage record, kept exactly as given. The host never reads models. */
  readonly record: unknown;
  readonly addedAt: string;
  readonly files: readonly { readonly path: string; readonly bytes: number }[];
}

export interface BinnedStoredModel extends StoredModel {
  readonly binnedAt: string;
}

/** The most a class Backstage keeps on a device, all its items' files together. */
export const CLASS_BACKSTAGE_LIMIT = 2 * 1024 * 1024 * 1024;

/** The longest record, as JSON. */
export const BACKSTAGE_RECORD_LIMIT = 1024 * 1024;

/**
 * The class Backstage on this device (decision 0066): imported models, beside the pupil folders,
 * as records and bytes. Who may import, promote or restore is the studio's to check (policy
 * `backstage.import`); a pupil sees the class's items and their own.
 */
export interface ClassBackstage {
  list(): Promise<readonly StoredModel[]>;
  /**
   * Adds an item, all its files or none. An id already used in the class (live, in the bin, or
   * emptied from it), a path that isn't plain relative, or a path twice is `invalid`; a file
   * over `FILE_LIMIT` or a record over `BACKSTAGE_RECORD_LIMIT` is `too_big`; going over
   * `CLASS_BACKSTAGE_LIMIT` is `full`. An owner who isn't in the class list is `not_found`.
   */
  add(
    owner: BackstageOwner,
    id: string,
    record: unknown,
    files: readonly BackstageFile[],
  ): Promise<StoredModel>;
  /** One of an item's files. `not_found` for an id or path it doesn't have. */
  read(id: string, path: string): Promise<Uint8Array>;
  /** A pupil's item becomes the class's. For the teacher. */
  promote(id: string): Promise<void>;
  /** To the bin, as a production goes (decision 0065). */
  remove(id: string): Promise<void>;
  /** For the teacher only. */
  bin(): Promise<readonly BinnedStoredModel[]>;
  /** Back from the bin. If its pupil has since left the class, it comes back as the class's. */
  restore(id: string): Promise<void>;
  emptyBin(): Promise<void>;
}

/** The class on this device: its pupils, their folders, the bin and the class Backstage. */
export interface ClassFolders {
  pupils(): Promise<readonly Pupil[]>;
  addPupil(name: string, picture?: string | null): Promise<Pupil>;
  /**
   * Adds several pupils in one save of the class list, in order: all of them, or (if a name is
   * refused or the save fails) none. Import class list uses it, so a reload can't keep half a class.
   */
  addPupils(names: readonly string[]): Promise<readonly Pupil[]>;
  renamePupil(id: PupilId, name: string, picture?: string | null): Promise<Pupil>;
  /** Removes a pupil from the list. Their productions go to the bin, not away. */
  removePupil(id: PupilId): Promise<void>;
  /** Opens a pupil's folder, and makes it the current one, where autosave writes. */
  open(id: PupilId): Promise<PupilFolder>;
  /**
   * A pupil's folder, leaving `current()` as it is: for the teacher's Collect and Hand back,
   * which reach every pupil's folder in turn. `not_found` for a pupil who isn't in the class.
   */
  folder(id: PupilId): Promise<PupilFolder>;
  /**
   * The device's own folder, for a device with no class list, at home or in a club (07-ux
   * section 9.1). It's outside the class list: `pupils()` never lists it, `folder(id)` can't
   * reach it, so Collect leaves it out, and the Prompter counts against the device. It becomes
   * the current folder, as `open` does. Its pupil is `DEVICE_PUPIL`. A film removed there goes to
   * the bin as `pupil: 'device'`, so it can be restored. While the class list has pupils it's
   * `invalid`: a pupil on a class device can't step outside Collect or their own Prompter count.
   */
  openDevice(): Promise<PupilFolder>;
  /**
   * The films kept in the device's own folder, listed without opening it: for a device that has
   * since gained a class list, so Pupils and folders can offer to move them (07-ux section 9.4).
   */
  deviceFilms(): Promise<readonly ProductionInfo[]>;
  /** The films in the device's own folder that `deviceFilms()` leaves out (`PupilFolder.unread`). */
  unreadDeviceFilms(): Promise<readonly UnreadProduction[]>;
  /**
   * Whether any of those films, the unread ones too, has a saved place that `moveDeviceFilms` would
   * delete, so the studio can say so first. It looks for the file only, whether saving is on or
   * off. If a folder can't be looked in, it fails: say it then too.
   */
  deviceFilmsHaveProgress(): Promise<boolean>;
  /**
   * Moves every film in the device's own folder, with its backups and original, into a pupil's
   * folder. Gives how many moved, with those that can't be read. `not_found` for a pupil who isn't
   * in the class. For the teacher or the adult at home: the studio checks who may. **The place
   * saved in each is deleted,** as nobody can tell whose it was: the studio says so first.
   */
  moveDeviceFilms(to: PupilId): Promise<number>;
  /** The folder in use, if a pupil has chosen their name. */
  current(): PupilFolder | null;
  /** At the end of a lesson: waits for writes in progress, then nobody's folder is open. */
  close(): Promise<void>;
  /** For the teacher only (threat PS1): what pupils have deleted. */
  bin(): Promise<readonly BinnedProduction[]>;
  /**
   * The films in the bin that `bin()` leaves out because they can't be read, as
   * `PupilFolder.unread()` gives a pupil's. `emptyBin` deletes these too, so give it these.
   */
  unreadInBin(): Promise<readonly UnreadProduction[]>;
  /**
   * Back from the bin. `not_found` while its pupil is out of the class list: `restorePupil`
   * first. A film that can't be read comes back as it is.
   */
  restore(pupil: PupilId, key: ProductionKey): Promise<void>;
  /** For the teacher only: pupils removed from the class, newest first, until the bin is emptied. */
  binnedPupils(): Promise<readonly BinnedPupil[]>;
  /**
   * Puts a removed pupil back in the class list, with the same id, name and picture, so their
   * films can be restored. `not_found` for one who isn't in the bin. The films stay in the bin
   * until each is restored.
   */
  restorePupil(id: PupilId): Promise<Pupil>;
  /**
   * Empties the bin: removed pupils' films, and their records. `shown` is what the teacher was
   * told of from `unreadInBin()`. Once the changes in progress are done, it looks again, and if
   * there's any other film that can't be read it deletes nothing and fails with `BinChangedError`;
   * if it can't look, it fails and deletes nothing.
   */
  emptyBin(shown: readonly Pick<UnreadProduction, 'pupil' | 'key'>[]): Promise<void>;
  /**
   * Deletes the place saved in every film on the device, the bin's too: a school has turned saving
   * off (`PolicyInForce.progress.clear`). It does them all, then fails if any couldn't go.
   */
  clearAllProgress(): Promise<void>;
  /**
   * The class Backstage on this device (decision 0066). Removing a pupil sends their own items
   * to its bin, with their productions.
   */
  backstage(): ClassBackstage;
  /**
   * The study's own store (spec 14 section 6.7), for `packages/study` alone: a `study` folder
   * beside the pupil folders, in this device's store under the same rules. It is never inside a
   * pupil's folder, so Collect, Hand back and a production never carry it, and removing a pupil
   * or emptying the bin never touches it. Its writes don't wait for the folders' changes.
   */
  study(): FileStore;
}

/** A file for Collect or Hand back: `folder/file` inside the folder the teacher chose. */
export interface CollectedFile {
  /** One folder per pupil, named by `safeFileName`. */
  readonly folder: string;
  /** Ends in `.storystage`. */
  readonly file: string;
  readonly bytes: Uint8Array;
}

/** One of an exported film's files (spec 08 section 4): the video, or its captions. */
export interface FilmFile {
  /** Ends in one of `FILM_EXTENSIONS`. Only the extension is used: the name is the one chosen. */
  readonly file: string;
  readonly bytes: Uint8Array;
}

/** What an exported film's files may end in: the video and its two caption formats. */
export const FILM_EXTENSIONS = ['mp4', 'vtt', 'srt'] as const;

/** The largest film written to the disk as it's made: just under what a USB stick's FAT32 takes. */
export const FILM_DISK_LIMIT = 4 * 1024 ** 3 - 1;

/** The most bytes in one `FilmWriter.write`. */
export const FILM_WRITE_LIMIT = 8 * 1024 * 1024;

/** What `FilmWriter.finish` saved. */
export interface FinishedFilm {
  /** The name used, without an extension. */
  readonly name: string;
  /** Whether every caption file asked for is beside the film. */
  readonly captions: boolean;
}

/**
 * An exported film on its way to the disk as it's made (11.11), so a long one is never held in
 * memory. Until `finish` has worked there's no whole film: only a part-file, which `discard` takes
 * away. Nothing here does that by itself, so a film that took an hour is never lost to a failure
 * somebody can put right.
 */
export interface FilmWriter {
  /** The room where the film is going, in bytes. `null` where nothing says, as in the browser. */
  readonly free: number | null;
  /**
   * Writes a piece at `at`, one at a time. It may go back over what's written, as an MP4's first
   * bytes are filled in last, but never leaves a gap: past the end, or a piece over
   * `FILM_WRITE_LIMIT`, is `invalid`. Past `FILM_DISK_LIMIT` is `too_big`. Those write nothing, and
   * the film can go on. After any other failure it can't: only `discard` is left.
   */
  write(at: number, bytes: Uint8Array): Promise<void>;
  /**
   * Puts the film in its place, with its captions (`.vtt`, `.srt`) beside it under the same name.
   * It throws only if the film isn't there. `locked` can be asked again, once the player that has
   * the old film open is closed; after any other code but `invalid`, only `discard` is left.
   *
   * If the film is there but not all its captions, `captions` is `false`, and asking again tries
   * those alone.
   */
  finish(captions: readonly FilmFile[]): Promise<FinishedFilm>;
  /**
   * Takes away what was written. It waits for what's under way first, and once the film is in its
   * place it does nothing. So a Cancel can come too late: go by what `finish` says, not by Cancel
   * having been pressed. A second one does nothing either: a newer film may have the name by then.
   */
  discard(): Promise<void>;
}

/**
 * The system's own file picker (decision 0065): the device, a school drive, OneDrive, Google
 * Drive. StoryStage has no sign-in of its own. Everything read here is untrusted, and goes
 * through `packages/production`'s import rules before it is used (threat PS5).
 */
export interface FilePicker {
  /** Save a copy: the person picks where. */
  saveCopy(suggestedName: string, bytes: Uint8Array): Promise<void>;
  /** Open a file the person picks. One over `FILE_LIMIT` is `too_big`, and isn't read. */
  open(): Promise<{ readonly name: string; readonly bytes: Uint8Array }>;
  /**
   * Collect: the teacher picks a folder, and every file is written into it. Gives the count. The
   * caller makes names unique ("The Owl (2)"): two files with the same `folder/file`, ignoring
   * case as Windows and macOS do (`collectedPath`), are `invalid`, and nothing is written.
   */
  collect(files: readonly CollectedFile[]): Promise<number>;
  /**
   * Hand back: the teacher picks a folder, and every `.storystage` one level down is read. Any
   * over `FILE_LIMIT` is `too_big`, and nothing is read.
   */
  handBack(): Promise<readonly CollectedFile[]>;
  /**
   * Save an exported film (spec 08 section 4): one system dialog, for the first file (the video),
   * named `name` as `safeFileName` gives it, and the rest written beside it under the name the
   * person chose. On Android, which can't pick a folder, one zip holding them side by side
   * (decision 0070); on iPad, the files exported together to one place. Each file is at most
   * `FILE_LIMIT`, and each extension is used once.
   *
   * Only where the native layer has the dialog: missing in the browser version, where the
   * studio saves the files its own way.
   */
  saveFilm?(name: string, files: readonly FilmFile[]): Promise<void>;
  /**
   * Asks where an exported film goes, before it's made, and gives what writes it there (11.11).
   * `name` is as `safeFileName` gives it. Call it straight from a press: the browser opens its
   * dialog only then. Missing where a film can't be written as it's made: Firefox, Safari, Android
   * and iPad.
   */
  startFilm?(name: string): Promise<FilmWriter>;
}

/**
 * Where a collected file lands, as a folder on Windows or macOS sees it: case and Unicode form
 * don't count, so "Sam/Pip" and "sam/pip" are the same file (S4's review of #211).
 */
export function collectedPath(file: Pick<CollectedFile, 'folder' | 'file'>): string {
  return `${file.folder}/${file.file}`.normalize('NFC').toLowerCase();
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const REFUSED = new Set('<>:"/\\|?*');
const NAME_LIMIT = 80;

/** Control characters, and the characters Windows refuses in a name, become spaces. */
const plain = (character: string) => {
  const code = character.codePointAt(0) ?? 0;
  return code < 32 || code === 127 || REFUSED.has(character) ? ' ' : character;
};

/**
 * A pupil's or production's name as a file or folder name that works on every system: no path
 * parts, no characters Windows refuses, nothing reserved, no trailing dot or space, and at most
 * 80 characters. Never empty.
 */
export function safeFileName(text: string): string {
  const cleaned = [...text.normalize('NFC')]
    .map(plain)
    .join('')
    // `.` and `..` were path parts: drop any run of dots standing on its own.
    .replace(/(^|\s)\.+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trim()
    .slice(0, NAME_LIMIT)
    .replace(/[. ]+$/, '');
  if (cleaned === '') return 'file';
  const stem = cleaned.split('.')[0] ?? '';
  if (!RESERVED.test(stem.trimEnd())) return cleaned;
  // Windows takes any name whose stem is a device as the device, whatever follows the dot, so
  // the mark goes after the stem: "con.txt" becomes "con_.txt" (S4's review of #218).
  return `${stem.trimEnd()}_${cleaned.slice(stem.length)}`
    .slice(0, NAME_LIMIT)
    .replace(/[. ]+$/, '');
}
