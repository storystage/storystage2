import { logProblem } from '@storystage/diagnostics';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ShownStage, StageMaker } from './makeStage.ts';
import type { ModelSourceHandle } from './useModelSource.ts';

/**
 * How long the film has to be saved before the words show anyway, in ms: its folder may be on a
 * network that has gone, and never answer.
 */
export const SAVED_WITHIN = 5000;

/** Why a view has no picture. */
export type NoPicture =
  /** This device can't draw one at all: it never has. */
  | { readonly kind: 'never' }
  /** The device's graphics went while the picture showed. */
  | { readonly kind: 'lost'; readonly playing: boolean }
  /** They went, and the picture hasn't come back when asked for. */
  | { readonly kind: 'still'; readonly saved: boolean };

export interface ShownStageOptions {
  /** What holds the canvas. */
  readonly host: RefObject<HTMLDivElement | null>;
  readonly make: StageMaker;
  readonly models: ModelSourceHandle;
  /** The graphics have gone: stops what plays, and says whether anything was playing. */
  onLost(): boolean;
  /** Saves the film, and says whether it's saved now. */
  save(): Promise<boolean>;
  /** Puts the focus on Play or Rehearse, when it was on the button that has just gone. */
  focusHome(): void;
}

export interface ShownPicture {
  /** `null` until it's made, and once its graphics have gone. */
  readonly stage: ShownStage | null;
  readonly trouble: NoPicture | null;
  /**
   * The picture has come back after it was lost: whether anything played when it went, and whether
   * the film begins again, as one the viewer changes does.
   */
  readonly back: { readonly played: boolean; readonly restarts: boolean } | null;
  /** The note over the picture, so the focus isn't lost with its button. */
  readonly note: RefObject<HTMLDivElement | null>;
  /** Makes a new stage, when the learner asks: never by itself. */
  again(): void;
  /** The view says its picture shows, and whether its film begins again. */
  shown(restarts?: boolean): void;
  /** The learner has gone on, so what was said as the picture came back goes. */
  goneOn(): void;
  /** The view says it couldn't be shown. */
  notShown(): void;
}

/**
 * A view's own stage: made as the view opens, disposed as the learner leaves, and made again when
 * they ask after the device's graphics have gone. Each stage gets a canvas of its own, removed with
 * it: a disposed engine lets go of its canvas's context, so a stage made again on the same canvas
 * (React's StrictMode does that) would draw nothing.
 */
export function useShownStage(options: ShownStageOptions): ShownPicture {
  const { host, make, models } = options;
  const [turn, setTurn] = useState(0);
  const [stage, setStage] = useState<ShownStage | null>(null);
  const [trouble, setTrouble] = useState<NoPicture | null>(null);
  const [back, setBack] = useState<ShownPicture['back']>(null);
  const note = useRef<HTMLDivElement | null>(null);
  const now = useRef(options);
  useEffect(() => {
    now.current = options;
  });
  // From a loss until the picture shows again: whether anything played, and a new stage on its way.
  const lost = useRef<{ played: boolean; coming: boolean } | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  const notShown = useCallback(() => {
    const was = lost.current;
    // Only for a picture that was asked for: what failed as the graphics went says nothing new.
    if (!was?.coming) return;
    // "Saved" is said only when it is, so the film is saved before the words show.
    let said = false;
    const say = (saved: boolean) => {
      clearTimeout(late);
      if (said || !open.current || lost.current !== was) return;
      said = true;
      was.coming = false;
      setTrouble({ kind: 'still', saved });
    };
    const late = setTimeout(() => say(false), SAVED_WITHIN);
    now.current.save().then(say, () => say(false));
  }, []);

  useEffect(() => {
    const holder = host.current;
    if (!holder) return;
    const canvas = document.createElement('canvas');
    holder.append(canvas);
    let live = true;
    let made: ShownStage | null = null;
    make(canvas, { hidden: false, models: models.source }).then(
      (s) => {
        if (!live) return s.dispose();
        made = s;
        setStage(s);
        s.onGraphicsLost?.(() => {
          if (!live) return;
          logProblem('The device lost its graphics, so the picture stopped.');
          const playing = now.current.onLost();
          setStage(null);
          setBack(null);
          if (lost.current) return notShown();
          lost.current = { played: playing, coming: false };
          setTrouble({ kind: 'lost', playing });
        });
      },
      (e: unknown) => {
        // For whoever looks into it; the learner gets plain words.
        logProblem('A stage could not be made for the picture.', e);
        if (!live) return;
        if (lost.current) notShown();
        else setTrouble({ kind: 'never' });
      },
    );
    return () => {
      live = false;
      try {
        made?.dispose();
      } catch (e) {
        // One whose graphics have gone may not go quietly, and mustn't take the view with it.
        logProblem('The old stage could not be let go of.', e);
      }
      canvas.remove();
    };
    // The holder, the maker and the model source last as long as the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  const again = useCallback(() => {
    if (!lost.current || lost.current.coming) return;
    lost.current.coming = true;
    setTurn((n) => n + 1);
  }, []);

  const shown = useCallback((restarts = false) => {
    const was = lost.current;
    if (!was) return;
    lost.current = null;
    // Before the button goes, and the focus with it.
    if (note.current?.contains(document.activeElement)) now.current.focusHome();
    setTrouble(null);
    setBack({ played: was.played, restarts });
  }, []);
  const goneOn = useCallback(() => setBack(null), []);

  return { stage, trouble, back, note, again, shown, goneOn, notShown };
}
