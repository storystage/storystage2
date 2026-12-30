/**
 * Where somebody had got to in a film, as it may be saved on the device (workplan 27.2, decision
 * 0099; spec 22, section 3). `whatMayBeSaved` judges the film's variables, from its program; this
 * makes the file's `Progress` from the ones it allows, and reads one back only for the same film.
 * The host keeps the file, and holds that it has no typed words, whatever this gives it.
 */
import {
  serializeProgram,
  walkProgram,
  type FilmValue,
  type FilmValues,
  type NodeId,
} from '@storystage/ast';
import type { Progress } from '@storystage/host';
import type { Production, SceneId } from '@storystage/production';
import { whatMayBeSaved, WORDS_ORDER, type MaySave } from '@storystage/story-api/may-save';

export interface PlaceInFilm {
  readonly scene: SceneId;
  /** Only what was saved: the film's other variables start at their first values. */
  readonly variables: FilmValues;
}

export interface FilmPlaces {
  /** The place to save as `scene` begins, with what the variables hold then. Null: no such scene. */
  place(scene: SceneId, variables: FilmValues): Progress | null;
  /** Where to carry on from, or `'changed'`: the film is different now, or the place doesn't fit. */
  read(progress: Progress): PlaceInFilm | 'changed';
}

type Film = Pick<Production, 'manifest' | 'program' | 'scenes'>;

/** The film's scenes in its running order, each with its script method. */
function played({ manifest, scenes }: Film) {
  const methods = new Map(scenes.map(({ id, method }) => [id, method]));
  return manifest.runningOrder.map(({ scene }) => ({ id: scene, method: methods.get(scene) }));
}

/**
 * The film's fingerprint: 32 hex digits of a SHA-256 of its scenes in running order, its whole
 * program, words included, and how the places of words are counted. No date and no version, so the
 * same film has the same one after an update to StoryStage: opening an older film gives its program
 * the newest `schemaVersion`, even when nothing else about it changes.
 */
async function fingerprint(production: Film): Promise<string> {
  const film = JSON.stringify([
    WORDS_ORDER,
    played(production).map(({ id, method }) => [id, method]),
    serializeProgram({ ...production.program, schemaVersion: '' }),
  ]);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(film));
  return Array.from(new Uint8Array(digest).subarray(0, 16), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/** Whether a number, or yes or no, is what a variable of this type holds. */
function fits(type: string, value: unknown): value is number | boolean {
  if (type === 'Boolean') return typeof value === 'boolean';
  if (type === 'WholeNumber') return Number.isSafeInteger(value);
  return type === 'Number' && Number.isFinite(value);
}

/** Looks at the film once: make another if it's changed. */
export async function filmPlaces(production: Film): Promise<FilmPlaces> {
  const { program } = production;
  const scenes = played(production);
  const film = await fingerprint(production);
  const typeOf = new Map<NodeId, NodeId>();
  walkProgram(program, (node) => {
    if (node.kind === 'type') for (const { id } of node.methods) typeOf.set(id, node.id);
  });
  const typed = scenes.flatMap(({ id, method }) => {
    const type = method && typeOf.get(method);
    return method && type ? [{ scene: id as string, type, method }] : [];
  });
  // A scene the check wasn't told of could be one that comes back, so then nothing is saved.
  const may: ReadonlyMap<NodeId, MaySave> =
    typed.length === scenes.length ? whatMayBeSaved(program, typed) : new Map();
  const kinds = new Map(
    (program.variables ?? []).map(({ id, type }) => [id, type.kind === 'story' ? type.name : '']),
  );
  /** The words a variable's place is among, `null` if it's saved as itself, or else not saved. */
  const saved = (id: NodeId): readonly string[] | null | undefined => {
    const verdict = may.get(id);
    if (!verdict?.saved) return undefined;
    if (verdict.words) return verdict.words;
    return kinds.get(id) === 'Text' ? undefined : null;
  };

  return {
    place(scene, variables) {
      const at = scenes.findIndex(({ id }) => id === scene);
      if (at === -1) return null;
      const values: Record<string, number | boolean> = {};
      const places: Record<string, number> = {};
      for (const [id, kind] of kinds) {
        const words = saved(id);
        // `hasOwn`, as an id such as "constructor" is a good one.
        if (words === undefined || !Object.hasOwn(variables, id)) continue;
        const value = variables[id];
        if (words === null) {
          if (fits(kind, value)) values[id] = value;
        } else {
          const word = words.indexOf(value as string);
          if (word !== -1) places[id] = word;
        }
      }
      return { film, scene: at, values, places };
    },

    read(progress) {
      const scene = scenes[progress.scene];
      if (progress.film !== film || !scene) return 'changed';
      const variables: Record<NodeId, FilmValue> = {};
      // The file could have been changed by hand, so each has to be one this film would save.
      for (const [name, value] of Object.entries(progress.values)) {
        const id = name as NodeId;
        if (saved(id) !== null || !fits(kinds.get(id)!, value)) return 'changed';
        variables[id] = value;
      }
      for (const [name, place] of Object.entries(progress.places)) {
        const id = name as NodeId;
        const word = saved(id)?.[place];
        if (word === undefined) return 'changed';
        variables[id] = word;
      }
      return { scene: scene.id, variables };
    },
  };
}
