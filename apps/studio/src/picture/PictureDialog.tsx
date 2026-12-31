/**
 * Where a picture came from (format 1.21.0): asked as it's added, with nothing chosen to start with,
 * as an imported sound's is, and changed later by **Where it came from…**. S4's `licensedPicture`
 * makes the credit from the answers, and never from what the learner says is in the picture.
 */
import {
  licensedPicture,
  PICTURE_LICENCE_PROBLEMS,
  type FilmPicture,
} from '@storystage/production';
import { Button, Dialog, NeutralNote } from '@storystage/ui';
import { useId, useState } from 'react';
import {
  answersOf,
  fieldsOf,
  LicenceProblems,
  LicenceStep,
  NO_LICENCE,
} from '../sound/SoundLicence.tsx';
import '../sound/sound.css';
import { words } from '../strings.ts';
import { PictureThumb } from './PictureThumb.tsx';
import { smallPicture } from './smallPicture.ts';

export function PictureDialog({
  title,
  picture,
  bytes,
  adding,
  smaller = false,
  onSave,
  onCancel,
}: {
  readonly title: string;
  readonly picture: FilmPicture;
  readonly bytes: Uint8Array | null;
  /** A new picture, whose question hasn't been answered; otherwise one the film has. */
  readonly adding: boolean;
  /** It was made smaller, which is said. */
  readonly smaller?: boolean;
  readonly onSave: (picture: FilmPicture) => void;
  readonly onCancel: () => void;
}) {
  const [fields, setFields] = useState(() => (adding ? NO_LICENCE : fieldsOf(picture)));
  const [problems, setProblems] = useState<readonly string[]>([]);
  const aboutSize = useId();
  const size = smaller ? words.t('billboard.smaller') : adding ? smallPicture(picture) : null;
  const save = () => {
    const answers = answersOf(fields);
    if (!answers) return setProblems([words.t('billboard.licence.choose')]);
    const made = licensedPicture(picture, answers);
    if (!made.ok) return setProblems(made.problems.map((p) => PICTURE_LICENCE_PROBLEMS[p]));
    onSave(made.picture);
  };
  return (
    <Dialog
      isOpen
      title={title}
      icon="edit_note"
      width={640}
      {...(size ? { describedBy: aboutSize } : {})}
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <div className="sd-trim">
        <PictureThumb picture={picture} bytes={bytes} />
        {size && (
          <div id={aboutSize}>
            <NeutralNote>{size}</NeutralNote>
          </div>
        )}
        <LicenceStep
          of="picture"
          firstNames
          value={fields}
          onChange={(next) => {
            setFields(next);
            setProblems([]);
          }}
        />
        <LicenceProblems problems={problems} />
        <div className="sd-actions">
          <Button variant="primary" icon="check" onPress={save}>
            {words.t(adding ? 'billboard.add.done' : 'sound.licence.save')}
          </Button>
          <Button variant="secondary" onPress={onCancel}>
            {words.t('sound.cancel')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
