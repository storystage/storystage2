/**
 * What an Alice file brings that needs a licence (decision 0095): its own sounds, the models a
 * learner added to Alice, and the pictures on its billboards and shapes. The import gives each of them "not sure", so the film is
 * complete before anybody answers; `withAnswers` changes them all at once, before it opens.
 * Models from Alice's own gallery have Alice's licence, which nobody is asked about.
 */
import type { BroughtModel } from '@storystage/a3p-import';
import type { LicenceAnswers } from '@storystage/backstage';
import { LICENCE_PROBLEMS, withModelLicence } from '@storystage/backstage-import/worker-client';
import {
  licensedPicture,
  PICTURE_LICENCE_PROBLEMS,
  SOUND_LICENCE_PROBLEMS,
  usedPictures,
  withPictureChanged,
  withSoundLicence,
  type Production,
} from '@storystage/production';
import { answersOf, fieldsOf, NO_LICENCE, type LicenceFields } from '../sound/SoundLicence.tsx';
import { words } from '../strings.ts';

/** One sound or model to ask about, or all the pictures together. */
export interface AliceAsk {
  readonly kind: 'model' | 'sound' | 'picture';
  /**
   * Its ids in the film: a model's Backstage id, or a clip for each part of the sound the world
   * plays, since they all come from one file. All of the film's pictures are one: a world can have
   * 50, and each can be answered by itself later (S1, 30 Dec 2026).
   */
  readonly ids: readonly string[];
  readonly name: string;
  /** Who Alice says made it, often a pupil's own name: shown, and used only if they choose it. */
  readonly maker?: string;
}

/**
 * The film's sounds, each file once: a world can play many parts of one, each a clip of its own.
 * `files` are the film's (`ProductionFiles.sounds`), where the parts of a file share its bytes.
 */
export function soundsOf(
  p: Production,
  files: ReadonlyMap<string, Uint8Array>,
): readonly AliceAsk[] {
  const byFile = new Map<unknown, { kind: 'sound'; ids: string[]; name: string }>();
  for (const clip of p.manifest.sounds ?? []) {
    const file = files.get(`sounds/${clip.file}`) ?? clip.id;
    const same = byFile.get(file);
    if (same) same.ids.push(clip.id);
    else byFile.set(file, { kind: 'sound', ids: [clip.id], name: clip.label });
  }
  return [...byFile.values()];
}

/** Tells one file from another by what's in it, whatever it's called. `null` if it can't be read. */
export async function fileMark(file: Blob): Promise<string | null> {
  try {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return new Uint8Array(hash).join(' ');
  } catch {
    return null;
  }
}

/** The one question for all of the film's pictures, or none. A picture has no name of its own. */
function picturesOf(p: Production): readonly AliceAsk[] {
  const ids = usedPictures(p).map((c) => c.id);
  return ids.length === 0
    ? []
    : [{ kind: 'picture', ids, name: words.plural('alice.ask.pictures', ids.length) }];
}

/** What to ask about in a film an Alice file made: the learner's own models, its sounds, pictures. */
export function asksOf(
  p: Production,
  models: readonly BroughtModel[],
  files: ReadonlyMap<string, Uint8Array>,
): readonly AliceAsk[] {
  return [
    // First, so it's open as the window comes: it says to ask an adult if one shows a person.
    ...picturesOf(p),
    ...models
      .filter((m) => m.origin === 'own')
      .map(({ id, name, maker }): AliceAsk => ({
        kind: 'model',
        ids: [id],
        name,
        ...(maker ? { maker } : {}),
      })),
    ...soundsOf(p, files),
  ];
}

/**
 * The film's own models, to change where they came from later (**Where the models came from…** in
 * the Film menu): those that came in with it. Not Alice's gallery's, whose licence isn't anybody's
 * to change, nor the class's (`classIds`), which was answered when it was imported.
 */
export function filmModelAsks(
  p: Production,
  classIds: ReadonlySet<string>,
): { readonly asks: readonly AliceAsk[]; readonly fields: readonly LicenceFields[] } {
  const own = p.manifest.models
    .map((m) => m.item)
    .filter(
      (item) =>
        item.origin === 'imported' && item.licence !== 'alice-gallery' && !classIds.has(item.id),
    );
  return {
    asks: own.map((item) => ({ kind: 'model', ids: [item.id], name: item.displayName })),
    fields: own.map(fieldsOf),
  };
}

const sameFields = (a: LicenceFields | undefined, b: LicenceFields | undefined) =>
  a?.choice === b?.choice &&
  a?.version === b?.version &&
  a?.source === b?.source &&
  a?.maker === b?.maker;

function withPictureAnswer(p: Production, id: string, answers: LicenceAnswers) {
  const picture = p.manifest.pictures!.find((c) => c.id === id)!;
  const made = licensedPicture(picture, answers);
  return made.ok
    ? { ok: true as const, production: withPictureChanged(p, id, () => made.picture) }
    : made;
}

const PROBLEMS = {
  sound: SOUND_LICENCE_PROBLEMS,
  model: LICENCE_PROBLEMS,
  picture: PICTURE_LICENCE_PROBLEMS,
} as const;

/** What to say where nothing's chosen. */
const choose = ({ kind, ids }: AliceAsk) =>
  words.t(
    kind === 'sound'
      ? 'sound.licence.choose'
      : kind === 'model'
        ? 'alice.ask.chooseModel'
        : ids.length > 1
          ? 'alice.ask.choosePictures'
          : 'billboard.licence.choose',
  );

function withAnswer(p: Production, ask: AliceAsk, answers: LicenceAnswers) {
  let production = p;
  for (const id of ask.ids) {
    const made =
      ask.kind === 'sound'
        ? withSoundLicence(production, id, answers)
        : ask.kind === 'picture'
          ? withPictureAnswer(production, id, answers)
          : withModelLicence(production, id as Parameters<typeof withModelLicence>[1], answers);
    if (!made.ok) return made;
    production = made.production;
  }
  return { ok: true as const, production };
}

/**
 * The film with every answer in it, or the first thing that still needs one and what it needs, in
 * plain words. `fields` holds the answers in the order of `asks`. Where `before` is given, an answer
 * that hasn't changed from it is left as it is: its maker is only in its credit, so can't be asked for.
 */
export function withAnswers(
  p: Production,
  asks: readonly AliceAsk[],
  fields: readonly LicenceFields[],
  before: readonly LicenceFields[] = [],
):
  | { readonly ok: true; readonly production: Production }
  | { readonly ok: false; readonly at: number; readonly problems: readonly string[] } {
  let production = p;
  for (const [at, ask] of asks.entries()) {
    if (before[at] && sameFields(before[at], fields[at])) continue;
    const answers = answersOf(fields[at] ?? NO_LICENCE);
    if (!answers) return { ok: false, at, problems: [choose(ask)] };
    const made = withAnswer(production, ask, answers);
    if (!made.ok)
      return { ok: false, at, problems: made.problems.map((q) => PROBLEMS[ask.kind][q]) };
    production = made.production;
  }
  return { ok: true, production };
}
