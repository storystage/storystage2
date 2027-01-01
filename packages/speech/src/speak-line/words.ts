/** Two things a dictionary of single words can't say: a hyphen's two words, and which "use" it is. */

/** The dictionary's own word for the noun "use" ("it's no use"), which is said "yooss". */
export const USE_NOUN = 'USENOUN';

/** Two or more words with hyphens between them. */
const HYPHENED = /\p{L}[\p{L}\p{M}']*(?:-\p{L}[\p{L}\p{M}']*)+/gu;

/**
 * `text` with the hyphens out of the words the dictionary hasn't got whole ("lift-off"): as one
 * word if it has that ("liftoff"), otherwise as separate ones. Without this they went by the letter
 * rules. A stammer ("w-w-what") is left to those, as its letters would be said by name.
 */
export function hyphens(text: string, has: (word: string) => boolean): string {
  return text.replace(HYPHENED, (found) => {
    if (has(found)) return found;
    const parts = found.split('-');
    const stammers = parts.some(
      (p, i) => p.length === 1 && parts[i + 1]?.[0]?.toLowerCase() === p.toLowerCase(),
    );
    if (stammers) return found;
    const whole = parts.join('');
    return parts.every((p) => p.length > 1) && has(whole) ? whole : parts.join(' ');
  });
}

/** `text` with the noun "use" as `USE_NOUN`, by the word before it: "no use", "what use", "in use". */
export function nounUse(text: string): string {
  return text.replace(/\b(no|any|much|of|the|what|in) use\b/gi, `$1 ${USE_NOUN}`);
}
