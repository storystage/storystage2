/**
 * Rename, for what a scene has by name beside its objects: a marker (7.21) or a track (27.3). One
 * undo step, and the blocks that use it follow.
 */
import type { SceneId } from '@storystage/production';
import { Button, Dialog } from '@storystage/ui';
import { useState, type FormEvent } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { renameMarker } from './markers.ts';
import { refusalWords } from './refusals.ts';
import { renameTrack } from './tracks.ts';

const KINDS = {
  marker: { rename: renameMarker, label: 'production.objects.renameLabel' },
  track: { rename: renameTrack, label: 'production.track.renameLabel' },
} as const;

export function RenameButton({
  studio,
  scene,
  kind,
  name,
  onOpen,
  onRenamed,
  onAnnounce,
}: {
  studio: Studio;
  scene: SceneId;
  kind: keyof typeof KINDS;
  name: string;
  onOpen?: () => void;
  /** Its new name, to keep it chosen. */
  onRenamed: (name: string) => void;
  onAnnounce: (words: string) => void;
}) {
  /** The name being typed, or `null` with the dialog closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { rename: renamedBy, label } = KINDS[kind];

  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (typed === null) return;
    // Left as it was: nothing to do, and no undo step.
    if (typed.trim() === name) return setTyped(null);
    const renamed = renamedBy(
      studio.production,
      scene,
      name,
      typed,
      words.t('production.objects.renameStep', { name }),
    );
    if (!renamed.ok) return setProblem(refusalWords(renamed.refusal, name));
    // The name it has, typed as words again: no undo step.
    if (renamed.step.edits.length === 0) return setTyped(null);
    const done = studio.step(renamed.step);
    if (!done.ok) return setProblem(done.reason);
    setTyped(null);
    onRenamed(renamed.name);
    onAnnounce(words.t('production.objects.renamed', { old: name, name: renamed.name }));
  };

  return (
    <>
      <Button
        variant="quiet"
        icon="edit"
        onPress={() => {
          onOpen?.();
          setProblem(null);
          setTyped(name);
        }}
      >
        {words.t('production.rename')}
      </Button>
      <Dialog
        isOpen={typed !== null}
        onOpenChange={(o) => !o && setTyped(null)}
        title={words.t('production.objects.renameTitle', { name })}
        width={520}
      >
        {typed !== null && (
          <form className="pr-new-form" onSubmit={rename}>
            <SpokenField
              field={label}
              label={words.t(label)}
              description={problem ?? undefined}
              isInvalid={problem !== null}
              validationBehavior="aria"
              value={typed}
              onChange={(v) => {
                setProblem(null);
                setTyped(v);
              }}
              // What's typed takes the old name's place.
              onFocus={(e) => e.target instanceof HTMLInputElement && e.target.select()}
              autoFocus
            />
            <div className="sb-dialog-actions">
              <Button variant="primary" type="submit">
                {words.t('production.rename')}
              </Button>
              <Button variant="secondary" onPress={() => setTyped(null)}>
                {words.t('production.cancel')}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
