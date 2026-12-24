/**
 * Keyboard focus through Blockly's late reshuffles (found 24 Dec 2026, in Blockly 13.4).
 *
 * Where a moving block would join, Blockly marks the connection, and a frame later it puts the
 * mark on top by moving everything beside it in the page. A block brought to the front has its
 * neighbours moved the same way. The browser takes focus from an element that's moved, and
 * Blockly doesn't give it back: a block put down before that frame, by someone quick or on a slow
 * device, was left without focus, and the keyboard with nowhere to go on from.
 *
 * So each of the two looks at what has focus just before its frame's work, and gives it back
 * just after. All three run in the one frame, in order, so nothing a person does comes between.
 */
import * as Blockly from 'blockly/core';

/** What has focus in Blockly now, or null with focus elsewhere on the page. */
const focused = () => {
  const node = Blockly.getFocusManager().getFocusedNode();
  return node && node.getFocusableElement() === document.activeElement ? node : null;
};

function keeping<A extends unknown[]>(late: (...args: A) => void) {
  return function (this: unknown, ...args: A): void {
    let had: ReturnType<typeof focused> = null;
    requestAnimationFrame(() => (had = focused()));
    late.apply(this, args);
    requestAnimationFrame(() => {
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (had && lost && had.getFocusableElement().isConnected)
        Blockly.getFocusManager().focusNode(had);
    });
  };
}

let kept = false;

/** Has Blockly keep the focus through both, on every workspace. Once is enough. */
export function keepFocus(): void {
  if (kept) return;
  kept = true;
  const connection = Blockly.RenderedConnection.prototype;
  connection.highlight = keeping(connection.highlight);
  const block = Blockly.BlockSvg.prototype;
  block.moveSvgRootToFront = keeping(block.moveSvgRootToFront);
}
