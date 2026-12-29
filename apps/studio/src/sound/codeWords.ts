/**
 * The film's sounds as the code editors word them (decision 0076, workplan 7.17; `14-editors.md`
 * section 3a): a block's sound is chosen from them by label and written as its id. Read each time
 * they're asked for, so a sound imported while a method is open is offered too, without the editor
 * being made again.
 *
 * The sound shelf's sounds the film uses, in a music cue or a block, are offered after the film's
 * own, by the shelf's names; the rest are found through From the shelf… (`pickReference`, which
 * the Code editor adds while the shelf has sounds).
 *
 * A block on a joint ("penguin's head turn left"; spec 02 section 5) chooses from the joints of
 * the object it's on, as the Pose panel lists them (`poseJoints`): `jointsOf` and `jointWord`.
 */
import { walkProgram, type NodeId } from '@storystage/ast';
import type { BackstageItem, ShelfSound } from '@storystage/backstage';
import type { BackstageId } from '@storystage/story-api';
import { SOUND_LINES, type Production } from '@storystage/production';
import { musicOf } from '@storystage/sound';
import { referenceTypeAt, splitWords, type CascadeOptions } from '@storystage/story-api/editing';
import { poseJoints, type PoseJoint } from '../production/pose.ts';

/**
 * What the editors and the shared cascade are given: the film's sounds, the shelf's picker, its
 * objects' joints and, from the Code editor, the moves' pictures (`movePictures.ts`).
 */
export type SoundWords = Pick<
  CascadeOptions,
  'references' | 'referenceWord' | 'pickReference' | 'jointsOf' | 'jointWord' | 'pictureOf'
>;

/** The open film, and Backstage's sound shelf (empty until it opens). */
export interface SoundFilm {
  readonly production: Production;
  readonly shelf: readonly ShelfSound[];
  /** A model's Backstage record, for its joints (`ModelSourceHandle.item`). */
  readonly item?: (id: BackstageId) => BackstageItem | undefined;
}

/** The joints of the scene object `field` declares, or none if it's no object or has none. */
function objectJoints(film: SoundFilm, field: NodeId): PoseJoint[] {
  const { production: p, item } = film;
  const type = p.program.types.find((t) => t.fields.some((f) => f.id === field));
  const name = type?.fields.find((f) => f.id === field)?.name;
  const scene = type && p.scenes.find((s) => type.methods.some((m) => m.id === s.method));
  const object = scene?.setup.objects.find((o) => o.id === name);
  if (!object || typeof object.model !== 'string' || !item) return [];
  return poseJoints(object.class, item(object.model)?.joints);
}

/** The shelf's sounds `p` uses, in a cue of any scene's music or background sounds, or a value in its code, in shelf order. */
export function shelfSoundsUsed(p: Production, shelf: readonly ShelfSound[]): ShelfSound[] {
  if (shelf.length === 0) return [];
  const used = new Set(
    p.scenes.flatMap((s) =>
      SOUND_LINES.flatMap((line) => musicOf(p, s.id, line).map((c) => c.sound)),
    ),
  );
  walkProgram(p.program, (n) => {
    if (n.kind === 'text' && referenceTypeAt(p.program, n.id) === 'Audio') used.add(n.value);
  });
  return shelf.filter((s) => used.has(s.id));
}

/** The words for the sounds `film` gives when asked. */
export function soundWords(film: () => SoundFilm): SoundWords {
  return {
    references: (type) => {
      if (type !== 'Audio') return [];
      const { production, shelf } = film();
      return [
        ...(production.manifest.sounds ?? []).map((c) => ({ value: c.id, words: c.label })),
        ...shelfSoundsUsed(production, shelf).map((s) => ({ value: s.id, words: s.displayName })),
      ];
    },
    referenceWord: (type, value) => {
      if (type !== 'Audio') return undefined;
      const { production, shelf } = film();
      return (
        production.manifest.sounds?.find((c) => c.id === value)?.label ??
        shelf.find((s) => s.id === value)?.displayName
      );
    },
    jointsOf: (field) => objectJoints(film(), field).map((j) => ({ id: j.id, words: j.word })),
    // A joint's words don't depend on the object, so any of the film's objects that has it says.
    jointWord: (joint) => {
      const f = film();
      for (const type of f.production.program.types)
        for (const field of type.fields) {
          const found = objectJoints(f, field.id).find((j) => j.id === joint);
          if (found) return found.word;
        }
      return splitWords(joint);
    },
  };
}

/**
 * `soundWords` for the film as given since, by `show`: the Code editor gives its editors `words`
 * once, and shows them the film and the shelf as they change.
 */
export function shownSoundWords(start: SoundFilm): {
  readonly words: SoundWords;
  show(film: SoundFilm): void;
} {
  let film = start;
  return {
    words: soundWords(() => film),
    show: (next) => {
      film = next;
    },
  };
}
