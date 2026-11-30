/**
 * A first-time tip (Direction A screen 13c; decision 0077): a bubble beside the control just used,
 * with the tip's words, Read aloud and Got it. It leaves focus where the learner is, so they can
 * carry on with the control, and goes with Got it, Escape or a press anywhere else. A screen reader
 * hears it in its own live region. While a dialog or menu is open (Add music… opens the shelf) it
 * waits, then shows once it has closed. Drawn over the studio in the light theme's colours, as
 * 13c's chalk bubble, with the learner's fonts and text size.
 */
import { Button, Icon, themeVariables, useThemeStyle } from '@storystage/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReadAloud } from '../speech/useReadAloud.ts';
import { words } from '../strings.ts';
import { placeTip, type TipAt } from './tips.ts';
import './learn.css';

/**
 * A dialog or a menu is open over the studio (Add music…'s shelf, Pin's frames): the tip waits for
 * it, since a screen reader hears only what's in it.
 */
const dialogOpen = () => document.querySelector('.ss-scrim, [data-trigger]') !== null;

/** The control's name as a heading: "Shot", "The mic". */
const title = (control: string) => control.charAt(0).toUpperCase() + control.slice(1);

export function TipBubble({
  watching,
  open,
  read,
  onDismiss,
}: {
  readonly open: TipAt | null;
  /** Read tips aloud is on: each is read as it shows. */
  readonly read: boolean;
  /** A tip can show: its live region is there, ready, before one does. */
  readonly watching: boolean;
  onDismiss(): void;
}) {
  const [waiting, setWaiting] = useState(false);
  // Said in the live region once it shows, and taken away when it goes.
  const said =
    open && !waiting
      ? `${words.t('learn.tip', { control: title(open.tip.control) })}. ${open.tip.say}`
      : '';
  // Waits while a dialog is open, looking again every quarter second.
  useLayoutEffect(() => {
    if (!open) return;
    const look = () => setWaiting(dialogOpen());
    look();
    const watch = setInterval(look, 250);
    return () => clearInterval(watch);
  }, [open]);
  return (
    <>
      {watching && (
        <p className="ss-visually-hidden" role="status">
          {said}
        </p>
      )}
      {open && !waiting ? (
        <Bubble key={open.tip.control} open={open} read={read} onDismiss={onDismiss} />
      ) : null}
    </>
  );
}

function Bubble({ open, read, onDismiss }: { open: TipAt; read: boolean; onDismiss(): void }) {
  const themeStyle = useThemeStyle();
  const reader = useReadAloud();
  const self = useRef<HTMLElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const { tip, anchor } = open;
  /** Where its control was last seen: a control can be swapped as it's pressed (Rehearse). */
  const last = useRef(open.box);

  // Beside its control, and kept there as the page scrolls or the window resizes.
  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = self.current;
        if (!box) return;
        const seen = anchor.isConnected ? anchor.getBoundingClientRect() : last.current;
        if (!seen) return onDismiss();
        last.current = seen;
        const next = placeTip(
          seen,
          { width: box.offsetWidth, height: box.offsetHeight },
          { width: window.innerWidth, height: window.innerHeight },
        );
        setAt((was) => (was && was.left === next.left && was.top === next.top ? was : next));
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor, onDismiss]);

  // Goes with Escape, or a press anywhere but the tip.
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node && self.current?.contains(e.target))) onDismiss();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
    };
  }, [onDismiss]);

  // Read tips aloud: read once, as it shows, when there's a voice.
  const readOnce = useRef(false);
  useEffect(() => {
    if (!read || !reader || readOnce.current) return;
    readOnce.current = true;
    reader.toggle(tip.say);
  }, [read, reader, tip.say]);

  const heading = words.t('learn.tip', { control: title(tip.control) });
  return createPortal(
    <section
      ref={self}
      className="ss-root ln-tip"
      data-theme="light"
      aria-label={heading}
      style={{
        ...themeStyle,
        ...themeVariables('light'),
        left: `${at?.left ?? 0}px`,
        top: `${at?.top ?? 0}px`,
        visibility: at ? 'visible' : 'hidden',
      }}
    >
      <div className="ln-tip-head">
        <Icon name="lightbulb" size={20} />
        <h2 className="ln-tip-title">{heading}</h2>
        <span className="ln-tip-new">{words.t('learn.tipNew')}</span>
      </div>
      <p className="ln-tip-words">{tip.say}</p>
      <div className="ln-tip-actions">
        {reader && (
          <Button
            variant="secondary"
            icon={reader.reading ? 'stop' : 'play_arrow'}
            onPress={() => reader.toggle(tip.say)}
          >
            {words.t(reader.reading ? 'learn.stopReading' : 'learn.readAloud')}
          </Button>
        )}
        <Button variant="primary" icon="check" onPress={onDismiss}>
          {words.t('learn.gotIt')}
        </Button>
      </div>
    </section>,
    document.body,
  );
}
