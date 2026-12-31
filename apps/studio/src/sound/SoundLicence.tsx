/**
 * Where an imported sound came from (spec 03 section 1.7, format 1.11.0; `07-ux.md` section 7.7):
 * the licence from the models' short list, its page and who made it, as a model's import asks
 * (spec 17 section 6). The trim dialog asks it before Add sound, with nothing chosen to start with
 * (the owner's choice, 29 Nov 2026), and **Where it came from…** in Sounds in this film changes
 * it later. S4's `licensedSound` makes the credit from the answers and the sound's name.
 */
import {
  LICENCE_CHOICES,
  MAKER_MAX,
  SOURCE_MAX,
  type Licence,
  type LicenceAnswers,
  type LicenceChoice,
} from '@storystage/backstage';
import { licensedSound, SOUND_LICENCE_PROBLEMS, type SoundClip } from '@storystage/production';
import { Button, Dialog, NeutralNote, RadioCards, Segmented, TextField } from '@storystage/ui';
import { useId, useState } from 'react';
import { words, type WordKey } from '../strings.ts';

/** What the learner has put in the licence's fields so far. */
export interface LicenceFields {
  readonly choice: LicenceChoice | '';
  readonly version: '4.0' | '3.0';
  readonly source: string;
  readonly maker: string;
}

/** Nothing chosen yet, as an import starts. */
export const NO_LICENCE: LicenceFields = { choice: '', version: '4.0', source: '', maker: '' };

export const licenceWord = (choice: LicenceChoice) =>
  words.t(`models.licence.${choice}` as WordKey);
const licenceAbout = (choice: LicenceChoice) =>
  words.t(`models.licence.${choice}.about` as WordKey);

const CHOICE_OF: Readonly<Record<string, { choice: LicenceChoice; version?: '3.0' }>> = {
  'CC0-1.0': { choice: 'CC0' },
  'CC-BY-3.0': { choice: 'CC BY', version: '3.0' },
  'CC-BY-4.0': { choice: 'CC BY' },
  'CC-BY-SA-4.0': { choice: 'CC BY-SA' },
  'CC-BY-NC-4.0': { choice: 'CC BY-NC' },
  'own-work': { choice: 'own-work' },
  'not-sure': { choice: 'not-sure' },
};

/** The short list's choice for a licence a sound has, or `null` for one it can't have. */
export const choiceOf = (licence: Licence): LicenceChoice | null =>
  CHOICE_OF[licence]?.choice ?? null;

/**
 * A sound's or a model's fields as it has them, to change later. Who made it is only in the credit
 * line, so a CC BY one's maker is asked again.
 */
export function fieldsOf(
  clip: Pick<SoundClip, 'licence'> & { readonly source?: { readonly url: string } },
): LicenceFields {
  const known = CHOICE_OF[clip.licence];
  return {
    choice: known?.choice ?? '',
    version: known?.version ?? '4.0',
    source: clip.source?.url ?? '',
    maker: '',
  };
}

const BY: readonly LicenceChoice[] = ['CC BY', 'CC BY-SA', 'CC BY-NC'];

/** The answers for `licensedSound`, or `null` while nothing is chosen. */
export function answersOf(fields: LicenceFields): LicenceAnswers | null {
  if (fields.choice === '') return null;
  const source = fields.source.trim();
  const maker = fields.maker.trim();
  return {
    choice: fields.choice,
    ...(fields.choice === 'CC BY' ? { version: fields.version } : {}),
    ...(source ? { sourceUrl: source } : {}),
    // Asked only where it's shown: CC0 and the CC BY licences.
    ...(maker && (fields.choice === 'CC0' || BY.includes(fields.choice)) ? { maker } : {}),
  };
}

/** `clip` with its licence from `fields`, or what's missing, in plain words. */
export function licenceFor(
  clip: SoundClip,
  fields: LicenceFields,
):
  | { readonly ok: true; readonly clip: SoundClip; readonly answers: LicenceAnswers }
  | { readonly ok: false; readonly problems: readonly string[] } {
  const answers = answersOf(fields);
  if (!answers) return { ok: false, problems: [words.t('sound.licence.choose')] };
  const made = licensedSound(clip, answers);
  if (!made.ok) return { ok: false, problems: made.problems.map((p) => SOUND_LICENCE_PROBLEMS[p]) };
  return { ok: true, clip: made.clip, answers };
}

/** "Not sure" and CC BY-NC keep a film in school (`mayDistribute`). */
const STAYS_IN_SCHOOL: readonly LicenceChoice[] = ['not-sure', 'CC BY-NC'];

/** The words that name what's asked about. */
const LICENCE_WORDS = {
  sound: {
    source: 'sound.licence.sourceHelp',
    maker: 'sound.licence.makerHelp',
    inSchool: 'sound.licence.inSchool',
  },
  model: {
    source: 'models.sourceHelp',
    maker: 'models.makerHelp',
    inSchool: 'models.licence.inSchool',
  },
  picture: {
    source: 'billboard.licence.sourceHelp',
    maker: 'billboard.licence.makerHelp',
    inSchool: 'billboard.licence.inSchool',
  },
  pictures: {
    source: 'alice.ask.picturesSource',
    maker: 'alice.ask.picturesMaker',
    inSchool: 'alice.ask.picturesInSchool',
  },
} as const satisfies Record<string, Record<string, WordKey>>;

