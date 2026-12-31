/**
 * The on-screen joystick (`docs/spec/22-games-and-rides.md`, section 5.2): a round pad with a knob
 * that follows a finger or the mouse, and goes back to the middle when it's let go. It can only be
 * dragged, so a screen reader doesn't meet it: the arrow buttons beside it do the same (`KeyButtons`).
 */
import { useEffect, useRef, useState } from 'react';

export interface JoystickProps {
  /** Whether a push does anything now: not while the film is paused or over. */
  readonly active: boolean;
  /** How far it's pushed, each from -1 to 1: right and forwards are more than 0. */
  onPush(across: number, forwards: number): void;
}

/** How far the knob's middle goes from the pad's, in px: then it's pushed all the way. */
const TRAVEL = 40;
const MIDDLE = { x: 0, y: 0 };

export function Joystick({ active, onPush }: JoystickProps) {
  const pad = useRef<HTMLDivElement>(null);
  /** The finger that has it. A second one doesn't take it over. */
  const finger = useRef<number | null>(null);
  /** The pad's as it was pressed: a page that moves under a still finger pushes nothing. */
  const middle = useRef(MIDDLE);
  const [knob, setKnob] = useState(MIDDLE);

  const follow = (e: { clientX: number; clientY: number }) => {
    const x = e.clientX - middle.current.x;
    const y = e.clientY - middle.current.y;
    // Past the edge, it's pushed all the way in that direction.
    const less = Math.min(1, TRAVEL / (Math.hypot(x, y) || 1));
    setKnob({ x: x * less, y: y * less });
    // `+ 0`, so straight ahead is never -0.
    onPush((x * less) / TRAVEL + 0, (-y * less) / TRAVEL + 0);
  };
  const letGo = useRef(() => {});
  useEffect(() => {
    letGo.current = () => {
      if (finger.current === null) return;
      finger.current = null;
      setKnob(MIDDLE);
      onPush(0, 0);
    };
  });
  useEffect(() => {
    if (!active) letGo.current();
  }, [active]);
  useEffect(() => {
    const all = () => letGo.current();
    window.addEventListener('blur', all);
    return () => {
      window.removeEventListener('blur', all);
      all();
    };
  }, []);

  const mine = (e: { pointerId: number }) => finger.current === e.pointerId;
  return (
    <div
      ref={pad}
      aria-hidden="true"
      className="ss-joystick"
      data-off={!active || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0 || !active || finger.current !== null) return;
        // It's the pad's wherever the finger goes, until it's lifted.
        pad.current!.setPointerCapture?.(e.pointerId);
        finger.current = e.pointerId;
        const box = pad.current!.getBoundingClientRect();
        middle.current = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        follow(e);
      }}
      onPointerMove={(e) => mine(e) && follow(e)}
      onPointerUp={(e) => mine(e) && letGo.current()}
      onPointerCancel={(e) => mine(e) && letGo.current()}
      onLostPointerCapture={(e) => mine(e) && letGo.current()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <i style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}
