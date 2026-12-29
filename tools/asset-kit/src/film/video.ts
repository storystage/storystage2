/**
 * An MP4 of a film to check it by, made by StoryStage's own **Export film** in a browser with
 * nothing on the screen, at 720p, with a mark on every picture (`review-mark.ts`). The finished film
 * is exported by the person, in StoryStage. The web app does the work so the sound is right: it speaks the lines, mixes them with
 * the music and sound effects, and saves H.264 pictures with one AAC-LC track at 48 kHz, with its
 * own AAC encoder where the browser has none. The film stays on this computer: only the web app and
 * its voices and models are fetched.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import type { Readable, Writable } from 'node:stream';
import { APP, APP_WORDS } from './app-words.ts';
import { browserFolder, closeBrowser, UNSEEN } from './browser.ts';
import { MARK_EVERY_PICTURE } from './review-mark.ts';

const W = APP_WORDS;
/** For `window.__find`: a name that starts with these words, and one that is just them. */
const starts = (words: string) => `^${words}`;
const just = (words: string) => `^${words}$`;
/** The same, as a piece of code for the page. */
const find = (role: string, words: string, within = false) =>
  `window.__find(${JSON.stringify(role)}, ${JSON.stringify(words)}, ${within})`;
/** Some words as they are, in a pattern: a film's title may have a bracket or a question mark. */
export const exactly = (words: string) =>
  words
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whether some of the page's text has any of these words. The page only ever hands its text over. */
const says = (text: string, ...words: string[]) => words.some((w) => text.includes(w));

export interface SpokenCaption {
  readonly at: number;
  readonly words: string;
  /** How loud its loudest moments are, 0 to 1, and how far they stand above its quietest. */
  readonly loud: number;
  readonly above: number;
}
export interface Video {
  readonly mp4: Buffer;
  /** How many of its pictures were marked as being for review. */
  readonly marked: number;
  /** The caption files, by their endings: `.vtt` and `.srt`. */
  readonly captions: ReadonlyMap<string, Buffer>;
  /** What StoryStage said once it was made, such as lines with no voice. */
  readonly notes: readonly string[];
  /** What its own check of the film against the storyboard said. */
  readonly check: string;
  readonly spoken: readonly SpokenCaption[];
  /** The loudest moment in the whole film, 0 to 1. */
  readonly peak: number;
}

/** Runs in the page. It stands in for the two boxes a person would choose a file or a folder in. */
export const STAND_INS = `(() => {
  const saved = (window.__saved = new Map());
  window.print = () => {};
  window.showOpenFilePicker = async () => [
    { kind: 'file', name: 'film.storystage', getFile: async () => new File([window.__film], 'film.storystage') },
  ];
  // A folder with nothing in it. A film may be written there as it's made, going back over its
  // start at the end, so each piece goes where it says, or after the last if it doesn't.
  const files = new Set();
  window.showDirectoryPicker = async () => ({
    kind: 'directory',
    name: 'film',
    getFileHandle: async (name, options) => {
      if (!options?.create && !files.has(name)) throw new DOMException('Not there', 'NotFoundError');
      files.add(name);
      return {
        createWritable: async () => {
          // Pieces that follow on stay as they are, so a long film isn't in memory twice.
          const parts = [], back = [];
          let end = 0;
          return {
            write: async (part) => {
              const data = part.data ?? part;
              const bytes = new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data).slice();
              const at = part.position ?? end;
              const over = Math.min(bytes.length, end - at);
              if (over > 0) back.push({ at, bytes: bytes.subarray(0, over) });
              parts.push(bytes.subarray(over));
              end = Math.max(end, at + bytes.length);
            },
            close: async () => {
              let all = new Blob(parts);
              for (const { at, bytes } of back) all = new Blob([all.slice(0, at), bytes, all.slice(at + bytes.length)]);
              saved.set(name.slice(name.lastIndexOf('.')).toLowerCase(), all);
            },
            abort: async () => {},
          };
        },
      };
    },
    removeEntry: async (name) => void files.delete(name),
  });
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\\s+/g, ' ').trim();
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  window.__find = (role, words, within) => {
    const root = within ? [...document.querySelectorAll('[role=dialog]')].filter(shown).pop() : document;
    if (!root) return null;
    const css = { button: 'button,[role=button]', menuitem: '[role=menuitem]', tab: '[role=tab]', radio: '[role=radio],label' }[role];
    const want = new RegExp(words, 'i');
    return [...root.querySelectorAll(css)].find((e) => shown(e) && want.test(name(e))) ?? null;
  };
  window.__dialog = () => [...document.querySelectorAll('[role=dialog]')].filter(shown).pop()?.innerText ?? '';
})();`;

