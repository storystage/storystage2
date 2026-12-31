/** The stage draws in the first of them; the next come only once the graphics card can go on. */
const PICTURES = 3;
/**
 * However long they take, the film starts by then. It's long, as one picture can take a school
 * laptop many seconds, and a film that starts too soon loses its opening.
 */
export const LONGEST_MS = 20_000;

/**
 * Resolves once the page has drawn a few pictures: about 50 ms, or as long as the stage's first ones
 * take. A big scene's took nearly 3 seconds here, as the graphics card got ready (31 Dec 2026). A
 * page that's out of sight draws none, so it doesn't wait there.
 */
export function fewPictures(): Promise<void> {
  return new Promise((resolve) => {
    let left = PICTURES;
    let frame = 0;
    const done = () => {
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      document.removeEventListener('visibilitychange', seen);
      resolve();
    };
    const seen = () => {
      if (document.visibilityState === 'hidden') done();
    };
    const next = () => {
      if (left-- > 0) frame = requestAnimationFrame(next);
      else done();
    };
    const limit = setTimeout(done, LONGEST_MS);
    document.addEventListener('visibilitychange', seen);
    next();
    seen();
  });
}
