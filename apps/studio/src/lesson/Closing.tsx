/**
 * Closing the window in the desktop apps (spec 05 section 6.7; spec 07 section 9.2): the app holds
 * the close and asks here. The box being typed in passes its words on, the film is saved, and the
 * window closes. If the film can't be saved, or an exported film isn't finished or saved, it stays
 * open and asks the person. In the browser version `beforeunload` asks instead: `useSaving`'s for the
 * film, and one here for an exported film.
 */
import type { AppClosing } from '@storystage/host';
import { Button, Dialog } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import { words } from '../strings.ts';

/** What would be lost: the film's last changes, an exported film, or both. */
interface Unfinished {
  readonly film: boolean;
  readonly export: boolean;
}

/**
 * How long the words of a box just left may take to reach the film. Blocks looks every 50 ms
 * whether the box is still open (`settle` in packages/blocks/src/editor.ts). It's a timer, never
 * a frame: a minimised window has none, and slows both timers alike.
 */
const REACHES_FILM_MS = 120;

/**
 * Leaves the box being typed in, as some pass their words on only then: words in a block, or who
 * says a line.
 */
async function leaveBox(): Promise<void> {
  const box = document.activeElement;
  if (!(box instanceof HTMLElement) || box === document.body) return;
  box.blur();
  await new Promise((done) => setTimeout(done, REACHES_FILM_MS));
}

/** Answers the app's closes, and gives the question to show when one is held. */
export function useClosing({
  closing,
  save,
  exporting,
  problem,
}: {
  closing: AppClosing | null;
  /** Saves the open film if it has changed; true if nothing is left to save. */
  save: () => Promise<boolean>;
  /** Whether a film is being exported, or is made and not saved, at that moment. */
  exporting: () => boolean;
  /** Why the last save failed. */
  problem: string | null;
}) {
  const [asking, setAsking] = useState<Unfinished | null>(null);
  const now = useRef({ save, exporting });
  useEffect(() => {
    now.current = { save, exporting };
  });
  // The browser version: closing the tab would lose the exported film. The browser asks, in words of
  // its own.
  useEffect(() => {
    if (closing) return;
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!now.current.exporting()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [closing]);
  useEffect(
    () =>
      closing?.onClose(async () => {
        await leaveBox();
        // The film first, so that closing anyway for an export's sake never loses the film too.
        const film = !(await now.current.save().catch(() => false));
        const left = { film, export: now.current.exporting() };
        const stay = left.film || left.export;
        setAsking(stay ? left : null);
        return stay ? 'stay' : 'close';
      }),
    [closing],
  );
  if (!closing || !asking) return null;
  const goBack = () => setAsking(null);
  return (
    <Dialog
      isOpen
      onOpenChange={(open) => !open && goBack()}
      title={words.t(asking.film ? 'closing.film.title' : 'closing.export.title')}
      icon="error"
      width={560}
    >
      <p className="ls-closing">{words.t(asking.film ? 'closing.film' : 'closing.export')}</p>
      {asking.film && asking.export && (
        <p className="ls-closing">{words.t('closing.film.exportToo')}</p>
      )}
      {asking.film && problem && <p className="ls-closing">{problem}</p>}
      <div className="ls-closing-actions">
        <Button variant="strong" autoFocus onPress={goBack}>
          {words.t(asking.film ? 'closing.film.back' : 'closing.export.back')}
        </Button>
        <Button onPress={() => void closing.closeNow().catch(() => undefined)}>
          {words.t('closing.anyway')}
        </Button>
      </div>
    </Dialog>
  );
}
