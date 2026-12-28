/**
 * Keeps the screen on while a film is made (11.11). An export can take many minutes with nobody
 * touching the device, and one that goes to sleep part-way stops making it. The browser lets go whenever the page is hidden, so it's asked for again when the
 * page comes back. A device that can't, or won't (a low battery), exports as it did before.
 */
export function stayAwake(): () => void {
  if (typeof navigator === 'undefined' || !navigator.wakeLock) return () => {};
  const { wakeLock } = navigator;
  let held: WakeLockSentinel | null = null;
  let asking = false;
  let done = false;
  const ask = () => {
    if (done || asking || (held && !held.released) || document.visibilityState !== 'visible')
      return;
    asking = true;
    wakeLock
      .request('screen')
      .then(
        (lock) => {
          if (done) void lock.release().catch(() => undefined);
          else held = lock;
        },
        () => undefined,
      )
      .finally(() => (asking = false));
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  return () => {
    done = true;
    document.removeEventListener('visibilitychange', ask);
    void held?.release().catch(() => undefined);
    held = null;
  };
}
