/** Between a control and the step card, once it's clear of it. */
const ROOM = 16;

/**
 * Scrolls a control out from under Learn's step card. In view isn't enough: on a laptop's short
 * window, New was brought to the bottom right, just where the card lies (25 Dec 2026).
 */
export function clearOfCard(target: Element): void {
  const card = target.ownerDocument.querySelector('.ln-card')?.getBoundingClientRect();
  if (!card) return;
  for (let el = target.parentElement; el; el = el.parentElement) {
    const at = target.getBoundingClientRect();
    if (at.right <= card.left || at.left >= card.right || at.bottom + ROOM <= card.top) return;
    if (at.top >= card.bottom) return;
    if (el.scrollHeight <= el.clientHeight) continue;
    // Never past the top of what scrolls, where it would be out of view instead.
    const room = at.top - el.getBoundingClientRect().top;
    el.scrollTop += Math.min(at.bottom + ROOM - card.top, Math.max(0, room));
  }
}
