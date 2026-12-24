/**
 * Where a scene, frame or line goes when it's dropped before or after another, counted after it
 * has left its old place, as `moveScene`, `moveFrame` and `moveLine` count. `null` when nothing
 * moves: dropped beside itself (the first place a move by keyboard offers), or where it already is.
 */
export function droppedAt<T extends string>(
  order: readonly T[],
  moving: T,
  target: unknown,
  position: 'before' | 'after' | 'on',
): number | null {
  const from = order.indexOf(moving);
  const at = order.filter((id) => id !== moving).findIndex((id) => id === target);
  if (from < 0 || at < 0) return null;
  const to = position === 'before' ? at : at + 1;
  return to === from ? null : to;
}
