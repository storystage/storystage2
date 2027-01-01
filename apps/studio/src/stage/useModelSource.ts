/**
 * The one model source the App passes to every stage (S2, S3, S4, S5): the shipped Backstage,
 * then the open film's packed models, then the class Backstage on this device (spec 17;
 * decisions 0049, 0066). The shipped one answers first, so nothing can stand in for a shipped
 * model. The film's copy comes before the class's: an id is never reused, and the film's is in
 * memory already.
 *
 * A film is untrusted, so its packed models are checked in the import worker before any reaches
 * the stage (spec 03 section 1.3; `checkFilmInWorker`), when a stage first prepares models. Only those that pass are shown; the others
 * show as outlines, and `refused` says which and why, in plain words.
 *
 * The source asks each Backstage in turn at every `find`, so a model the class view learns of
 * later (one imported in Settings while the tab stays mounted) is found too. Its identity never
 * changes, so a stage made with it keeps working as Backstages open and films change. Until the
 * shipped Backstage opens, or if it can't, scenes show stand-ins for its models.
 *
 * The shipped Backstage's sound shelf (manifest 2.5.0) is listed here too. A shelf sound's file is
 * fetched when it's played, and the most recently played are kept, up to `SHELF_KEPT_BYTES`: the
 * shelf is about 200 MB and a piece of music up to about 15 MB, and a learner trying piece after
 * piece in the shelf dialog mustn't fill a 4 GB Chromebook (S4's review).
 */
import {
  filmBackstage,
  openBackstage,
  openClassBackstage,
  type Backstage,
  type BackstageItem,
  type ClassBackstageView,
  type Facing,
  type DisposableBackstage,
  type CreditSection,
  type ShelfSound,
  type SoundCreditSection,
} from '@storystage/backstage';
import {
  checkFilmInWorker,
  type FilmCheckResult,
  type ImportWorker,
} from '@storystage/backstage-import/worker-client';
import type { HostInterface } from '@storystage/host';
import type { Production, ProductionFiles } from '@storystage/production';
import type { ModelSource } from '@storystage/stage/babylon';
import type { BackstageId } from '@storystage/story-api';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FilmPictures } from '../picture/filmPictures.ts';
import { startImportWorker } from '../settings/importWorker.ts';

export type RefusedModel = FilmCheckResult['refused'][number];

export interface ModelSourceHandle {
  /** For every stage: it answers from what's open now. */
  readonly source: ModelSource;
  /** Reads these class models from the device before a stage loads them. */
  prepare(ids: readonly string[]): Promise<void>;
  /** A model's Backstage record, from the same Backstages in the same order: for credits and licences. */
  item(id: BackstageId): BackstageItem | undefined;
  /** The film's packed models that didn't pass the check, so show as outlines. */
  readonly refused: readonly RefusedModel[];
  /**
   * Backstage's catalogue to add from (07-ux 7.1): the shipped Backstage's items, then the class
   * Backstage's on this device, each once. Empty until they open; a new list when one does.
   */
  readonly catalogue: readonly BackstageItem[];
  /** An item's thumbnail picture, as a URL, or `null`. A class model's is `null` until it's read. */
  thumbnail(id: BackstageId): string | null;
  /**
   * Reads a class model's thumbnail, and not the model, for its card in Backstage: its URL, or
   * `null` if there's none.
   */
  readThumbnail?(id: BackstageId): Promise<string | null>;
  /**
   * An item's own sketch for the Storyboard (WP10.9), as a URL, or `null`: from `facing`, in
   * `pose` or standing. A class model's is `null` until it's prepared.
   */
  sketch(id: BackstageId, facing: Facing, pose: string | null): string | null;
  /** The shipped Backstage's sound shelf (spec 17 section 2b). Empty until it opens. */
  readonly shelf: readonly ShelfSound[];
  /**
   * A shelf sound's file, fetched the first time and kept, or `null` if the shelf hasn't got it
   * or it can't be read: it plays as silence (rule 2).
   */
  shelfBytes(id: string): Promise<Uint8Array | null>;
  /**
   * The shipped Backstage's credits, for Settings › About StoryStage (spec 17 section 3a, rule 7):
   * every model's, then every shelf sound's. Empty until it opens; a class's models aren't in it.
   */
  readonly credits: ShippedCredits;
  /**
   * The shipped Backstage or the class's is still opening, so a film's models may not be found
   * yet: the credits wait for both (WP11.8). Over once each is open, or can't be.
   */
  readonly opening?: boolean;
}

