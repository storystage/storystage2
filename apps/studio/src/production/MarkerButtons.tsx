/**
 * What only a marker has in Objects in this scene (`07-ux.md` section 7.2; workplan 7.21; words by
 * D): Put on the ground, as Add a marker puts it at the view's height and tilt, and Rename. Each is
 * one undo step. Blocks that go to a renamed marker follow it.
 */
import type { SceneId } from '@storystage/production';
import type { Transform } from '@storystage/story-api';
import { Button, Dialog } from '@storystage/ui';
import { useState, type FormEvent } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { groundedPlace, renameMarker } from './markers.ts';
import { refusalWords } from './refusals.ts';
import { withMarker } from './setup.ts';

export function MarkerButtons({
  studio,
  scene,
  name,
  transform,
  onRenamed,
  onAnnounce,
}: {
  studio: Studio;
  scene: SceneId;
  name: string;
  transform: Transform;
  /** Its new name, to keep it chosen. */
  onRenamed: (name: string) => void;
  onAnnounce: (words: string) => void;
}) {
  /** The name being typed, or `null` with the dialog closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Said on screen too, as nothing else shows that the button was heard.
  const [already, setAlready] = useState<Transform | null>(null);

  const toGround = () => {
    const to = groundedPlace(transform);
    if (!to) return setAlready(transform);
    studio.commit(
      words.t('production.objects.toGroundStep', { name }),
      withMarker(studio.production, scene, name, to),
    );
    onAnnounce(words.t('production.objects.toGroundDone', { name }));
  };

  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (typed === null) return;
    // Left as it was: nothing to do, and no undo step.
    if (typed.trim() === name) return setTyped(null);
    const renamed = renameMarker(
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
      <div className="pr-marker-ground">
        <Button variant="quiet" icon="arrow_downward" onPress={toGround}>
          {words.t('production.objects.toGround')}
        </Button>
        <span role="status" className="pr-objects-note">
          {already === transform ? words.t('production.objects.onGround', { name }) : ''}
        </span>
      </div>
      <Button
        variant="quiet"
        icon="edit"
        onPress={() => {
          setAlready(null);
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
              field="production.objects.renameLabel"
              label={words.t('production.objects.renameLabel')}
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