/**
 * The licence, its version for CC BY, the page and, where asked, who made it. `of` words it for a
 * model or all of a world's pictures, as an Alice file can bring in (`AliceLicences`), or for one
 * picture in the film. `suggestedMaker` is a name the file gives: a button puts it in the box, where it can be edited, and nothing else does: it's often a pupil's
 * full name, which a school's credits shouldn't show (D's rule). `firstNames` says that rule beside
 * the box where the file gives no name.
 */
export function LicenceStep({
  of = 'sound',
  suggestedMaker,
  firstNames = false,
  value,
  onChange,
}: {
  readonly of?: keyof typeof LICENCE_WORDS;
  readonly suggestedMaker?: string;
  readonly firstNames?: boolean;
  readonly value: LicenceFields;
  readonly onChange: (next: LicenceFields) => void;
}) {
  const helpId = useId();
  const set = (patch: Partial<LicenceFields>) => onChange({ ...value, ...patch });
  const { choice } = value;
  const byLicence = choice !== '' && BY.includes(choice);
  // Each CC licence asks for its page; "Made it myself" and "Not sure" don't (#741).
  const pageNeeded = choice !== 'own-work' && choice !== 'not-sure';
  return (
    <>
      <RadioCards
        label={words.t('models.licence')}
        options={LICENCE_CHOICES.map((c) => ({
          value: c,
          label: licenceWord(c),
          description: licenceAbout(c),
        }))}
        value={choice}
        onChange={(v) => set({ choice: v as LicenceChoice })}
      />
      {choice === 'CC BY' && (
        <Segmented
          label={words.t('models.version')}
          options={[
            { id: '4.0', label: 'CC BY 4.0' },
            { id: '3.0', label: 'CC BY 3.0' },
          ]}
          value={value.version}
          onChange={(v) => set({ version: v as '4.0' | '3.0' })}
        />
      )}
      <TextField
        label={words.t('models.source')}
        description={
          pageNeeded ? words.t(LICENCE_WORDS[of].source) : words.t('models.sourceOptional')
        }
        value={value.source}
        onChange={(source) => set({ source })}
        maxLength={SOURCE_MAX}
        type="url"
      />
      {(byLicence || choice === 'CC0') && (
        <TextField
          label={words.t('models.maker')}
          description={
            byLicence ? words.t(LICENCE_WORDS[of].maker) : words.t('models.makerOptional')
          }
          value={value.maker}
          onChange={(maker) => set({ maker })}
          maxLength={MAKER_MAX}
        />
      )}
      {(byLicence || choice === 'CC0') && firstNames && (
        <p className="sd-note">{words.t('alice.ask.useMakerHelp')}</p>
      )}
      {(byLicence || choice === 'CC0') && suggestedMaker && value.maker !== suggestedMaker && (
        <div className="sd-suggest">
          <Button
            variant="secondary"
            aria-describedby={helpId}
            onPress={() => set({ maker: suggestedMaker })}
          >
            {words.t('alice.ask.useMaker', { maker: suggestedMaker })}
          </Button>
          <p id={helpId} className="sd-note">
            {words.t('alice.ask.useMakerHelp')}
          </p>
        </div>
      )}
      {choice !== '' && STAYS_IN_SCHOOL.includes(choice) && (
        <NeutralNote>{words.t(LICENCE_WORDS[of].inSchool)}</NeutralNote>
      )}
    </>
  );
}

/**
 * **Where it came from…** for a sound already in the film: its licence as it has it, changed by
 * Save as one undo step (`withSoundLicence`, "Change where Rain came from"), where the export's
 * refusal sends the learner.
 */
export function LicenceDialog({
  clip,
  onSave,
  onCancel,
}: {
  readonly clip: SoundClip;
  readonly onSave: (answers: LicenceAnswers) => void;
  readonly onCancel: () => void;
}) {
  const [fields, setFields] = useState(() => fieldsOf(clip));
  const [problems, setProblems] = useState<readonly string[]>([]);
  return (
    <Dialog
      isOpen
      title={words.t('sound.licence.title', { name: clip.label })}
      icon="edit_note"
      width={640}
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <div className="sd-trim">
        <LicenceStep
          value={fields}
          onChange={(next) => {
            setFields(next);
            setProblems([]);
          }}
        />
        <LicenceProblems problems={problems} />
        <div className="sd-actions">
          <Button
            variant="primary"
            icon="check"
            onPress={() => {
              const checked = licenceFor(clip, fields);
              if (!checked.ok) return setProblems(checked.problems);
              onSave(checked.answers);
            }}
          >
            {words.t('sound.licence.save')}
          </Button>
          <Button variant="secondary" onPress={onCancel}>
            {words.t('sound.cancel')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** What's missing, beside the dialog's buttons and said by screen readers. */
export function LicenceProblems({ problems }: { readonly problems: readonly string[] }) {
  if (problems.length === 0) return null;
  return (
    <div role="alert" className="sd-refusal">
      {problems.map((p) => (
        <p key={p}>{p}</p>
      ))}
    </div>
  );
}
