/**
 * The film's sounds as the code editors word them (decision 0076, workplan 7.17; `14-editors.md`
 * section 3a): a block's sound is chosen from them by label and written as its id. Read each time
 * they're asked for, so a sound imported while a method is open is offered too, without the editor
 * being made again.
 *
 * The sound shelf's sounds the film uses, in a music cue or a block, are offered after the film's
 * own, by the shelf's names; the rest are found through From the shelf… (`pickReference`, which
 * the Code editor adds while the shelf has sounds).
 */
import { walkProgram } from '@storystage/ast';
import type { ShelfSound } from '@storystage/backstage';
import type { Production } from '@storystage/production';
import { musicOf } from '@storystage/sound';
import { referenceTypeAt, type CascadeOptions } from '@storystage/story-api/editing';

/** What the editors and the shared cascade are given: the film's sounds, and the shelf's picker. */
export type SoundWords = Pick<CascadeOptions, 'references' | 'referenceWord' | 'pickReference'>;

/** The open film, and Backstage's sound shelf (empty until it opens). */
export interface SoundFilm {
  readonly production: Production;
  readonly shelf: readonly ShelfSound[];
}

/** The shelf's sounds `p` uses, in a music cue of any scene or a value in its code, in shelf order. */
export function shelfSoundsUsed(p: Production, shelf: readonly ShelfSound[]): ShelfSound[] {
  if (shelf.length === 0) return [];
  const used = new Set(p.scenes.flatMap((s) => musicOf(p, s.id).map((c) => c.sound)));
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
