/**
 * WP8.4: Collect and Hand back (decision 0065; `docs/spec/03-production-format.md`, section 1.5).
 *
 * At the end of a unit the teacher collects every pupil's productions into a folder they pick,
 * one folder per pupil, and later hands marked work back from the same layout. The class's folders
 * and the picker are the host's; as in `saving.ts`, this package says what it needs from them,
 * and the host's `ClassFolders` (with `folder(id)`, which doesn't change the current pupil) and
 * `FilePicker` fit.
 *
 * - **Names the teacher sees.** Each pupil's folder is their name, made safe for every system;
 *   two pupils with the same name get "Sam" and "Sam (2)", in class-list order, so Hand back finds
 *   the same pupil again. Productions with the same title get "Pip" and "Pip (2)".
 * - **Collect copies the films as saved,** whole: a version with its kept sounds put back, the
 *   same bytes `saveProduction` gave (spec 03, section 1.4.1, point 5).
 * - **Hand back checks every file** as any picked file is checked (`openProduction`, threat PS5),
 *   and writes each good one into its pupil's folder as a new production, "<title> (handed
 *   back)", so it never overwrites the pupil's own work. Its sounds are kept once in its own
 *   folder (point 6). Anything else is skipped, with the reason in plain words.
 */
import { openProduction, packVersion } from './file.ts';
import type { Production } from './types.ts';
import { fitName, nameKeptFiles, plainName, readWholeFilm, type SaveFolder } from './saving.ts';

/** A pupil's folder, as Collect and Hand back need it. The host's `PupilFolder` fits. */
export interface CollectFolder extends SaveFolder {
  list(): Promise<readonly { readonly key: string; readonly name: string }[]>;
  /** The films here that `list` leaves out, because they can't be opened (issue 1496). */
  unread(): Promise<readonly { readonly key: string; readonly state: UnopenedState }[]>;
}

/** Why a film can't be opened: the host's `UnreadState`. */
export type UnopenedState = 'damaged' | 'held' | 'newer';

/** The class, as Collect and Hand back need it. The host's `ClassFolders` fits. */
export interface CollectClass {
  pupils(): Promise<readonly { readonly id: string; readonly name: string }[]>;
  /** A pupil's folder, without changing which pupil is current. */
  folder(id: string): Promise<CollectFolder>;
}

/** A file in the folder the teacher picked: `folder/file`. The host's `CollectedFile`. */
export interface CollectedFile {
  readonly folder: string;
  readonly file: string;
  readonly bytes: Uint8Array;
}

/** The picker's Collect and Hand back. The host's `FilePicker` fits. */
export interface CollectPicker {
  collect(files: readonly CollectedFile[]): Promise<number>;
  handBack(): Promise<readonly CollectedFile[]>;
}

const EXTENSION = '.storystage';

/**
 * `name`, or `name (2)`, `name (3)`, … whichever `taken` doesn't have yet, ignoring case, with
 * `ending` (a file's extension) after it. The whole, ending included, fits `NAME_LIMIT`: the name
 * is shortened to make room (`fitName`), so the host's Collect never finds one it would have cut.
 */
function unique(name: string, taken: Set<string>, ending = ''): string {
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : ` (${n})`;
    const candidate = fitName(name, `${suffix}${ending}`, name);
    if (!taken.has(candidate.toLowerCase())) {
      taken.add(candidate.toLowerCase());
      return candidate;
    }
  }
}

/** Each pupil's folder name, in class-list order: the same list always gives the same names. */
async function pupilFolders(
  classes: CollectClass,
): Promise<{ id: string; name: string; folder: string }[]> {
  const taken = new Set<string>();
  return (await classes.pupils()).map((p) => ({
    id: p.id,
    name: p.name,
    folder: unique(plainName(p.name, 'Pupil'), taken),
  }));
}

export type CollectOutcome =
  | {
      readonly ok: true;
      readonly count: number;
      /** The films left behind because they can't be opened, with whose each is. */
      readonly unopened: readonly { readonly pupil: string; readonly state: UnopenedState }[];
      /** Whether a pupil's folder couldn't be looked in, so some films may be left behind too. */
      readonly unchecked: boolean;
    }
  | { readonly ok: false; readonly code: string };

/**
 * Collect: every pupil's productions, as saved, one folder per pupil. A film that can't be opened,
 * or a pupil's folder that can't be looked in, is left where it is, and the outcome says so: it
 * never stops the rest of the class's films. With nothing to copy because of those, the teacher
 * isn't asked for a folder.
 */
