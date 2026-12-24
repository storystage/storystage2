/**
 * WP3.12, licence capture for an imported model (spec 17, section 6). The rules are
 * `captureLicence` in `@storystage/backstage`, shared with an imported sound (spec 03, section
 * 1.7); these are the model's words and the model's credit.
 *
 * Licences and credits are part of what learners learn, as they are in industry.
 */
import {
  captureLicence,
  type BackstageItem,
  type LicenceAnswers,
  type LicenceProblem,
  type LicenceRecord,
} from '@storystage/backstage';
import type { Production } from '@storystage/production';

export {
  LICENCE_CHOICES,
  MAKER_MAX,
  SOURCE_MAX,
  type LicenceAnswers,
  type LicenceChoice,
  type LicenceProblem,
  type LicenceRecord,
} from '@storystage/backstage';

/** In plain words, for the model import's licence step. */
export const LICENCE_PROBLEMS: Readonly<Record<LicenceProblem, string>> = {
  needsSource: "Paste the address of the model's own page, where you found it.",
  badSource: "That doesn't look like a web page's address. It should start with https://.",
  needsMaker:
    'This licence asks you to name who made the model. Their name is usually on its page.',
  needsName: 'Give the model a name first.',
};

/**
 * The licence, credit line and source for a model called `name`, from the person's answers.
 * Every import changes the model (it's reduced and re-encoded), so a CC BY credit ends ", changed
 * for StoryStage" (`creditFor`; spec 17, section 3a, rule 4).
 */
export function licenceRecord(
  name: string,
  answers: LicenceAnswers,
):
  | { readonly ok: true; readonly record: LicenceRecord }
  | { readonly ok: false; readonly problems: readonly LicenceProblem[] } {
  return captureLicence(name, answers, true);
}

/** Why a gallery model of Alice's is a stand-in, while `ALICE_GALLERY_CLEARED` is false. */
export const ALICE_NOT_CLEARED =
  "Carnegie Mellon University hasn't agreed to Alice's models being used in StoryStage.";

/**
 * An imported model's record with the licence somebody has now given it, for one that came in as
 * "not sure": a model of a learner's own from an Alice file (decision 0095). The model isn't
 * imported again. A model from Alice's gallery keeps Alice's licence, which isn't anybody's to
 * change, so it's returned as it is.
 */
export function withLicence(
  item: BackstageItem,
  answers: LicenceAnswers,
):
  | { readonly ok: true; readonly item: BackstageItem }
  | { readonly ok: false; readonly problems: readonly LicenceProblem[] } {
  if (item.origin !== 'imported' || item.licence === 'alice-gallery') return { ok: true, item };
  const licence = licenceRecord(item.displayName, answers);
  if (!licence.ok) return licence;
  const { source, ...rest } = licence.record;
  const changed: BackstageItem = { ...item, ...rest, ...(source ? { source } : {}) };
  // The old source goes with the old licence.
  if (!source) delete (changed as { source?: unknown }).source;
  return { ok: true, item: changed };
}

/**
 * A film with the licence of one of its own models changed (`withLicence`), as `withSoundLicence`
 * does for a sound: one undo step. The licence is kept in the film's list of models, not in the
 * model's files. A model the film doesn't hold changes nothing.
 */
export function withModelLicence(
  p: Production,
  id: BackstageItem['id'],
  answers: LicenceAnswers,
):
  | { readonly ok: true; readonly production: Production }
  | { readonly ok: false; readonly problems: readonly LicenceProblem[] } {
  const model = p.manifest.models.find((m) => m.item.id === id);
  if (!model) return { ok: true, production: p };
  const licensed = withLicence(model.item, answers);
  if (!licensed.ok) return licensed;
  const models = p.manifest.models.map((m) => (m === model ? { ...m, item: licensed.item } : m));
  return { ok: true, production: { ...p, manifest: { ...p.manifest, models } } };
}
