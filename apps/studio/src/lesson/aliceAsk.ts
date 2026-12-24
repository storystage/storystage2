/**
 * What an Alice Player export (`.a3w`) brings that needs a licence (decision 0095): its own sounds,
 * and the models a learner added to Alice. The import gives each of them "not sure", so the film is
 * complete before anybody answers; `withAnswers` changes them all at once, before it opens.
 * Models from Alice's own gallery have Alice's licence, which nobody is asked about.
 */
import type { LicenceAnswers } from '@storystage/backstage';
import { LICENCE_PROBLEMS, withModelLicence } from '@storystage/backstage-import/worker-client';
import { SOUND_LICENCE_PROBLEMS, withSoundLicence, type Production } from '@storystage/production';
import { answersOf, NO_LICENCE, type LicenceFields } from '../sound/SoundLicence.tsx';
import { words } from '../strings.ts';

/** One sound or model to ask about. */
export interface AliceAsk {
  readonly kind: 'model' | 'sound';
  /** Its id in the film: a clip's, or a model's Backstage id. */
  readonly id: string;
  readonly name: string;
  /** Who Alice says made it, often a pupil's own name: shown, and used only if they choose it. */
  readonly maker?: string;
}

/** A model the import brought in, as its result lists them. */
export interface AliceModelIn {
  readonly id: string;
  readonly name: string;
  readonly origin: 'gallery' | 'own';
  readonly maker?: string;
}

/** What to ask about in a film an Alice file made: the learner's own models, then its sounds. */
export function asksOf(p: Production, models: readonly AliceModelIn[]): readonly AliceAsk[] {
  return [
    ...models
      .filter((m) => m.origin === 'own')
      .map(({ id, name, maker }): AliceAsk => ({
        kind: 'model',
        id,
        name,
        ...(maker ? { maker } : {}),
      })),
    ...(p.manifest.sounds ?? []).map((s): AliceAsk => ({ kind: 'sound', id: s.id, name: s.label })),
  ];
}

const withAnswer = (p: Production, ask: AliceAsk, answers: LicenceAnswers) =>
  ask.kind === 'sound'
    ? withSoundLicence(p, ask.id, answers)
    : withModelLicence(p, ask.id as Parameters<typeof withModelLicence>[1], answers);

/**
 * The film with every answer in it, or the first thing that still needs one and what it needs, in
 * plain words. `fields` holds the answers in the order of `asks`.
 */
export function withAnswers(
  p: Production,
  asks: readonly AliceAsk[],
  fields: readonly LicenceFields[],
):
  | { readonly ok: true; readonly production: Production }
  | { readonly ok: false; readonly at: number; readonly problems: readonly string[] } {
  let production = p;
  for (const [at, ask] of asks.entries()) {
    const answers = answersOf(fields[at] ?? NO_LICENCE);
    if (!answers)
      return {
        ok: false,
        at,
        problems: [
          words.t(ask.kind === 'sound' ? 'sound.licence.choose' : 'alice.ask.chooseModel'),
        ],
      };
    const made = withAnswer(production, ask, answers);
    if (!made.ok) {
      const say = ask.kind === 'sound' ? SOUND_LICENCE_PROBLEMS : LICENCE_PROBLEMS;
      return { ok: false, at, problems: made.problems.map((problem) => say[problem]) };
    }
    production = made.production;
  }
  return { ok: true, production };
}
