/**
 * The studio's one production and its one undo history (`07-ux.md` sections 6.8 and 7.5;
 * `03-production-format.md` section 2.1): S4's `ProductionSession`, which every change goes
 * through, so undo never splits code from the set-up or storyboard it belongs with.
 *
 * - The Storyboard's changes to everything but the program are `change` steps. Typing into one
 *   field is one step until the learner leaves it: the first keystroke opens a group (`begin`),
 *   and leaving the field, or any other change, closes it (`commit`).
 * - Adding, deleting and moving scenes are the session's scene steps (`step`).
 * - The code editors' edits are `apply`, through the editors' host (`production/editorHost.ts`).
 */
import type { Production, ProductionRest, SceneStep } from '@storystage/production';
import { ProductionSession } from '@storystage/production';
import type { EditorId } from '@storystage/editor-contract';
import { checkProgram } from '@storystage/story-api/program-check';
import { useEffect, useMemo, useRef, useState } from 'react';
import { setUpOffers } from './production/setUpOffers.ts';

/** Who made a change, as the session records it. */
export type StudioSource = EditorId | 'storyboard' | 'prompter' | 'stage';

export interface Studio {
  readonly production: Production;
  readonly session: ProductionSession<StudioSource>;
  /**
   * A Storyboard change to anything but the program, named `label`. With `key`, changes with the
   * same key join one step until `seal`, named for the first of them, or with `named: 'last'` for
   * the latest (a slider's run of keys: "Set Music to 60%", where they stopped).
   */
  commit(label: string, next: Production, key?: string, named?: 'first' | 'last'): void;
  /** A scene step (`addScene`, `deleteScene`, `moveScene`…): the program and the rest together. */
  step(step: SceneStep): { ok: true } | { ok: false; reason: string };
  /** Opens another film: a new session and history, read-only with the reason when it is. */
  open(production: Production, readOnly?: string | null): void;
  /** Why the open film can't be changed, or `null`. */
  readonly readOnly: string | null;
  /** Ends a run of keyed changes: the learner has left the field. */
  seal(): void;
  undo(): void;
  redo(): void;
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  /**
   * Someone else closed a step on the session (the Prompter's request): the session tells its
   * listeners of changes, not of a step closing, so Undo and Redo are named again.
   */
  historyChanged(): void;
  /**
   * A study task's film (spec 14 section 6.4), in memory only, with a history of its own. The
   * learner's film waits aside, with its history, exactly as they left it.
   */
  openTask(production: Production): void;
  /** Back to the learner's own film, as they left it. Nothing of the task is kept. */
  closeTask(): void;
  /** A study task's film is open. */
  readonly inTask: boolean;
}

const restOf = ({ program: _, ...rest }: Production): ProductionRest => rest;

/** A session for one film, with the Story API's rules on every program edit. */
function sessionFor(production: Production, readOnly: string | null) {
  const session = new ProductionSession<StudioSource>(production, {
    check: (p) => checkProgram(p),
    ...(readOnly ? { readOnly } : {}),
  });
  // Before any change: which scenes came with code, for the Production stage's set-up offer.
  setUpOffers(session);
  return session;
}

export function useStudio(start: Production): Studio {
  // A session for each film: opening one starts a new history, read-only if the film is.
  const [film, setFilm] = useState(() => ({
    session: sessionFor(start, null),
    readOnly: null as string | null,
  }));
  const { session } = film;
  const [production, setProduction] = useState(() => session.production());
  // The key of the group open now, if any.
  const open = useRef<string | null>(null);
  // Its label: what Undo would undo while the learner is still typing (07-ux 6.8). Setting it
  // also redraws the undo labels when the group closes, which leaves the production as it was.
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  // Bumped when a step closes outside the studio, so the labels are read again.
  const [steps, setSteps] = useState(0);
  // The learner's own film, while a study task's is open.
  const [aside, setAside] = useState<typeof film | null>(null);

  useEffect(() => session.subscribe((change) => setProduction(change.production)), [session]);

  return useMemo(() => {
    const close = () => {
      if (open.current === null) return;
      open.current = null;
      session.commit();
      setOpenLabel(null);
    };
    return {
      production,
      session,
      commit(label, next, key, named = 'first') {
        if (next.program !== session.program())
          throw new Error('A change to the program goes through step() or the editors.');
        if (key === undefined || key !== open.current) close();
        if (key !== undefined && open.current === null) {
          session.begin(label, 'storyboard');
          open.current = key;
          setOpenLabel(label);
        } else if (key !== undefined && named === 'last') {
          session.relabel(label);
          setOpenLabel(label);
        }
        session.change(label, 'storyboard', () => restOf(next));
      },
      step(step) {
        close();
        return session.step(step, 'storyboard');
      },
      seal: close,
      undo() {
        close();
        session.undo();
      },
      redo() {
        close();
        session.redo();
      },
      open(next, readOnly = null) {
        open.current = null;
        setOpenLabel(null);
        setAside(null);
        const fresh = sessionFor(next, readOnly);
        setFilm({ session: fresh, readOnly });
        setProduction(fresh.production());
      },
      openTask(task) {
        if (aside) return;
        close();
        setAside(film);
        const fresh = sessionFor(task, null);
        setFilm({ session: fresh, readOnly: null });
        setProduction(fresh.production());
      },
      closeTask() {
        if (!aside) return;
        open.current = null;
        setOpenLabel(null);
        setFilm(aside);
        setProduction(aside.session.production());
        setAside(null);
      },
      inTask: aside !== null,
      readOnly: film.readOnly,
      undoLabel: openLabel ?? session.undoLabel(),
      redoLabel: session.redoLabel(),
      historyChanged: () => setSteps((n) => n + 1),
    };
    // `steps` names the labels again; the session itself holds them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, production, openLabel, film, aside, steps]);
}
