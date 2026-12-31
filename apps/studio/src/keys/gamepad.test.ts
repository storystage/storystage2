import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPad, watchPads, type PadState } from './gamepad.ts';
import { NO_PUSH } from './steering.ts';

const buttons = (...down: number[]) =>
  Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), touched: false, value: 0 }));
const pad = (over: Partial<Gamepad> = {}) =>
  ({
    index: 0,
    id: 'A pad',
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: buttons(),
    ...over,
  }) as unknown as Gamepad;

describe('what a gamepad says', () => {
  it('steers by its left stick, with a small push counting as none', () => {
    expect(readPad(pad({ axes: [0.1, -0.1] })).push).toBe(NO_PUSH);
    expect(readPad(pad({ axes: [0, -1] })).push).toEqual({ across: 0, forwards: 1 });
    const little = readPad(pad({ axes: [0.2, 0] })).push;
    expect(little.across).toBeGreaterThan(0);
    expect(little.across).toBeLessThan(0.1);
    // A corner can be further than all the way.
    const corner = readPad(pad({ axes: [1, 1] })).push;
    expect(Math.hypot(corner.across, corner.forwards)).toBeCloseTo(1);
  });

  it('steers by its direction pad too, and has the two buttons', () => {
    expect(readPad(pad({ buttons: buttons(12, 14) })).push).toEqual({ across: -1, forwards: 1 });
    expect(readPad(pad({ buttons: buttons(0) }))).toMatchObject({ button1: true, button2: false });
    expect(readPad(pad({ buttons: buttons(1) }))).toMatchObject({ button1: false, button2: true });
    expect(readPad(pad({ buttons: [], axes: [] }))).toEqual({
      push: NO_PUSH,
      button1: false,
      button2: false,
    });
  });

  // The owner's, over Bluetooth on Windows (30 Dec 2026): 18 buttons, where a cable gives 17.
  it('does nothing with any other button, one past the standard layout included', () => {
    const others = Array.from({ length: 18 }, (_, i) => i).filter(
      (i) => ![0, 1, 12, 13, 14, 15].includes(i),
    );
    const all = Array.from({ length: 18 }, (_, i) => ({
      pressed: others.includes(i),
      touched: false,
      value: 0,
    }));
    expect(others).toContain(17);
    expect(readPad(pad({ buttons: all }))).toEqual({
      push: NO_PUSH,
      button1: false,
      button2: false,
    });
  });
});

describe('following one', () => {
  let here: (Gamepad | null)[] = [];
  let frames: FrameRequestCallback[] = [];
  const frame = () => frames.splice(0).forEach((f) => f(0));
  const tell = (type: string, gamepad: Gamepad) =>
    window.dispatchEvent(Object.assign(new Event(type), { gamepad }));

  beforeEach(() => {
    here = [];
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => here });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'getGamepads');
  });

  function watching() {
    const heard: string[] = [];
    let state: PadState | null = null;
    const stop = watchPads({
      onReady: () => heard.push('ready'),
      onLost: () => heard.push('lost'),
      onUnknown: (there) => heard.push(there ? 'unknown' : 'no unknown'),
      onState: (s) => (state = s),
    });
    return { heard, stop, state: () => state };
  }

  it('says when it’s ready, follows the one touched, and says when that one goes', () => {
    const { heard, state, stop } = watching();
    // Nothing is asked while there's none.
    expect(frames).toHaveLength(0);
    const idle = pad();
    here = [idle, null, pad({ index: 2, buttons: buttons(0) })];
    tell('gamepadconnected', here[2]!);
    expect(heard).toEqual(['ready']);
    expect(state()).toMatchObject({ button1: true });
    here = [idle, null, pad({ index: 2 })];
    frame();
    expect(state()).toMatchObject({ button1: false });

    tell('gamepaddisconnected', idle);
    expect(heard).toEqual(['ready']);
    here = [idle, null, pad({ index: 2, axes: [1, 0] })];
    frame();
    const gone = here[2]!;
    here = [idle];
    tell('gamepaddisconnected', gone);
    expect(heard).toEqual(['ready', 'lost']);
    expect(state()).toEqual({ push: NO_PUSH, button1: false, button2: false });
    stop();
    expect(frames).toHaveLength(0);
  });

  it('only says there’s one whose layout isn’t known, and takes no notice of one never touched', () => {
    const { heard, state } = watching();
    here = [pad({ mapping: '' as GamepadMappingType, buttons: buttons(0) })];
    tell('gamepadconnected', here[0]!);
    tell('gamepadconnected', here[0]!);
    expect(heard).toEqual(['unknown']);
    // One that works is there too, so there's nothing to put right.
    here = [here[0]!, pad({ index: 1 })];
    tell('gamepadconnected', here[1]!);
    frame();
    expect(heard).toEqual(['unknown', 'no unknown', 'ready']);
    const known = here[1]!;
    here = [here[0]!];
    tell('gamepaddisconnected', known);
    expect(heard.slice(3)).toEqual(['unknown']);
    here = [];
    tell('gamepaddisconnected', pad({ mapping: '' as GamepadMappingType }));
    expect(heard.slice(4)).toEqual(['no unknown']);
    expect(state()).toBeNull();
  });

  it('knows of one that was there before the film was opened', () => {
    here = [pad({ mapping: '' as GamepadMappingType })];
    expect(watching().heard).toEqual(['unknown']);
  });

  it('finds none where a page may not ask, as in another site’s frame (S1)', () => {
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        throw new DOMException('Not allowed', 'SecurityError');
      },
    });
    const { heard, state, stop } = watching();
    tell('gamepaddisconnected', pad());
    expect(heard).toEqual([]);
    expect(state()).toBeNull();
    stop();
  });
});
