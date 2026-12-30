/**
 * Calls taken one at a time, each once the one before has ended, however it ended. A film's calls
 * are: otherwise a Cancel while the film goes into its place would take away a film that `finish`
 * then says is saved (S4's review of #1604).
 */
export function inTurn(): <T>(work: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const mine = last.then(work);
    last = mine.catch(() => undefined);
    return mine;
  };
}
