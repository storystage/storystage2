/**
 * Numbers for new ids that are the same each time, so an older film opened twice, or on two
 * devices, gets the same ids (mulberry32). Each step up the format has a `seed` of its own.
 */
export function sameEachTime(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
