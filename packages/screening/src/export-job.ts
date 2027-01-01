/**
 * An export in progress (WP11.3, spec 08 section 4). It lives outside the dialog, so **Keep
 * working** can close the dialog while the export goes on, and opening it again shows where it
 * is. It runs `exportFilm` (through `run`), tracks the step and the time left, stops at once on
 * **Stop export**, and saves the film through the host when it's made, or, with `saveOnClick`,
 * when the learner presses **Save it**.
 *
 * Where a film can be written to the disk as it's made (11.11), the learner chooses the place first
 * (`startIn`), and the film is put there by itself once it's made.
 */
import {
  ExportError,
  FilmRefused,
  hasCaptions,
  type ExportProgress,
  type ExportStep,
  type FilmExport,
  type FilmMade,
} from '@storystage/export';
import { words } from './strings.ts';

/** Runs the export, stopping when `signal` aborts. The host binds the stage and the film. */
export type ExportRun<Film extends FilmMade = FilmExport> = (
  signal: AbortSignal,
  onProgress: (progress: ExportProgress) => void,
) => Promise<Film>;

/** Where a film is written as it's made (11.11). The host binds its `FilmWriter`. */
export interface FilmPlace {
  /**
   * Puts the film in its place, its captions beside it, and gives the name used. Throws only if the
   * film isn't there: with the code `locked` it can be asked again. If `captions` is false the film
   * is there but they aren't, and asking again tries those alone.
   */
  save(film: FilmMade): Promise<{ readonly name: string; readonly captions: boolean }>;
  /** Takes away what was written. Once the film is in its place it does nothing. */
  discard(): Promise<void>;
}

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
      /** The film is saved, but not all its captions: `saveAgain` tries those. */
      readonly captionsLeft?: boolean;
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

const coded = (e: unknown, code: string) =>
  typeof e === 'object' && e !== null && (e as { code?: unknown }).code === code;
/** The host's `FileError('cancelled')`: the learner closed the save dialog. */
const backedOut = (e: unknown) => coded(e, 'cancelled');
/** Why a film couldn't be saved where it was going: the studio's own words, if it gave some. */
const notWritten = (e: unknown) =>
  e instanceof ExportError ? e.message : new ExportError('not_written').message;

/** Taking away a part-file: nothing more can be done if it can't be. */
const quietly = (work: Promise<void>) => work.catch(() => undefined);

export class ExportJob {
  private readonly options: ExportJobOptions;
  private readonly listeners = new Set<() => void>();
  private stopping: AbortController | null = null;
  /** A film that's made and not all saved, how it's saved, and where it's written, if it is. */
  private made: {
    readonly film: FilmMade;
    readonly place: FilmPlace | null;
    save(): ReturnType<FilmPlace['save']>;
  } | null = null;
  /** The learner is being asked where the film goes. */
  private choosing: object | null = null;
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
    if (this.running || this.saving || this.choosing || !run) return;
    this.begin(run, null, async (film) => {
      await this.options.save(film);
      return { name: film.name, captions: hasCaptions(film) };
    });
  }

  /**
   * Asks where the film goes, then starts an export that's written there as it's made. Call it
   * straight from the press: a browser opens its dialog only then. A film that's made but not saved
   * is kept until there's a place for the new one.
   */
  startIn<Place extends FilmPlace>(
    choose: () => Promise<Place>,
    run: (place: Place) => ExportRun<FilmMade>,
  ): void {
    if (this.running || this.saving || this.choosing) return;
    const choosing = {};
    this.choosing = choosing;
    choose().then(
      (place) => {
        // The studio closed meanwhile.
        if (this.choosing !== choosing) return void quietly(place.discard());
        this.choosing = null;
        this.begin(run(place), place, (film) => place.save(film));
      },
      (e: unknown) => {
        if (this.choosing !== choosing) return;
        this.choosing = null;
        if (backedOut(e)) return;
        const words = notWritten(e);
        this.set(
          this.state.kind === 'unsaved' ? { ...this.state, words } : { kind: 'failed', words },
        );
      },
    );
  }

  private begin<Film extends FilmMade>(
    run: ExportRun<Film>,
    place: FilmPlace | null,
    save: (film: Film) => ReturnType<FilmPlace['save']>,
  ): void {
    this.letGo();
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
        // Stopped just as it was made, so the export hasn't taken it away.
        if (this.stopping !== stopping) return void (place && quietly(place.discard()));
        this.made = { film, place, save: () => save(film) };
        if (this.options.saveOnClick && !place)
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

  /**
   * Stop export: stops at once and keeps nothing. The studio stops it as it closes, too, when a film
   * that's written to the disk may still be waiting for **Save it**.
   */
  stop(): void {
    this.choosing = null;
    if (this.state.kind === 'unsaved' && this.made?.place && !this.saving) {
      this.letGo();
      this.set({ kind: 'idle' });
    }
    if (!this.running) return;
    this.stopping?.abort();
    this.stopping = null;
    this.set({ kind: 'idle' });
  }

  /**
   * **Save it**: the film that's made, saved (again, after backing out or a failed save). A press
   * while it's saving does nothing, so it never opens a second picker or download. For a film whose
   * captions weren't all saved, it saves those.
   */
  async saveAgain(): Promise<void> {
    const { state } = this;
    if (state.kind === 'unsaved' || (state.kind === 'done' && state.captionsLeft))
      await this.saveMade();
  }

  private async saveMade(): Promise<void> {
    if (!this.made || this.saving) return;
    const { film, place, save } = this.made;
    this.saving = true;
    const captions = hasCaptions(film);
    try {
      const saved = await save();
      const captionsLeft = captions && !saved.captions;
      this.stopping = null;
      if (!captionsLeft) this.made = null;
      this.set({
        kind: 'done',
        name: saved.name,
        capped: film.capped,
        ...(film.limit === undefined ? {} : { limit: film.limit }),
        sound: film.sound,
        captions,
        ...(captionsLeft ? { captionsLeft } : {}),
      });
    } catch (e) {
      if (place) {
        if (coded(e, 'locked')) {
          const inUse = words.t('export.inUse', { name: film.name });
          return this.set({ kind: 'unsaved', name: film.name, captions, words: inUse });
        }
        // It can't be put there now, and can't be put anywhere else.
        void quietly(place.discard());
        this.stopping = null;
        this.made = null;
        return this.set({ kind: 'failed', words: notWritten(e) });
      }
      // The film is kept either way, so Save it tries the same film again.
      if (backedOut(e)) this.set({ kind: 'unsaved', name: film.name, captions });
      else this.set({ kind: 'unsaved', name: film.name, captions, words: SAVE_WORDS });
    } finally {
      this.saving = false;
    }
  }

  /**
   * Forgets the last film, and takes away one that never got to its place. Only once, and never one
   * the export took away itself: another film may have its name by then (S1's review).
   */
  private letGo(): void {
    const place = this.state.kind === 'unsaved' ? this.made?.place : null;
    this.made = null;
    if (place) void quietly(place.discard());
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
