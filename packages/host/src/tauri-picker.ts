/**
 * The Tauri apps' file picker (spec 05 section 6.5), on desktop and Android: the system's
 * dialog, opened by the native layer, so the webview never holds a path. Bytes cross as raw bodies,
 * or as text on Android (`bodies.ts`), and names as headers, encoded with `encodeURIComponent` as a header carries only plain ASCII.
 */
import {
  FILE_ERROR_CODES,
  FILE_LIMIT,
  FILM_EXTENSIONS,
  FileError,
  collectedPath,
  safeFileName,
  type CollectedFile,
  type FileErrorCode,
  type FilePicker,
  type FilmFile,
  type FilmWriter,
} from './files.ts';
import { inTurn } from './in-turn.ts';
import type { Invoke } from './speech.ts';

export const PICKER_COMMANDS = {
  kind: 'picker_kind',
  save: 'picker_save',
  saveFilm: 'picker_save_film',
  open: 'picker_open',
  collectStart: 'picker_collect_start',
  collectWrite: 'picker_collect_write',
  collectFinish: 'picker_collect_finish',
  handBackStart: 'picker_hand_back_start',
  handBackRead: 'picker_hand_back_read',
  end: 'picker_end',
  filmStart: 'picker_film_start',
  filmWrite: 'picker_film_write',
  filmFinish: 'picker_film_finish',
  filmDiscard: 'picker_film_discard',
} as const;

/** A name: a copy's suggested name, or Collect's `folder/file`. */
export const NAME_HEADER = 'x-storystage-name';
/** The Collect, or the film being made, that a call belongs to. */
export const SESSION_HEADER = 'x-storystage-session';
/** An exported film's files, in the body's order: `mp4:1234,vtt:56,srt:78`. */
export const FILES_HEADER = 'x-storystage-files';
/** Where a piece of a film goes, in bytes from its start. */
export const AT_HEADER = 'x-storystage-at';

const EXTENSION = '.storystage';

function asFileError(reason: unknown): FileError {
  if (reason instanceof FileError) return reason;
  const known = FILE_ERROR_CODES.includes(reason as FileErrorCode);
  return new FileError(known ? (reason as FileErrorCode) : 'unreadable');
}

const isCollectName = (file: CollectedFile) =>
  file.folder === safeFileName(file.folder) &&
  file.file === safeFileName(file.file) &&
  file.file.endsWith(EXTENSION) &&
  file.file.length > EXTENSION.length;

/** A film file's extension, or undefined if it isn't one of `FILM_EXTENSIONS`. */
function filmExtension(file: FilmFile): string | undefined {
  const dot = file.file.lastIndexOf('.');
  const extension = dot < 0 ? '' : file.file.slice(dot + 1).toLowerCase();
  return (FILM_EXTENSIONS as readonly string[]).includes(extension) ? extension : undefined;
}

/**
 * A film's files one after another, and the list that says which is which. `invalid` unless each is
 * one of `FILM_EXTENSIONS`, once.
 */
function joined(files: readonly FilmFile[]): { body: Uint8Array; list: string } {
  const extensions = files.map(filmExtension);
  if (extensions.includes(undefined) || new Set(extensions).size !== extensions.length)
    throw new FileError('invalid');
  const body = new Uint8Array(files.reduce((total, file) => total + file.bytes.length, 0));
  let at = 0;
  for (const file of files) {
    body.set(file.bytes, at);
    at += file.bytes.length;
  }
  return { body, list: files.map((file, i) => `${extensions[i]}:${file.bytes.length}`).join(',') };
}

const field = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;

/** Open's raw reply: the name's length in four bytes, big-endian, the name, then the file. */
function splitOpened(reply: unknown): { name: string; bytes: Uint8Array } {
  if (!(reply instanceof ArrayBuffer) || reply.byteLength < 4) throw new FileError('internal');
  const length = new DataView(reply).getUint32(0);
  if (4 + length > reply.byteLength) throw new FileError('internal');
  const name = new TextDecoder().decode(new Uint8Array(reply, 4, length));
  return { name, bytes: new Uint8Array(reply, 4 + length) };
}

function isHandBack(
  value: unknown,
): value is { session: string; files: { folder: string; file: string }[] } {
  if (typeof value !== 'object' || value === null) return false;
  const { session, files } = value as Record<string, unknown>;
  return (
    typeof session === 'string' &&
    Array.isArray(files) &&
    files.every(
      (file: unknown) =>
        typeof file === 'object' &&
        file !== null &&
        typeof (file as Record<string, unknown>).folder === 'string' &&
        typeof (file as Record<string, unknown>).file === 'string',
    )
  );
}

/**
 * `films` is whether the native layer can write a film as it's made (`readPickerKind`). `limit`
 * stands in for `FILE_LIMIT` in tests only. `wentByPath` is told when the disk refused to put a
 * film in its place the usual way, so it went there by its path (spec 05 section 6.5).
 */
