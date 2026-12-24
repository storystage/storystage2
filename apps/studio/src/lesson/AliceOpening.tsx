/**
 * **Opening the Alice world…** (`07-ux.md` section 9.3): up from the moment a file is picked, since
 * a big `.a3w` takes a while to read and then to check, model by model. A dialog, so nobody can
 * change film or pupil while the world is on its way in. Cancel stops it, and nothing has changed;
 * it goes once the world is being saved as a film, and the dialog stays until that film is open.
 * A screen reader hears the first line, then the count about five times in all, however many models
 * there are (D's rule), while the count on screen follows every one.
 */
import { Button, Dialog } from '@storystage/ui';
import { useEffect, useState } from 'react';
import { words } from '../strings.ts';

/** How far it has got: the model being checked, or `null` before there are any. */
export type AliceProgress = { readonly n: number; readonly total: number } | null;

export function AliceOpening({
  progress,
  onCancel,
}: {
  readonly progress: AliceProgress;
  /** Not there once the world is being saved as a film, which can't be stopped part-way. */
  readonly onCancel?: () => void;
}) {
  const text = progress ? words.t('alice.checking', progress) : words.t('alice.wait');
  const quarter = progress ? Math.floor((progress.n * 4) / progress.total) : -1;
  const [said, setSaid] = useState('');
  // Said a moment after the dialog opens, as a line that's there already isn't read out.
  useEffect(() => {
    const soon = setTimeout(() => setSaid(text), 100);
    return () => clearTimeout(soon);
    // The count in between isn't said.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quarter]);
  return (
    <Dialog
      isOpen
      isDismissable={false}
      onOpenChange={(isOpen) => !isOpen && onCancel?.()}
      title={words.t('alice.opening')}
      icon="hourglass_empty"
      width={520}
    >
      <p className="al-summary">{text}</p>
      <p className="ss-visually-hidden" role="status">
        {said}
      </p>
      {onCancel && (
        <div className="al-actions">
          <Button variant="secondary" onPress={onCancel}>
            {words.t('alice.ask.cancel')}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