/**
 * The models and pictures of the film that was open, for as long as they're held
 * (`AppModelSource.hold`).
 */
export interface HeldModels extends Pick<ModelSourceHandle, 'item' | 'prepare'> {
  /** `picture` can be left out of a stage's source, and then every picture is, with no word said. */
  readonly source: ModelSource & Required<Pick<ModelSource, 'picture'>>;
  /** Lets them go: with another film open by now, its own models leave memory. */
  release(): void;
}

/** The App's own handle, which can also be told that the class's models have changed. */
export interface AppModelSource extends ModelSourceHandle {
  /**
   * Holds the open film's models and pictures until `release`, whatever is opened meanwhile. An
   * export loads each scene as it comes to it, minutes after it began, and goes on when another
   * film is opened.
   */
  hold(): HeldModels;
  /**
   * Lists the class's models again, as Settings closes: one imported joins the catalogue, and one
   * moved to the bin leaves it. A film open now still finds a model it uses.
   */
  relistClass(): Promise<void>;
}

/** Every shipped model's credit by section, then every shelf sound's by kind. */
export interface ShippedCredits {
  readonly models: readonly CreditSection[];
  readonly sounds: readonly SoundCreditSection[];
  /** Carnegie Mellon's Alice models are among them, so About credits them as a whole (0096). */
  readonly alice?: boolean;
  /** The models used with their maker's permission, which have no open licence to link to. */
  readonly permitted?: ReadonlySet<string>;
}

const NO_CREDITS: ShippedCredits = { models: [], sounds: [] };

/** How much of the shelf's files is kept in memory, the most recently played first. */
export const SHELF_KEPT_BYTES = 32 * 1024 * 1024;

export interface ModelSourceOptions {
  /**
   * The open film's pictures, for its billboards: those it came with, and those added since. The same
   * object for as long as the App is open.
   */
  readonly pictures?: FilmPictures;
  /** For tests: how the shipped Backstage's `backstage.json` is fetched. */
  readonly fetch?: typeof globalThis.fetch;
  /** For tests: how many bytes of shelf files are kept (`SHELF_KEPT_BYTES`). */
  readonly shelfKept?: number;
  /** For tests: the import worker that checks a film's packed models. */
  readonly startWorker?: () => ImportWorker;
}

const NOTHING_REFUSED: readonly RefusedModel[] = [];
const NO_ITEMS: readonly BackstageItem[] = [];
const NO_SOUNDS: readonly ShelfSound[] = [];

/**
 * Whether two lists hold the same models. A new licence for one of them isn't a new model, so what
 * was checked stays, and nothing on the stage goes.
 */
const sameModels = (a: Production['manifest']['models'], b: typeof a) =>
  a === b ||
  (a.length === b.length &&
    a.every((m, i) => m.folder === b[i]!.folder && m.item.id === b[i]!.item.id));

/** A film's packed models, checked, for as long as it's open or held. */
interface OpenFilm {
  readonly models: Production['manifest']['models'];
  readonly packed: ProductionFiles['models'];
  ready: Promise<void>;
  made: DisposableBackstage | null;
  /** It's the film that's open. */
  live: boolean;
  /** How many exports hold it. */
  holds: number;
}

/** Its models leave memory once it's neither open nor held. */
const letGo = (film: OpenFilm) => {
  if (!film.live && film.holds === 0) film.made?.dispose();
};