export function tauriPicker(
  invoke: Invoke,
  films = false,
  limit = FILE_LIMIT,
  wentByPath: () => void = () => undefined,
): FilePicker {
  const call = (...args: Parameters<Invoke>) =>
    invoke(...args).catch((reason: unknown) => {
      throw asFileError(reason);
    });
  const end = (session: string) => call(PICKER_COMMANDS.end, { session }).catch(() => undefined);

  /** The native side checks every call itself, and holds the file. */
  const startFilm = async (name: string): Promise<FilmWriter> => {
    const headers = { [NAME_HEADER]: encodeURIComponent(safeFileName(name)) };
    // A command with headers has a body, though this one has nothing to say in it.
    const started = await call(PICKER_COMMANDS.filmStart, new Uint8Array(1), { headers });
    const session = field(started, 'session');
    const free = field(started, 'free');
    if (typeof session !== 'string') throw new FileError('internal');
    const turn = inTurn();
    let discarded = false;
    let told = false;
    return {
      free: typeof free === 'number' ? free : null,
      write: (at, bytes) =>
        turn(async () => {
          await call(PICKER_COMMANDS.filmWrite, bytes, {
            headers: { [SESSION_HEADER]: session, [AT_HEADER]: String(at) },
          });
        }),
      finish: (captions) =>
        turn(async () => {
          const { body, list } = joined(captions);
          const done = await call(
            PICKER_COMMANDS.filmFinish,
            // An empty body may not cross as bytes.
            list === '' ? new Uint8Array(1) : body,
            {
              headers: {
                [SESSION_HEADER]: session,
                ...(list === '' ? {} : { [FILES_HEADER]: list }),
              },
            },
          );
          const used = field(done, 'name');
          if (typeof used !== 'string') throw new FileError('internal');
          if (field(done, 'byPath') === true && !told) {
            told = true;
            wentByPath();
          }
          return { name: used, captions: field(done, 'captions') === true };
        }),
      discard: () =>
        turn(async () => {
          if (discarded) return;
          discarded = true;
          await call(PICKER_COMMANDS.filmDiscard, { session });
        }),
    };
  };

  return {
    ...(films ? { startFilm } : {}),

    async saveCopy(suggestedName, bytes) {
      if (bytes.length > limit) throw new FileError('too_big');
      const headers = { [NAME_HEADER]: encodeURIComponent(suggestedName) };
      await call(PICKER_COMMANDS.save, bytes, { headers });
    },

    async open() {
      return splitOpened(await call(PICKER_COMMANDS.open));
    },

    async saveFilm(name, files) {
      // Checked before the dialog opens, so nothing is written.
      if (files.length === 0) throw new FileError('invalid');
      if (files.some((file) => file.bytes.length > limit)) throw new FileError('too_big');
      const { body, list } = joined(files);
      const headers = {
        [NAME_HEADER]: encodeURIComponent(safeFileName(name)),
        [FILES_HEADER]: list,
      };
      await call(PICKER_COMMANDS.saveFilm, body, { headers });
    },

    async collect(files) {
      // Everything is checked before the teacher is asked for a folder, so nothing is written.
      const names = new Set(files.map(collectedPath));
      if (names.size !== files.length || !files.every(isCollectName)) {
        throw new FileError('invalid');
      }
      if (files.some((file) => file.bytes.length > limit)) throw new FileError('too_big');
      const session = await call(PICKER_COMMANDS.collectStart);
      if (typeof session !== 'string') throw new FileError('internal');
      try {
        for (const file of files) {
          const headers = {
            [SESSION_HEADER]: encodeURIComponent(session),
            [NAME_HEADER]: encodeURIComponent(`${file.folder}/${file.file}`),
          };
          await call(PICKER_COMMANDS.collectWrite, file.bytes, { headers });
        }
        // On Android the zip is finished and saved now (decision 0070); on desktop, nothing to do.
        await call(PICKER_COMMANDS.collectFinish, { session });
        return files.length;
      } finally {
        await end(session);
      }
    },

    async handBack() {
      const listed = await call(PICKER_COMMANDS.handBackStart);
      if (!isHandBack(listed)) throw new FileError('internal');
      try {
        const files: CollectedFile[] = [];
        for (const [index, { folder, file }] of listed.files.entries()) {
          const reply = await call(PICKER_COMMANDS.handBackRead, {
            session: listed.session,
            index,
          });
          if (!(reply instanceof ArrayBuffer)) throw new FileError('internal');
          if (reply.byteLength > limit) throw new FileError('too_big');
          files.push({ folder, file, bytes: new Uint8Array(reply) });
        }
        return files;
      } finally {
        await end(listed.session);
      }
    },
  };
}

/**
 * The native picker in the apps, `native-films` where it can write a film as it's made (Windows and
 * Mac); the webview's own pickers where the native layer says so. Ask only as the page starts: the
 * native layer then takes away any film an earlier page was making.
 */
export async function readPickerKind(
  invoke: Invoke,
): Promise<'native' | 'native-films' | 'browser'> {
  try {
    const kind = await invoke(PICKER_COMMANDS.kind);
    return kind === 'native' || kind === 'native-films' ? kind : 'browser';
  } catch {
    return 'browser';
  }
}
