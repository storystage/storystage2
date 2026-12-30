/**
 * Chance (`docs/spec/22-games-and-rides.md`, section 7.3; `docs/spec/18-runtime.md`, section 3.3).
 * Every random block has its own line of numbers for each strand that uses it, so another one added
 * to the film, or two characters who meet a picture later in an export, never changes it.
 */
import type { NodeId } from '@storystage/ast';

/** 0 up to, but not including, 1, each time it's called. */
export type Line = () => number;

/** Mulberry32: small, and the same on every device. */
export function seededRandom(seed: number): Line {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a, then mixed so that names a letter apart have nothing in common. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/**
 * What a strand is known by: what started it, never its number. That's the scene's own method, or
 * an event with who it was for and how often it has run for them; then, for each "do together" on
 * the way, that block and the place in its list. The lines it has begun are kept with what started
 * it, so a "do together" that a loop comes round to again carries its own on.
 */
export interface Strand {
  readonly name: string;
  readonly lines: Map<string, Line>;
}

export const strandOf = (name: string): Strand => ({ name, lines: new Map() });

export const within = ({ name, lines }: Strand, block: NodeId, place: number): Strand => ({
  name: `${name}/${block}.${place}`,
  lines,
});

export interface ChanceSeed {
  /** The run's, the same in every scene. */
  readonly seed: number;
  /** Which time the film has come to this scene: 1 for the first. */
  readonly visit: number;
}

/** The next number for the random block `node` in `strand`. */
export function chanceOf({ seed, visit }: ChanceSeed, node: NodeId, strand: Strand): number {
  const key = `${strand.name}|${node}`;
  let line = strand.lines.get(key);
  if (!line) strand.lines.set(key, (line = seededRandom(hash(`${seed}|${visit}|${key}`))));
  return line();
}
