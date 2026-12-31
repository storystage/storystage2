/**
 * Runs `change` on an element while it's out of the page, then puts it back in its place.
 *
 * For a role: while a screen reader (or any program that asks for one's view of the page) is on,
 * the browser works out everything round an element again each time a role changes in the page.
 * With blocks inside blocks inside blocks, that was most of the time a long method took to open:
 * 320 statements took 25 seconds (31 Dec 2026). An element that goes in with its role costs little.
 */
export function outOfPage(element: Element, change: () => void): void {
  const { parentNode, nextSibling } = element;
  element.remove();
  change();
  parentNode?.insertBefore(element, nextSibling);
}