/** Runs in the page: how loud each caption's words are, from the finished film's own sound. */
const LISTEN = `(async () => {
  const mp4 = window.__saved.get('.mp4');
  const vtt = await (window.__saved.get('.vtt') ?? new Blob([])).text();
  const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await mp4.arrayBuffer());
  const wave = sound.getChannelData(0);
  const loud = (from) => {
    let sum = 0;
    const a = Math.floor(from * 48000), b = Math.min(wave.length, a + 4800);
    for (let i = a; i < b; i++) sum += wave[i] * wave[i];
    return b > a ? Math.sqrt(sum / (b - a)) : 0;
  };
  let peak = 0;
  for (const v of wave) if (Math.abs(v) > peak) peak = Math.abs(v);
  const time = (s) => s.split(':').reduce((t, n) => t * 60 + Number(n), 0);
  const spoken = [];
  for (const m of vtt.matchAll(/([\\d:.]+) --> ([\\d:.]+)[^\\n]*\\n([\\s\\S]*?)(?:\\n\\n|$)/g)) {
    const from = time(m[1]), to = time(m[2]), all = [];
    for (let t = from; t < to; t += 0.1) all.push(loud(t));
    all.sort((a, b) => a - b);
    const high = all[Math.floor(all.length * 0.9)] ?? 0, low = all[Math.floor(all.length * 0.1)] ?? 0;
    spoken.push({ at: from, words: m[3].replace(/\\s+/g, ' ').trim(), loud: high, above: high / Math.max(low, 0.0001) });
  }
  return { peak, spoken };
})()`;

interface Answer {
  readonly id?: number;
  readonly method?: string;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly message: string };
}

/** A browser spoken to over its own two pipes, so no port is opened on this computer. */
class Browser {
  private readonly child;
  private readonly folder: string;
  private readonly waiting = new Map<
    number,
    { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }
  >();
  private n = 0;
  private session: string | undefined;
  private stopped: Error | null = null;

