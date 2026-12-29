/**
 * Keeping a version of a film whose record can't be read (issue 1496; spec 05 section 6.2): the
 * version is saved as a new film, then the damaged film's original, and only then does the damaged
 * film go to the bin. StoryStage never mends one. If a step fails, the damaged film is still where
 * it was, and `keep` goes on from that step, so trying again never makes a second film.
 */
import { UNREAD_ORIGINAL, type PupilFolder, type UnreadProduction } from '@storystage/host';
import { ProductionSaver, type OpenedFromFolder } from '@storystage/production';

/** A version that opened, and that can be changed. */
export type OpenedVersion = Extract<
  OpenedFromFolder,
  { status: 'ok' | 'migrated' | 'readOnly' }
> & {
  readonly status: 'ok' | 'migrated';
};

export type KeepOutcome =
  | { readonly kind: 'done' }
  /** Nothing was made. `message` is S4's, or `null` when there's no room, which has its own words. */
  | { readonly kind: 'notSaved'; readonly message: string | null }
  /** The new film is saved, and the damaged one is still in My films. */
  | { readonly kind: 'notBinned' };

const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;

export class KeepVersion {
  readonly saver: ProductionSaver;
  private readonly folder: PupilFolder;
  private readonly film: UnreadProduction;
  private readonly version: OpenedVersion;
  private originalKept = false;
  private running: Promise<KeepOutcome> | null = null;

  constructor(folder: PupilFolder, film: UnreadProduction, version: OpenedVersion) {
    this.folder = folder;
    this.film = film;
    this.version = version;
    this.saver = new ProductionSaver(folder, {
      key: null,
      ...(version.soundNames ? { soundNames: version.soundNames } : {}),
    });
  }

  /** Does what's left to do. Pressed again while it's running, it's the same run. */
  keep(): Promise<KeepOutcome> {
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<KeepOutcome> {
    if (this.saver.key === null) {
      const { production, files } = this.version;
      const saved = await this.saver.save(production, files, 'asked');
      if (!saved.ok)
        return {
          kind: 'notSaved',
          message: saved.problem.code === 'full' ? null : saved.problem.message,
        };
    }
    try {
      if (!this.originalKept) {
        const original = await this.original();
        if (original) await this.folder.keepOriginal(this.saver.key!, original);
        this.originalKept = true;
      }
      await this.folder.remove(this.film.key);
    } catch (error) {
      // Gone already is as good as moved.
      if (!this.originalKept || codeOf(error) !== 'not_found') return { kind: 'notBinned' };
    }
    return { kind: 'done' };
  }

  /** The film's own original comes before the one made by bringing this version up to date. */
  private original(): Promise<Uint8Array | null> | Uint8Array | null {
    return this.film.original
      ? this.folder.readUnread(this.film.key, UNREAD_ORIGINAL)
      : this.version.original;
  }
}
