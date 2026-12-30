/**
 * A gamepad for the joystick and its two buttons (spec 22, section 5.2). The browser reports one
 * only once a button on it is pressed, and says where it is only when asked, so it's asked at each
 * frame while a film plays. Nothing about it is kept or sent, its name included.
 */
import { NO_PUSH, type Push } from './steering.ts';

/** What a film hears from a gamepad. */
export interface PadState {
  readonly push: Push;
  readonly button1: boolean;
  readonly button2: boolean;
}

/** Places in the browser's standard layout (W3C Gamepad, "standard gamepad"). */
const LOWEST = 0;
const RIGHTMOST = 1;
const PAD = { up: 12, down: 13, left: 14, right: 15 } as const;
/** A worn stick never rests in the middle: less than this counts as none. */
const REST = 0.15;

/** Whether its layout is known. On another, a button could be anywhere. */
export const isKnown = (pad: Pick<Gamepad, 'mapping' | 'connected'>) =>
  pad.connected && pad.mapping === 'standard';

export function readPad(pad: Pick<Gamepad, 'axes' | 'buttons'>): PadState {
  const down = (at: number) => pad.buttons[at]?.pressed === true;
  const one = (at: number) => (down(at) ? 1 : 0);
  const x = pad.axes[0] ?? 0;
  const y = pad.axes[1] ?? 0;
  const far = Math.hypot(x, y);
  const cross = { across: one(PAD.right) - one(PAD.left), forwards: one(PAD.up) - one(PAD.down) };
  // From where it counts, so that the first push that does is a small one.
  const less = far > REST ? (Math.min(1, far) - REST) / (1 - REST) / far : 0;
  const push =
    cross.across !== 0 || cross.forwards !== 0
      ? cross
      : less > 0
        ? { across: x * less + 0, forwards: -y * less + 0 }
        : NO_PUSH;
  return { push, button1: down(LOWEST), button2: down(RIGHTMOST) };
}

/** The gamepads there now, or `null` where a page may not ask, as in another site's frame. */
export function gamepadsHere(): readonly Gamepad[] | null {
  try {
    return [...(navigator.getGamepads?.() ?? [])].filter((p) => p !== null);
  } catch {
    return null;
  }
}

export interface PadWatch {
  /** One that can be used was found. */
  onReady(): void;
  /** The one that had been used in this film has gone. */
  onLost(): void;
  onState(state: PadState): void;
  /** Whether the only ones there can't be used. Said when that changes. */
  onUnknown(there: boolean): void;
}

const REST_STATE: PadState = { push: NO_PUSH, button1: false, button2: false };
const isUsed = (s: PadState) => s.button1 || s.button2 || s.push !== NO_PUSH;

/** Follows the gamepad that's in use: the first one touched. Gives back what stops it. */
export function watchPads(watch: PadWatch): () => void {
  let frame = 0;
  let mine: number | null = null;
  let unknown = false;
  const pads = () => (gamepadsHere() ?? []).filter(isKnown);
  const tellUnknown = () => {
    const there = (gamepadsHere() ?? []).filter((p) => p.connected);
    const now = there.length > 0 && !there.some(isKnown);
    if (now === unknown) return;
    unknown = now;
    watch.onUnknown(now);
  };
  const look = () => {
    const all = pads();
    if (all.length === 0) {
      frame = 0;
      return;
    }
    frame = requestAnimationFrame(look);
    mine ??= all.find((p) => isUsed(readPad(p)))?.index ?? null;
    const pad = all.find((p) => p.index === mine);
    if (pad) watch.onState(readPad(pad));
  };
  const start = () => {
    if (frame === 0 && pads().length > 0) look();
  };
  const found = (e: GamepadEvent) => {
    tellUnknown();
    if (!isKnown(e.gamepad)) return;
    watch.onReady();
    start();
  };
  const gone = (e: GamepadEvent) => {
    if (e.gamepad.index === mine) {
      mine = null;
      watch.onState(REST_STATE);
      watch.onLost();
    }
    tellUnknown();
  };
  window.addEventListener('gamepadconnected', found);
  window.addEventListener('gamepaddisconnected', gone);
  start();
  tellUnknown();
  return () => {
    window.removeEventListener('gamepadconnected', found);
    window.removeEventListener('gamepaddisconnected', gone);
    cancelAnimationFrame(frame);
  };
}