  constructor(path: string, folder: string) {
    this.folder = folder;
    this.child = spawn(
      path,
      [
        ...UNSEEN,
        '--remote-debugging-pipe',
        `--user-data-dir=${folder}`,
        // A page nobody is looking at still has to draw at full speed.
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--mute-audio',
        '--lang=en-GB',
        '--window-size=1280,1100',
        '--ignore-gpu-blocklist',
        '--enable-unsafe-swiftshader',
        ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    const end = (e: Error) => {
      this.stopped = e;
      for (const w of this.waiting.values()) w.fail(e);
      this.waiting.clear();
    };
    this.child.on('error', end);
    this.child.on('exit', () => end(new Error('The browser closed before the film was made.')));
    (this.child.stdio[3] as Writable).on('error', end);
    let had: Buffer[] = [];
    (this.child.stdio[4] as Readable).on('data', (d: Buffer) => {
      for (let from = 0; ;) {
        const to = d.indexOf(0, from);
        if (to < 0) {
          had.push(d.subarray(from));
          return;
        }
        had.push(d.subarray(from, to));
        this.hear(JSON.parse(Buffer.concat(had).toString()) as Answer);
        had = [];
        from = to + 1;
      }
    });
  }

  private hear(a: Answer) {
    const w = a.id === undefined ? undefined : this.waiting.get(a.id);
    if (!w) return;
    this.waiting.delete(a.id!);
    if (a.error) w.fail(new Error(a.error.message));
    else w.done(a.result ?? {});
  }

  private ask(method: string, params: object = {}): Promise<Record<string, unknown>> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = ++this.n;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail });
      (this.child.stdio[3] as Writable).write(
        `${JSON.stringify({ id, method, params, ...(this.session ? { sessionId: this.session } : {}) })}\0`,
      );
    });
  }

  async open(url: string) {
    const { targetId } = await this.ask('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.ask('Target.attachToTarget', { targetId, flatten: true });
    this.session = sessionId as string;
    await this.ask('Page.enable');
    await this.ask('Page.addScriptToEvaluateOnNewDocument', { source: STAND_INS });
    await this.ask('Page.addScriptToEvaluateOnNewDocument', { source: MARK_EVERY_PICTURE });
    const { errorText } = await this.ask('Page.navigate', { url });
    if (errorText)
      throw new Error(`StoryStage’s web app couldn’t be reached (${errorText as string}).`);
  }

  async run<T>(code: string): Promise<T> {
    const r = await this.ask('Runtime.evaluate', {
      expression: code,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    const wrong = r.exceptionDetails as
      { text: string; exception?: { description?: string } } | undefined;
    if (wrong) throw new Error(wrong.exception?.description ?? wrong.text);
    return (r.result as { value: T }).value;
  }

  /** Waits for `code` to give something (and for `ready` to say yes to it), and gives it back. */
  async until<T>(
    code: string,
    seconds: number,
    what: string,
    ready: (v: NonNullable<T>) => boolean = () => true,
  ): Promise<NonNullable<T>> {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const v = await this.run<T>(code).catch((e: Error) => {
        // The page is still being opened.
        if (/__find|__dialog|context/.test(e.message)) return null;
        throw e;
      });
      if (v && ready(v)) return v;
      if (Date.now() > end) throw new Error(`Waited ${seconds} seconds for ${what}.`);
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  /** Presses a button, tab or menu item as a mouse does, once it's there. */
  async press(role: string, words: string, o: { dialog?: boolean; seconds?: number } = {}) {
    const where = `(() => {
      const e = window.__find(${JSON.stringify(role)}, ${JSON.stringify(words)}, ${!!o.dialog});
      if (!e || e.disabled || e.getAttribute('aria-disabled') === 'true') return null;
      e.scrollIntoView({ block: 'center' });
      const b = e.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    })()`;
    await this.until(where, o.seconds ?? 60, `StoryStage’s “${words.replace(/[\^$]/g, '')}”`);
    // Once more, now that it has stopped moving.
    await new Promise((r) => setTimeout(r, 200));
    const at = await this.until<{ x: number; y: number }>(where, 10, `“${words}”`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await this.ask('Input.dispatchMouseEvent', {
        type,
        ...at,
        ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }),
      });
  }

  /**
   * Goes to one of the app's three stages, and stays: a film that's still being opened puts the app
   * back on its Storyboard, so one press can be lost.
   */
  async stage(words: string) {
    const there = `${find('tab', words)}?.getAttribute('aria-selected') === 'true'`;
    const end = Date.now() + 300_000;
    for (let steady = 0; steady < 3;) {
      if (await this.run<boolean>(there)) steady++;
      else {
        if (Date.now() > end) throw new Error(`StoryStage’s “${words}” didn’t open.`);
        steady = 0;
        await this.press('tab', words);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  /** What it looks like, for finding out why something couldn't be pressed. */
  async photo(path: string) {
    const { data } = await this.ask('Page.captureScreenshot');
    writeFileSync(path, Buffer.from(data as string, 'base64'));
  }

  /** Closes it and clears its folder; gives the folder back if it's still there. */
  async close(): Promise<string | null> {
    return (await closeBrowser(this.child, this.folder)) ? null : this.folder;
  }
}

const PIECE = 3 * 1024 * 1024;

export async function makeVideo(o: {
  readonly browser: string;
  readonly film: Uint8Array;
  /** The film's title, which the film menu shows once it's open. */
  readonly title: string;
  /** Whether it has speak lines, which need the voices. */
  readonly speaks: boolean;
  readonly app?: string;
  readonly say: (words: string) => void;
}): Promise<Video> {
  const b = new Browser(o.browser, await browserFolder());
  try {
    await b.open(o.app ?? APP);
    await b.until(`!!${find('button', starts(W.filmMenu))}`, 120, 'StoryStage’s web app to open');
    await b.run(`window.__film = new Uint8Array(0), true`);
    for (let i = 0; i < o.film.length; i += PIECE) {
      const piece = Buffer.from(o.film.subarray(i, i + PIECE)).toString('base64');
      await b.run(`(() => {
        const more = Uint8Array.from(atob(${JSON.stringify(piece)}), (c) => c.charCodeAt(0));
        const all = new Uint8Array(window.__film.length + more.length);
        all.set(window.__film); all.set(more, window.__film.length);
        window.__film = all; return true;
      })()`);
    }
    await b.press('button', starts(W.filmMenu));
    await b.press('menuitem', starts(W.openCopy));
    await b.until(
      `!!${find('button', starts(W.filmMenu + exactly(o.title)))}`,
      300,
      'StoryStage to open the film',
    );
    // The voices first: without them a film is saved with its spoken lines silent. The app offers
    // them once it has made the stage, which takes a while for a big film on a busy computer.
    await b.stage(W.production);
    if (o.speaks) {
      const offered = await b
        .until<string>(
          `${find('button', just(W.voices))} ? 'yes' : document.body.innerText`,
          180,
          'the voices',
          (page) => page === 'yes' || says(page, W.voicesNone),
        )
        .catch(() => null);
      if (offered !== 'yes')
        throw new Error(
          'StoryStage didn’t offer its voices, so the spoken lines would be silent. Close other programs, check the internet connection, and try again.',
        );
      o.say('Fetching StoryStage’s voices, about 120 MB…');
      await b.press('button', just(W.voices));
      await b.until<string>(
        `${find('button', just(W.voices))} ? null : document.body.innerText`,
        900,
        'the voices to download',
        (page) => !says(page, W.voicesComing),
      );
    }
    await b.stage(W.screening);
    await b.press('button', just(W.exportFilm));
    const checked = await b.until<string>(
      'window.__dialog()',
      300,
      'StoryStage’s check of the film',
      (text) => says(text, W.checkGood, W.checkFound, W.checkFailed),
    );
    const check = checked.split(W.titleCard)[0]!;
    if (says(checked.replaceAll('’', "'"), W.refused))
      throw new Error(`StoryStage won’t export this film:\n${checked}`);
    await b.press('button', just(W.exportFilm), { dialog: true });
    const ended = `(() => {
      const wrong = [...document.querySelectorAll('[role=dialog] [role=alert]')].map((e) => e.innerText).join(' ').trim();
      if (wrong) return 'STOPPED ' + wrong;
      if (${find('button', starts(W.chooseFolder), true)}) return 'made';
      if (window.__saved.has('.mp4') && window.__dialog().includes(${JSON.stringify(W.saved)})) return 'saved';
      return null;
    })()`;
    let had = 0;
    const start = Date.now();
    let end: string | null = null;
    while (!end) {
      end = await b.run<string | null>(ended);
      if (end?.startsWith('STOPPED ')) throw new Error(end.slice(8));
      if (end) break;
      const done = await b.run<number>(
        `Number(document.querySelector('[role=dialog] [role=progressbar]')?.getAttribute('aria-valuenow') ?? 0)`,
      );
      if (done >= had + 20) o.say(`${(had = Math.floor(done / 20) * 20)}% made…`);
      if (Date.now() - start > 3_600_000) throw new Error('The film took more than an hour.');
      await new Promise((r) => setTimeout(r, 500));
    }
    // The web app asks for the folder once the film is made, or before it starts (11.11), when the
    // film is saved there with no more to press. A kit works with both.
    if (end === 'made') {
      await b.press('button', starts(W.chooseFolder), { dialog: true });
      await b.until(`window.__saved.has('.mp4') && window.__saved.has('.srt')`, 120, 'the film');
    }
    const said = await b.run<string[]>(
      `[...document.querySelectorAll('[role=dialog] [role=note]')].map((e) => e.innerText)`,
    );
    const notes = said
      .map((w) => w.replace(/\s+/g, ' ').trim())
      .filter((w) => w && !says(w, W.checkFound, W.saved));
    const files = new Map<string, Buffer>();
    for (const name of await b.run<string[]>(`[...window.__saved.keys()]`)) {
      const length = await b.run<number>(`window.__saved.get(${JSON.stringify(name)}).size`);
      const parts: Buffer[] = [];
      for (let i = 0; i < length; i += PIECE)
        parts.push(
          Buffer.from(
            await b.run<string>(`new Promise((done, fail) => {
              const r = new FileReader();
              r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1));
              r.onerror = () => fail(r.error);
              r.readAsDataURL(window.__saved.get(${JSON.stringify(name)}).slice(${i}, ${i + PIECE}));
            })`),
            'base64',
          ),
        );
      files.set(name, Buffer.concat(parts));
    }
    const heard = await b
      .run<{ peak: number; spoken: SpokenCaption[] }>(LISTEN)
      .catch(() => ({ peak: 0, spoken: [] }));
    const mp4 = files.get('.mp4')!;
    files.delete('.mp4');
    return {
      mp4,
      captions: files,
      marked: await b.run<number>('window.__marked'),
      notes,
      check: check
        .replace(new RegExp(`^\\s*${W.exportFilm}\\s*`, 'i'), '')
        .replace(/\s+/g, ' ')
        .trim(),
      ...heard,
    };
  } catch (e) {
    if (process.env.DEBUG) await b.photo(process.env.DEBUG).catch(() => undefined);
    throw e;
  } finally {
    const left = await b.close();
    if (left) o.say(`A temporary folder couldn’t be cleared. You can delete it yourself: ${left}`);
  }
}
