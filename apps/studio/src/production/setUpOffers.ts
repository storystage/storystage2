/**
 * The scenes the Production stage doesn't ask "Set up this scene from your storyboard?" about, for
 * each film's session (07-ux section 7.2). Settled scenes keep the models their storyboard showed
 * when they were settled, so cast drawn later can be offered on its own.
 *
 * A scene is settled when:
 * - it had code when the film was opened: it's somebody's finished work, and placing more would
 *   change it;
 * - it arrives with code: a copy of a coded scene, or one Undo brings back;
 * - the Prompter puts code in it;
 * - the learner answers.
 *
 * The learner's own first block doesn't settle it, so an offer they haven't answered doesn't go
 * from under their hand. Set up from storyboard is there for every scene, settled or not.
 */
import type { Production, ProductionSession, SceneId } from '@storystage/production';
import { sketchedModels } from '@storystage/staging';
import type { StudioSource } from '../studio.ts';

type Session = ProductionSession<StudioSource>;
export type SetUpOffers = Map<SceneId, ReadonlySet<string>>;

const typeOfScene = (p: Production, scene: SceneId) => {
  const method = p.scenes.find((s) => s.id === scene)?.method;
  return p.program.types.find((t) => t.methods.some((m) => m.id === method));
};

/** Whether a scene has a block in any of its methods or listeners. */
export function sceneHasCode(p: Production, scene: SceneId): boolean {
  const type = typeOfScene(p, scene);
  return !!type && [...type.methods, ...type.listeners].some((m) => m.body.length > 0);
}

const bySession = new WeakMap<Session, SetUpOffers>();

/**
 * A film's settled scenes. The studio asks for them as it opens the film, so "when it was opened"
 * is before any change.
 */
export function setUpOffers(session: Session): SetUpOffers {
  const known = bySession.get(session);
  if (known) return known;
  const settled: SetUpOffers = new Map();
  const settle = (p: Production, which: (scene: SceneId) => boolean) => {
    for (const { id } of p.scenes)
      if (!settled.has(id) && which(id) && sceneHasCode(p, id))
        settled.set(id, sketchedModels(p, id));
  };
  let before = session.production();
  settle(before, () => true);
  // For as long as the session, which nothing else keeps.
  session.subscribe(({ production, source }) => {
    const was = before;
    before = production;
    if (was.program === production.program) return;
    settle(production, (id) => {
      const old = typeOfScene(was, id);
      return !old || (source === 'prompter' && old !== typeOfScene(production, id));
    });
  });
  bySession.set(session, settled);
  return settled;
}
