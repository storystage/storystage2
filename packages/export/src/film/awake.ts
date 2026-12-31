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

/**
 * Keeps the page running while a film is made, even when its window is covered or minimised (11.11).
 * Edge freezes a page that has been hidden for some minutes (31 Dec 2026: 6 minimised, 10 covered),
 * and the film stops until somebody comes back. Edge 159 didn't freeze one that held a lock, tried
 * that day. The lock's name is this export's own, so two tabs can each make a film. A browser that
 * has no locks, or refuses, exports as it did before.
 */
export function stayRunning(): () => void {
  let letGo = () => {};
  const made = new Promise<void>((done) => (letGo = done));
  // Held until `made`, so one that comes after the film has ended is let go of at once.
  const hold = async () => {
    if (typeof navigator === 'undefined' || !navigator.locks) return;
    await navigator.locks.request(`storystage-film-${crypto.randomUUID()}`, () => made);
  };
  void hold().catch(() => undefined);
  return letGo;
}