export async function collectClass(
  classes: CollectClass,
  picker: CollectPicker,
): Promise<CollectOutcome> {
  try {
    const files: CollectedFile[] = [];
    const unopened: { pupil: string; state: UnopenedState }[] = [];
    let unchecked = false;
    const unlisted = () => {
      unchecked = true;
      return null;
    };
    for (const { id, name: owner, folder } of await pupilFolders(classes)) {
      const pupil = await classes.folder(id).catch(unlisted);
      if (!pupil) continue;
      const taken = new Set<string>();
      const look = () =>
        pupil.unread().catch(() => {
          unchecked = true;
          return [];
        });
      // Before the list and again after, so a film another program lets go of or takes meanwhile
      // is either collected or said to be left, once (S8's review of #1519).
      const before = await look();
      const films = (await pupil.list().catch(unlisted)) ?? [];
      const unread = new Map([...before, ...(await look())].map((film) => [film.key, film.state]));
      for (const film of films) unread.delete(film.key);
      for (const state of unread.values()) unopened.push({ pupil: owner, state });
      for (const { key, name } of films) {
        let bytes: Uint8Array;
        try {
          bytes = await readWholeFilm(pupil, key);
        } catch (error) {
          // It may have changed since it was listed, or gone, which there's no need to say.
          const code = (error as { code?: unknown } | null)?.code;
          const now = (await look()).find((film) => film.key === key)?.state;
          const why = code === 'locked' ? 'held' : code === 'newer' ? 'newer' : 'damaged';
          if (now || code !== 'not_found') unopened.push({ pupil: owner, state: now ?? why });
          continue;
        }
        files.push({ folder, file: unique(plainName(name, 'My film'), taken, EXTENSION), bytes });
      }
    }
    if (files.length === 0 && (unopened.length > 0 || unchecked))
      return { ok: true, count: 0, unopened, unchecked };
    return { ok: true, count: await picker.collect(files), unopened, unchecked };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return { ok: false, code: typeof code === 'string' ? code : 'internal' };
  }
}

export interface HandBackReport {
  /** How many productions were written into pupils' folders. */
  readonly written: number;
  /** Files not handed back, with the reason in plain words. */
  readonly skipped: readonly {
    readonly folder: string;
    readonly file: string;
    readonly reason: string;
  }[];
}

/** Whether a pupil's folder keeps any of the film's files once, beside its versions. */
const hasKeptFiles = ({ manifest }: Production) =>
  (manifest.sounds ?? []).length > 0 || (manifest.pictures ?? []).length > 0;

/**
 * Hand back: every `.storystage` file in the picked folder's pupil folders, checked, then written
 * into that pupil's folder as a new production.
 */
export async function handBackClass(
  classes: CollectClass,
  picker: CollectPicker,
): Promise<HandBackReport | { readonly ok: false; readonly code: string }> {
  let files: readonly CollectedFile[];
  try {
    files = await picker.handBack();
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return { ok: false, code: typeof code === 'string' ? code : 'internal' };
  }
  const byFolder = new Map(
    (await pupilFolders(classes)).map((p) => [p.folder.toLowerCase(), p.id]),
  );
  let written = 0;
  const skipped: { folder: string; file: string; reason: string }[] = [];
  for (const { folder, file, bytes } of files) {
    const skip = (reason: string) => skipped.push({ folder, file, reason });
    const pupil = byFolder.get(folder.toLowerCase());
    if (!pupil) {
      skip(`There’s no pupil called ${folder} in this class.`);
      continue;
    }
    const opened = openProduction(bytes);
    if (opened.status === 'broken') {
      skip(opened.message);
      continue;
    }
    try {
      // Shortened to make room for the ending, so a title of the full 80 characters fits too.
      const name = fitName(opened.production.manifest.title, ' (handed back)');
      const into = await classes.folder(pupil);
      if (opened.status === 'ok' && hasKeptFiles(opened.production)) {
        // A new production writes its sounds and pictures once into its own folder (spec 03, 1.4.1).
        const names = new Map<string, string>();
        await nameKeptFiles(opened.production, opened.files, names);
        const packed = packVersion(opened.production, opened.files, names);
        await into.write(null, name, packed.bytes, {
          kept: {
            uses: packed.uses,
            add: [...packed.kept].map(([n, b]) => ({ name: n, bytes: b })),
          },
        });
      } else {
        // As it was: a film with neither is its own version. One that's older is migrated,
        // and one that's newer kept whole, when it's opened, as any saved in the folder.
        await into.write(null, name, bytes);
      }
      written++;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      skip(code === 'full' ? 'There’s no room left on this device.' : 'It couldn’t be saved.');
    }
  }
  return { written, skipped };
}