export function useModelSource(
  host: HostInterface,
  production: Production,
  files: ProductionFiles,
  options: ModelSourceOptions = {},
): AppModelSource {
  const {
    fetch,
    startWorker = startImportWorker,
    shelfKept = SHELF_KEPT_BYTES,
    pictures,
  } = options;
  const shipped = useRef<Backstage | null>(null);
  const film = useRef<Backstage | null>(null);
  const classView = useRef<ClassBackstageView | null>(null);
  /** The class's Backstage once it opens, or `null` if it can't. */
  const classOpened = useRef<Promise<ClassBackstageView | null>>(Promise.resolve(null));
  const [refused, setRefused] = useState<readonly RefusedModel[]>(NOTHING_REFUSED);
  // Listed again whenever a Backstage opens, or the class's models may have changed.
  const [catalogue, setCatalogue] = useState<readonly BackstageItem[]>(NO_ITEMS);
  const [shelf, setShelf] = useState<readonly ShelfSound[]>(NO_SOUNDS);
  const [credits, setCredits] = useState<ShippedCredits>(NO_CREDITS);
  const [shippedOpening, setShippedOpening] = useState(() => host.backstageFolder !== '');
  const [classOpening, setClassOpening] = useState(() => {
    try {
      return Boolean(host.classes.backstage());
    } catch {
      return false; // No class open on this device.
    }
  });
  const opening = shippedOpening || classOpening;
  // Shelf sounds' files, in the order they were last asked for: `size` once read.
  const shelfFiles = useRef(
    new Map<string, { readonly read: Promise<Uint8Array | null>; size: number }>(),
  );
  const listCatalogue = useCallback(() => {
    const seen = new Set<string>();
    const items: BackstageItem[] = [];
    for (const b of [shipped.current, classView.current?.backstage])
      for (const item of b?.items ?? [])
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
    // The same models: the same list, so nothing is drawn again for it.
    setCatalogue((was) =>
      was.length === items.length && was.every((item, i) => item === items[i]) ? was : items,
    );
  }, []);

  useEffect(() => {
    let live = true;
    if (host.backstageFolder === '') return;
    openBackstage(host.backstageFolder, fetch ? { fetch } : {}).then(
      (b) => {
        if (!live) return;
        shipped.current = b;
        listCatalogue();
        setShelf(b.sounds.length > 0 ? b.sounds : NO_SOUNDS);
        const permitted = b.items.filter((i) => i.licence === 'permission');
        setCredits({
          models: b.credits(),
          sounds: b.soundCredits(),
          ...(permitted.length > 0 && {
            permitted: new Set(permitted.map((i) => i.id)),
            alice: permitted.some((i) => i.alice),
          }),
        });
        setShippedOpening(false);
      },
      // Missing or damaged: stand-ins show, and the rough cut still plays.
      () => {
        if (live) setShippedOpening(false);
      },
    );
    return () => {
      live = false;
    };
  }, [host, fetch, listCatalogue]);

  useEffect(() => {
    let live = true;
    let view: ClassBackstageView | null = null;
    let store;
    try {
      store = host.classes.backstage();
    } catch {
      return; // No class open on this device.
    }
    classOpened.current = openClassBackstage(store).then(
      (v) => {
        if (!live) {
          v.dispose();
          return null;
        }
        view = v;
        classView.current = v;
        listCatalogue();
        setClassOpening(false);
        return v;
      },
      () => {
        if (live) setClassOpening(false);
        return null;
      },
    );
    return () => {
      live = false;
      if (classView.current === view) classView.current = null;
      view?.dispose();
    };
  }, [host, listCatalogue]);

  // The film's packed models, checked first, but only once a stage needs models (S5's review of
  // #317): a lesson that never opens the Screening room never pays for the check. A new film, or
  // new packed models, checks again; the last film's URLs go (S5: on `studio.open`).
  const models = production.manifest.models;
  const packed = files.models;
  const filmFor = useRef<OpenFilm | null>(null);
  const latest = useRef({ models, packed, startWorker });
  useEffect(() => {
    latest.current = { models, packed, startWorker };
    // Another film: its models are checked when a stage next asks.
    const was = filmFor.current;
    if (was && (!sameModels(was.models, models) || was.packed !== packed)) {
      was.live = false;
      letGo(was);
      filmFor.current = null;
      film.current = null;
    }
  }, [models, packed, startWorker]);
  useEffect(
    () => () => {
      const was = filmFor.current;
      if (was) {
        was.live = false;
        letGo(was);
      }
    },
    [],
  );
  /** Checks the open film's packed models once, and gives their Backstage to the source. */
  const checkFilm = useCallback((): OpenFilm => {
    const now = latest.current;
    const was = filmFor.current;
    if (was && sameModels(was.models, now.models) && was.packed === now.packed) return was;
    const entry: OpenFilm = {
      models: now.models,
      packed: now.packed,
      made: null,
      live: true,
      holds: 0,
      ready: Promise.resolve(),
    };
    entry.ready = (
      now.models.length === 0
        ? Promise.resolve<FilmCheckResult>({ checked: [], refused: [] })
        : checkFilmInWorker(now.startWorker, now.models, now.packed)
    ).then((result) => {
      if (!entry.live && entry.holds === 0) return;
      entry.made = filmBackstage(now.models, now.packed, { checked: result.checked });
      // Another film is open by now, and this one's are only held.
      if (!entry.live) return;
      film.current = entry.made.backstage;
      setRefused(result.refused.length === 0 ? NOTHING_REFUSED : result.refused);
    });
    filmFor.current = entry;
    return entry;
  }, []);

  const handle = useMemo(
    () => ({
      source: {
        find: (id: Parameters<ModelSource['find']>[0]) =>
          shipped.current?.find(id) ??
          film.current?.find(id) ??
          classView.current?.backstage.find(id) ??
          null,
        // Among all that are kept, not only those on the film now: an export goes on with the film
        // as it was, while somebody takes one off (S5).
        picture: (id: string) => pictures?.byId(id) ?? null,
      },
      item: (id: BackstageId) =>
        shipped.current?.item(id) ??
        film.current?.item(id) ??
        classView.current?.backstage.item(id),
      thumbnail: (id: BackstageId) =>
        shipped.current?.thumbnail(id) ?? classView.current?.backstage.thumbnail(id) ?? null,
      readThumbnail: async (id: BackstageId) => (await classView.current?.picture(id)) ?? null,
      sketch: (id: BackstageId, facing: Facing, pose: string | null) =>
        shipped.current?.sketch(id, facing, pose) ??
        film.current?.sketch(id, facing, pose) ??
        classView.current?.backstage.sketch(id, facing, pose) ??
        null,
      prepare: async (ids: readonly string[]) => {
        await checkFilm().ready;
        await classView.current?.prepare(ids);
      },
      hold: (): HeldModels => {
        const held = checkFilm();
        held.holds++;
        // Their bytes: `pictures` is the App's one object, and is the next film's once that opens.
        let kept = pictures?.copy() ?? null;
        let over = false;
        return {
          source: {
            find: (id: Parameters<ModelSource['find']>[0]) =>
              shipped.current?.find(id) ??
              held.made?.backstage.find(id) ??
              classView.current?.backstage.find(id) ??
              null,
            picture: (id: string) => kept?.byId(id) ?? null,
          },
          item: (id: BackstageId) =>
            shipped.current?.item(id) ??
            held.made?.backstage.item(id) ??
            classView.current?.backstage.item(id),
          prepare: async (ids: readonly string[]) => {
            await held.ready;
            await classView.current?.prepare(ids);
          },
          release: () => {
            if (over) return;
            over = true;
            kept = null;
            held.holds--;
            letGo(held);
          },
        };
      },
      relistClass: async () => {
        const view = await classOpened.current;
        await view?.relist();
        // Unless the App has closed, or opened another, meanwhile.
        if (view && view === classView.current) listCatalogue();
      },
      shelfBytes: (id: string): Promise<Uint8Array | null> => {
        const files = shelfFiles.current;
        const kept = files.get(id);
        if (kept) {
          // The most recently asked for goes last, so it's the last to go.
          files.delete(id);
          files.set(id, kept);
          return kept.read;
        }
        const file = shipped.current?.sound(id);
        if (!file) return Promise.resolve(null);
        const entry = {
          size: 0,
          read: (fetch ?? globalThis.fetch)(file.url)
            .then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null))
            .catch(() => null)
            .then((bytes) => {
              // One that couldn't be read is asked for again next time.
              if (bytes === null) {
                if (files.get(id) === entry) files.delete(id);
                return null;
              }
              entry.size = bytes.length;
              // Over the cap, the least recently asked for go, never this one.
              let total = 0;
              for (const f of files.values()) total += f.size;
              for (const [other, f] of files) {
                if (total <= shelfKept) break;
                if (other === id || f.size === 0) continue;
                files.delete(other);
                total -= f.size;
              }
              return bytes;
            }),
        };
        files.set(id, entry);
        return entry.read;
      },
    }),
    [checkFilm, fetch, listCatalogue, pictures, shelfKept],
  );
  return useMemo(
    () => ({ ...handle, refused, catalogue, shelf, credits, opening }),
    [handle, refused, catalogue, shelf, credits, opening],
  );
}
