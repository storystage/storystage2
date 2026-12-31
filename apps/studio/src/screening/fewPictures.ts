/** The stage draws in the first of them; the next come only once the graphics card can go on. */
const PICTURES = 3;
/** A page that's out of sight draws none, and the film must still start. */
export const LONGEST_MS = 5000;

/**
 * Resolves once the page has drawn a few pictures: about 50 ms, or as long as the stage's first ones
 * take. A big scene's took nearly 3 seconds here, as the graphics card got ready (31 Dec 2026).
 */
export function fewPictures(): Promise<void> {
  return new Promise((resolve) => {
    let left = PICTURES;
    let frame = 0;
    const done = () => {
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      resolve();
    };
    const next = () => {
      if (left-- > 0) frame = requestAnimationFrame(next);
      else done();
    };
    const limit = setTimeout(done, LONGEST_MS);
    next();
  });
}
