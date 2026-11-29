/**
 * A block's sound (decision 0076, workplan 7.17; `14-editors.md` section 3a): a `playAudio`
 * block's sound is chosen from the film's sounds by label ("Splash") and written as the text a
 * music cue's `sound` holds (`sn1`, or a shelf sound's Backstage id). The studio gives each
 * workspace the film's sounds; the sound block's ▾ offers them, read again each time it opens, so
 * a sound imported while the method is open is there too.
 *
 * When the studio can open the sound shelf (`pickReference`), the ▾ ends with **From the shelf…**
 * (the owner's choice of 29 Nov 2026): choosing it opens the shelf dialog, and the sound chosen
 * there becomes the block's, one step as any choice is. Cancel changes nothing.
 */
import type * as Blockly from 'blockly/core';
import { word, type CascadeOptions } from '@storystage/story-api/editing';

/** The film's sounds and their words, and the shelf's picker, as the editing model's options give them. */
export type FilmSoundWords = Pick<CascadeOptions, 'references' | 'referenceWord' | 'pickReference'>;

const FILM_SOUNDS = new WeakMap<Blockly.Workspace, FilmSoundWords>();

/** The ▾'s value for From the shelf…: never a sound's, which are `sn1` or a Backstage id. */
const FROM_SHELF = ' fromShelf';

/** A sound chosen on the shelf, offered by its field's ▾ while it's being set. */
const PICKED = new WeakMap<Blockly.FieldDropdown, string>();

/** Gives `workspace`'s sound blocks the film's sounds. */
export function soundsFor(workspace: Blockly.Workspace, sounds: FilmSoundWords): void {
  FILM_SOUNDS.set(workspace, sounds);
}

const filmOf = (field: Blockly.FieldDropdown) =>
  FILM_SOUNDS.get(field.getSourceBlock()?.workspace as Blockly.Workspace);

/**
 * The sound block's choices: the film's sounds by label, and the sound the block holds even when
 * the film no longer has it (it plays as silence, spec 03 section 1.7), shown as it's written, so
 * the code is never changed by drawing it. Then From the shelf…, when the studio has a picker.
 */
export function soundChoices(drawn: string): Blockly.MenuGeneratorFunction {
  return function (this: Blockly.FieldDropdown) {
    const film = filmOf(this);
    const choices: [string, string][] = (film?.references?.('Audio') ?? []).map((s) => [
      s.words,
      s.value,
    ]);
    const current = this.getValue();
    const picked = PICKED.get(this);
    for (const value of [
      drawn,
      ...(typeof current === 'string' ? [current] : []),
      ...(picked ? [picked] : []),
    ])
      if (value !== '' && value !== FROM_SHELF && !choices.some(([, v]) => v === value))
        choices.push([film?.referenceWord?.('Audio', value) ?? value, value]);
    if (film?.pickReference) choices.push([word('cascade.fromShelf'), FROM_SHELF]);
    return choices.length > 0 ? choices : [['???', drawn]];
  };
}

/**
 * The sound field's validator: From the shelf… isn't a value, so the field keeps its sound while
 * the shelf dialog is open, and takes the one chosen there, unless the block has gone by then. A
 * picker that fails is a Cancel.
 */
export function soundPicker(this: Blockly.FieldDropdown, value: string): string | null {
  if (value !== FROM_SHELF) return value;
  const picker = filmOf(this)?.pickReference;
  if (!picker) return null;
  void picker('Audio')
    .catch(() => null)
    .then((id) => {
      const block = this.getSourceBlock();
      if (id === null || !block || block.isDisposed()) return;
      PICKED.set(this, id);
      try {
        // The field checks a value against its options as last made: made again, they have it.
        this.getOptions(false);
        this.setValue(id);
      } finally {
        PICKED.delete(this);
      }
    });
  return null;
}
