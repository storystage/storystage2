/**
 * One press for the film from everything that can work one of the joystick's two buttons (spec 22,
 * section 5.2): the button on the screen, a keyboard's key and a gamepad. It's down until the last
 * of them lets go. The film hears of it again for as long as it's held, as it does of a key, so
 * that `heldKeyPolicy` means the same for both.
 */
import type { Steers } from './steering.ts';

type Button = 1 | 2;
export type Presses = Exclude<Steers, 'arrows' | 'joystick'> | 'screen';

/** As a held key repeats on Windows, to begin with. */
const REPEAT_AFTER_MS = 500;
const REPEAT_MS = 33;

export interface Pressing {
  /** Whether one of them has the button down now. Said again, nothing more happens. */
  set(from: Presses, button: Button, down: boolean): void;
  /** Everything is let go, but for a button that `keep` says to leave as it is. */
  letGo(keep?: (button: Button) => boolean): void;
}

export function pressing(
  send: (kind: 'button' | 'buttonRelease', button: Button) => void,
): Pressing {
  const by = { 1: new Set<Presses>(), 2: new Set<Presses>() };
  const timers = new Map<Button, ReturnType<typeof setTimeout>>();
  const again = (button: Button) => {
    timers.set(
      button,
      setTimeout(() => again(button), REPEAT_MS),
    );
    send('button', button);
  };
  const set = (from: Presses, button: Button, down: boolean) => {
    const who = by[button];
    if (down) who.add(from);
    else who.delete(from);
    const was = timers.get(button);
    if (who.size > 0 === (was !== undefined)) return;
    if (was !== undefined) {
      clearTimeout(was);
      timers.delete(button);
      send('buttonRelease', button);
      return;
    }
    timers.set(
      button,
      setTimeout(() => again(button), REPEAT_AFTER_MS),
    );
    send('button', button);
  };
  return {
    set,
    letGo(keep) {
      for (const button of [1, 2] as const)
        if (!keep?.(button)) for (const from of by[button]) set(from, button, false);
    },
  };
}
