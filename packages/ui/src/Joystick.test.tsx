import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Joystick } from './Joystick.tsx';

/** The pad, 120 px across with its middle at 100, 100, and each push it has sent. */
function joystick() {
  const pushes: [number, number][] = [];
  const onPush = (across: number, forwards: number) =>
    pushes.push([Math.round(across * 100) / 100, Math.round(forwards * 100) / 100]);
  const view = render(<Joystick active onPush={onPush} />);
  const pad = view.container.querySelector<HTMLElement>('.ss-joystick')!;
  vi.spyOn(pad, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 40, 120, 120));
  return {
    pad,
    pushes,
    active: (active: boolean) => view.rerender(<Joystick active={active} onPush={onPush} />),
    unmount: view.unmount,
  };
}
const at = (clientX: number, clientY: number, pointerId = 1) => ({ clientX, clientY, pointerId });

describe('the joystick', () => {
  it('is pushed as far as the finger goes, up to all the way, and springs back', () => {
    const { pad, pushes } = joystick();
    fireEvent.pointerDown(pad, at(100, 80));
    fireEvent.pointerMove(pad, at(120, 100));
    fireEvent.pointerMove(pad, at(100, 400));
    expect(pushes).toEqual([
      [0, 0.5],
      [0.5, 0],
      [0, -1],
    ]);
    expect(pad.querySelector('i')!.style.transform).toBe('translate(0px, 40px)');
    fireEvent.pointerUp(pad, at(100, 400));
    expect(pushes.at(-1)).toEqual([0, 0]);
    expect(pad.querySelector('i')!.style.transform).toBe('translate(0px, 0px)');
    // Moved over without a press, it stays where it is.
    fireEvent.pointerMove(pad, at(100, 80));
    expect(pushes).toHaveLength(4);
  });

  it('stays pushed as it was when the page moves under the finger', () => {
    const { pad, pushes } = joystick();
    fireEvent.pointerDown(pad, at(120, 100));
    // Something has come up on the page, and the pad is 60 px higher.
    vi.spyOn(pad, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, -20, 120, 120));
    fireEvent.pointerMove(pad, at(121, 100));
    expect(pushes.at(-1)![1]).toBe(0);
  });

  it('belongs to the first finger on it', () => {
    const { pad, pushes } = joystick();
    fireEvent.pointerDown(pad, at(140, 100, 1));
    fireEvent.pointerDown(pad, at(60, 100, 2));
    fireEvent.pointerMove(pad, at(60, 100, 2));
    fireEvent.pointerUp(pad, at(60, 100, 2));
    expect(pushes).toEqual([[1, 0]]);
  });

  it('is let go as the film pauses, the window loses focus or it goes away, once', () => {
    const { pad, pushes, active, unmount } = joystick();
    const push = () => fireEvent.pointerDown(pad, at(140, 100));
    push();
    active(false);
    expect(pushes).toEqual([
      [1, 0],
      [0, 0],
    ]);
    push();
    expect(pushes).toHaveLength(2);
    active(true);
    push();
    fireEvent(window, new Event('blur'));
    fireEvent.pointerUp(pad, at(140, 100));
    expect(pushes.slice(2)).toEqual([
      [1, 0],
      [0, 0],
    ]);
    push();
    unmount();
    expect(pushes.slice(4)).toEqual([
      [1, 0],
      [0, 0],
    ]);
  });
});
