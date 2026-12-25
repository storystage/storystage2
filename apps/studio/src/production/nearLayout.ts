import { GridLayout, Rect, type GridLayoutOptions } from 'react-aria-components';

/**
 * How much more of a long list of cards is drawn above and below the ones on screen, in screens.
 *
 * React Aria draws a third of a screen more, only the way the list last moved, and puts new cards
 * in order on the page 0.3 s after a scroll stops. So a screen reader without a keyboard, moving
 * from card to card, ran out of cards going back up, or going down quickly.
 */
const MORE = 1;

/** A grid that draws a screen more of its cards each way. */
export class NearLayout<T> extends GridLayout<T, GridLayoutOptions> {
  override getVisibleLayoutInfos(rect: Rect) {
    // `rect` is React Aria's: the screen and its third. A look-up of one point only gets more to
    // choose from: those callers check each card against the point themselves.
    const more = rect.height * (MORE / (4 / 3));
    return super.getVisibleLayoutInfos(
      new Rect(rect.x, rect.y - more, rect.width, rect.height + 2 * more),
    );
  }
}
