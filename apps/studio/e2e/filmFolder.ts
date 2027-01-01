import type { Page } from '@playwright/test';

const FOLDER = 'films-chosen-here';

/**
 * The browser's folder picker, which a test can't drive, answered with a folder in the page's own
 * storage. Its files and streams are the browser's own, so a film is written there as it is for a
 * learner (11.11). Like Chrome's, the picker opens only within 5 seconds of a click or key press.
 * (`navigator.userActivation.isActive` can't tell: under Playwright a click never expires.)
 *
 * `window.filmFolder` changes how it answers: `cancel` closes the picker, `fail` names the error
 * the film's next writes give, and `noCaptions` refuses the caption files.
 */
export function standInFolder(page: Page) {
  return page.addInitScript((folder) => {
    const how: { cancel?: boolean; fail?: string; noCaptions?: boolean } = {};
    (window as unknown as { filmFolder: typeof how }).filmFolder = how;
    let pressed = -Infinity;
    for (const kind of ['pointerdown', 'keydown'])
      addEventListener(kind, (e) => void (e.isTrusted && (pressed = performance.now())), true);

    const { write } = FileSystemWritableFileStream.prototype;
    FileSystemWritableFileStream.prototype.write = function (data) {
      if (how.fail) return Promise.reject(new DOMException('Not written', how.fail));
      return write.call(this, data);
    };
    const { getFileHandle } = FileSystemDirectoryHandle.prototype;
    FileSystemDirectoryHandle.prototype.getFileHandle = function (name, options) {
      if (how.noCaptions && options?.create && /\.(vtt|srt)$/.test(name))
        return Promise.reject(new DOMException('Not allowed', 'NotAllowedError'));
      return getFileHandle.call(this, name, options);
    };

    (window as unknown as Record<string, unknown>).showDirectoryPicker = async () => {
      if (performance.now() - pressed > 5_000)
        throw new DOMException(
          'Must be handling a user gesture to show a file picker.',
          'SecurityError',
        );
      if (how.cancel) throw new DOMException('The user aborted a request.', 'AbortError');
      return (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });
    };
  }, FOLDER);
}

/** Changes how the stand-in folder answers from now on. */
export const answerFolder = (
  page: Page,
  how: { cancel?: boolean; fail?: string; noCaptions?: boolean },
) =>
  page.evaluate((next) => {
    const now = (window as unknown as { filmFolder: Record<string, unknown> }).filmFolder;
    for (const key of Object.keys(now)) delete now[key];
    Object.assign(now, next);
  }, how);

/** What's in the folder: each file's name and size. Empty until one is chosen. */
export const inFolder = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(async (folder) => {
    const found: Record<string, number> = {};
    try {
      const root = await navigator.storage.getDirectory();
      const chosen = (await root.getDirectoryHandle(folder)) as FileSystemDirectoryHandle & {
        entries(): AsyncIterable<[string, FileSystemHandle]>;
      };
      for await (const [name, handle] of chosen.entries())
        found[name] = (await (handle as FileSystemFileHandle).getFile()).size;
    } catch {
      return {};
    }
    return found;
  }, FOLDER);

/** One file's bytes. */
export async function readFromFolder(page: Page, file: string): Promise<Uint8Array> {
  const text = await page.evaluate(
    async ([folder, name]) => {
      const root = await navigator.storage.getDirectory();
      const chosen = await root.getDirectoryHandle(folder!);
      const blob = await (await chosen.getFileHandle(name!)).getFile();
      return new Promise<string>((ok, no) => {
        const reader = new FileReader();
        reader.onload = () => ok((reader.result as string).split(',')[1] ?? '');
        reader.onerror = () => no(reader.error);
        reader.readAsDataURL(blob);
      });
    },
    [FOLDER, file],
  );
  return new Uint8Array(Buffer.from(text, 'base64'));
}
