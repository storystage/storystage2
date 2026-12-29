/**
 * An export in progress (WP11.3, spec 08 section 4). It lives outside the dialog, so **Keep
 * working** can close the dialog while the export goes on, and opening it again shows where it
 * is. It runs `exportFilm` (through `run`), tracks the step and the time left, stops at once on
 * **Stop export**, and saves the film through the host when it's made, or, with `saveOnClick`,
 * when the learner presses **Save it**.
 */
import {
  ExportError,
  FilmRefused,
  hasCaptions,
  type ExportProgress,
  type ExportStep,
  type FilmExport,
} from '@storystage/export';

/** Runs the export, stopping when `signal` aborts. The host binds the stage and the film. */
export type ExportRun = (
  signal: AbortSignal,
  onProgress: (progress: ExportProgress) => void,
) => Promise<FilmExport>;

export type ExportJobState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'running';
      readonly step: ExportStep;
      /** Of the whole export, 0 to 1. */
      readonly fraction: number;
      /** `null` until there's enough to go on. */
      readonly secondsLeft: number | null;
    }
  /**
   * Made, but not saved: it waits for **Save it** (`saveOnClick`), the learner backed out of
   * saving it, or saving it failed. **Save it** saves the same film; nothing is made again.
   */
  | {
      readonly kind: 'unsaved';
      readonly name: string;
      /** Why the last try to save it failed, in plain words; absent when nothing failed. */
      readonly words?: string;
      /** Whether caption files go with it; always set here. */
      readonly captions?: boolean;
    }
  | {
      readonly kind: 'done';
      readonly name: string;
      readonly capped: boolean;
      /** The limit it was held to (`FilmMade.limit`), for a film that stopped there. */
      readonly limit?: FilmExport['limit'];
      /** The speak lines' sound, for the dialog's note (`FilmExport.sound`); always set here. */
      readonly sound?: FilmExport['sound'];
      /** Whether it has captions, saved beside it; always set here. */
      readonly captions?: boolean;
    }
  /** Refused before it started, each reason in plain words. */
  | { readonly kind: 'refused'; readonly reasons: readonly string[] }
  | { readonly kind: 'failed'; readonly words: string };

export interface ExportJobOptions {
  /** The run `start` uses when it's given none. */
  readonly run?: ExportRun;
  /** Saves the MP4 and its caption files (the host's file saving, decision 0028). */
  readonly save: (film: FilmExport) => Promise<void>;
  /**
   * Waits for the learner's **Save it** before saving, instead of saving as soon as the film is
   * made. A browser opens its folder picker, and may start a download, only straight after a
   * click: Chrome refuses `showDirectoryPicker` minutes after Export film was pressed.
   */
  readonly saveOnClick?: boolean;
  /** Milliseconds, for the time left. */
  readonly now?: () => number;
}

const SAVE_WORDS = 'The film was made, but it could not be saved. Try saving it again.';

/** The host's `FileError('cancelled')`: the learner closed the save dialog. */
const backedOut = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'cancelled';

export class ExportJob {
  private readonly options: ExportJobOptions;
  private readonly listeners = new Set<() => void>();
  private stopping: AbortController | null = null;
  private made: FilmExport | null = null;
  /** A save is in progress: another Save it, or a new export, waits for it (S5's review). */
  private saving = false;
  private started = 0;
  state: ExportJobState = { kind: 'idle' };

  constructor(options: ExportJobOptions) {
    this.options = options;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  get running(): boolean {
    return this.state.kind === 'running';
  }

  /**
   * Starts an export, unless one is running or a film is being saved. `run` is the export as the
   * learner asked for it now: the film and the choices at the moment they pressed Export film.
   */
  start(run: ExportRun | undefined = this.options.run): void {
    if (this.running || this.saving || !run) return;
    const stopping = new AbortController();
    this.stopping = stopping;
    this.made = null;
    this.started = this.now();
    this.set({ kind: 'running', step: 'frames', fraction: 0, secondsLeft: null });
    run(stopping.signal, (p) => {
      if (this.stopping !== stopping) return;
      this.set({ kind: 'running', ...p, secondsLeft: this.secondsLeft(p.fraction) });
    }).then(
      async (film) => {
        if (this.stopping !== stopping) return;
        this.made = film;
        if (this.options.saveOnClick)
          this.set({ kind: 'unsaved', name: film.name, captions: hasCaptions(film) });
        else await this.saveMade();
      },
      (e: unknown) => {
        if (this.stopping !== stopping) return;
        this.stopping = null;
        if (e instanceof FilmRefused) this.set({ kind: 'refused', reasons: e.reasons });
        else if (e instanceof ExportError && e.code === 'cancelled') this.set({ kind: 'idle' });
        else if (e instanceof ExportError) this.set({ kind: 'failed', words: e.message });
        else this.set({ kind: 'failed', words: new ExportError('encode_failed').message });
      },
    );
  }

  /** Stop export: stops at once and keeps nothing. */
  stop(): void {
    if (!this.running) return;
    this.stopping?.abort();
    this.stopping = null;
    this.set({ kind: 'idle' });
  }

  /**
   * **Save it**: the film that's made, saved (again, after backing out or a failed save). A press
   * while it's saving does nothing, so it never opens a second picker or download.
   */
  async saveAgain(): Promise<void> {
    if (this.state.kind === 'unsaved') await this.saveMade();
  }

  private async saveMade(): Promise<void> {
    const film = this.made;
    if (!film || this.saving) return;
    this.saving = true;
    const captions = hasCaptions(film);
    try {
      await this.options.save(film);
      this.stopping = null;
      this.made = null;
      this.set({
        kind: 'done',
        name: film.name,
        capped: film.capped,
        ...(film.limit === undefined ? {} : { limit: film.limit }),
        sound: film.sound,
        captions,
      });
    } catch (e) {
      // The film is kept either way, so Save it tries the same film again.
      if (backedOut(e)) this.set({ kind: 'unsaved', name: film.name, captions });
      else this.set({ kind: 'unsaved', name: film.name, captions, words: SAVE_WORDS });
    } finally {
      this.saving = false;
    }
  }

  private secondsLeft(fraction: number): number | null {
    if (fraction <= 0) return null;
    const spent = (this.now() - this.started) / 1000;
    return Math.max(0, Math.round((spent / fraction) * (1 - fraction)));
  }

  private now(): number {
    return (this.options.now ?? (() => performance.now()))();
  }

  private set(state: ExportJobState): void {
    this.state = state;
    for (const l of this.listeners) l();
  }
}
