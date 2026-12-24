/**
 * **Opening the Alice world…** (`07-ux.md` section 9.3): up from the moment a file is picked, since
 * a big `.a3w` takes a while to read and then to check, model by model. A dialog, so nobody can
 * change film or pupil while the world is on its way in. Cancel stops it, and nothing has changed.
 */
import { Button, Dialog } from '@storystage/ui';
import { words } from '../strings.ts';

/** How far it has got: the model being checked, or `null` before there are any. */
export type AliceProgress = { readonly n: number; readonly total: number } | null;

export function AliceOpening({
  progress,
  onCancel,
}: {
  readonly progress: AliceProgress;
  readonly onCancel: () => void;
}) {
  return (
    <Dialog
      isOpen
      isDismissable={false}
      onOpenChange={(isOpen) => !isOpen && onCancel()}
      title={words.t('alice.opening')}
      icon="hourglass_empty"
      width={520}
    >
      <p className="al-summary" role="status">
        {progress ? words.t('alice.checking', progress) : words.t('alice.wait')}
      </p>
      <div className="al-actions">
        <Button variant="secondary" onPress={onCancel}>
          {words.t('alice.ask.cancel')}
        </Button>
      </div>
    </Dialog>
  );
}
