/**
 * "Choose another model" for a scene's object (07-ux section 7.2; workplan 10.14): Backstage to
 * choose from, then what changes and what goes, before anything does. What it does to the film is
 * `changeModel`'s, in `@storystage/production`.
 */
import type { NodeId } from '@storystage/ast';
import type { BackstageItem } from '@storystage/backstage';
import { canBeModel, changeModel, type ModelChange, type SceneId } from '@storystage/production';
import { newObjectType } from '@storystage/staging';
import { splitWords } from '@storystage/story-api/editing';
import { Button, Dialog } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import type { Studio } from '../studio.ts';
import { words } from '../strings.ts';
import { BackstageRail } from './BackstageRail.tsx';
import type { Thumbnails } from './BackstageThumb.tsx';
import { poseJoints } from './pose.ts';
import { refusalWords } from './refusals.ts';

export interface AnotherModelDialogProps extends Thumbnails {
  readonly studio: Studio;
  readonly scene: SceneId;
  /** The object's name in the scene. */
  readonly name: string;
  readonly catalogue: readonly BackstageItem[];
  readonly onAnnounce: (words: string) => void;
  /** Opens the Code editor at a block that doesn't fit the model. */
  readonly onReveal?: ((node: NodeId) => void) | undefined;
  readonly onClose: () => void;
}

export function AnotherModelDialog({
  studio,
  scene,
  name,
  catalogue,
  thumbnail,
  readThumbnail,
  onAnnounce,
  onReveal,
  onClose,
}: AnotherModelDialogProps) {
  const [item, setItem] = useState<BackstageItem | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const p = studio.production;
  const objects = p.scenes.find((s) => s.id === scene)?.setup.objects ?? [];
  const object = objects.find((o) => o.id === name);
  const model = object?.model;
  const old = typeof model === 'string' ? model : null;
  const now = catalogue.find((i) => i.id === old);
  const offered = catalogue.filter((i) => canBeModel(i) && i.id !== old);
  const said = useRef<HTMLParagraphElement>(null);
  // Backstage goes as the model's page comes, so focus moves to what it says.
  useEffect(() => {
    if (item) said.current?.focus();
  }, [item]);

  const result =
    item &&
    changeModel(
      p,
      scene,
      name,
      {
        item,
        now: now ?? null,
        type: newObjectType(p, { model: item.id, class: item.class, name: item.displayName }),
      },
      words.t('production.another.step', { name }),
    );

  const agree = (change: ModelChange) => {
    const done = studio.step(change.step);
    if (!done.ok) return setProblem(done.reason);
    onClose();
    onAnnounce(words.t('production.another.done', { name, model: item!.displayName }));
  };

  const notes = (change: ModelChange): string[] => {
    const joints = [...new Set(change.joints.map((j) => j.joint))];
    // As the learner reads it in the block: "left wing".
    const wordOf = new Map(
      poseJoints(object!.class, now?.joints).map((j) => [j.id as string, j.word]),
    );
    return [
      ...(change.joints.length > 0
        ? [
            words.plural('production.another.joints', change.joints.length, {
              joints: joints.map((j) => wordOf.get(j) ?? splitWords(j)).join(', '),
            }),
          ]
        : []),
      ...(change.animations.length > 0
        ? [words.plural('production.another.animations', change.animations.length)]
        : []),
      ...(change.losesPaint ? [words.t('production.another.colour')] : []),
      ...(change.losesPose === 'all'
        ? [words.t('production.another.pose')]
        : change.losesPose.length > 0
          ? [words.t('production.another.somePose')]
          : []),
      ...(change.losesPlaces ? [words.t('production.another.places')] : []),
      ...(change.frames > 0 ? [words.plural('production.another.frames', change.frames)] : []),
      ...(change.keepsDrawings ? [words.t('production.another.keepsDrawings')] : []),
      ...(objects.some((o) => o.vehicle === name) ? [words.t('production.another.riders')] : []),
    ];
  };

  const uses =
    result && !result.ok && result.refusal.code === 'blocksDontFit' ? result.refusal.uses : null;
  return (
    <Dialog
      isOpen
      title={words.t('production.another.title', { name })}
      width={item ? 560 : 720}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {!item || !result ? (
        <BackstageRail
          film={studio.session}
          catalogue={offered}
          thumbnail={thumbnail}
          readThumbnail={readThumbnail}
          canAdd={studio.readOnly === null}
          draggable={false}
          choosing={now && now.section !== 'backdrops' ? now.section : 'cast'}
          addLabel={(_, chosen) => words.t('production.another.chooseNamed', { model: chosen })}
          onUse={(chosen) => {
            setProblem(null);
            setItem(chosen);
          }}
        />
      ) : (
        <div className="pr-another">
          <p ref={said} tabIndex={-1}>
            {result.ok
              ? words.t(
                  result.change.keepsHeight
                    ? 'production.another.what'
                    : 'production.another.whatNoSize',
                  {
                    name,
                    model: item.displayName,
                  },
                )
              : uses
                ? words.plural('production.another.dontFit', uses.length, {
                    name,
                    model: item.displayName,
                  })
                : result.refusal.code === 'notThisModel' || result.refusal.code === 'blocksDontFit'
                  ? words.t('production.objects.notDone')
                  : refusalWords(result.refusal, name)}
          </p>
          {result.ok && notes(result.change).length > 0 && (
            <ul>
              {notes(result.change).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          {problem && <p role="alert">{problem}</p>}
          <div className="pr-another-buttons">
            {result.ok && (
              <Button variant="primary" onPress={() => agree(result.change)}>
                {words.t('production.another.change')}
              </Button>
            )}
            {uses?.[0] && onReveal && (
              <Button
                variant="secondary"
                icon="extension"
                onPress={() => {
                  onClose();
                  onReveal(uses[0]!);
                }}
              >
                {words.t(
                  uses.length > 1 ? 'production.another.firstBlock' : 'production.check.block',
                )}
              </Button>
            )}
            <Button variant={result.ok ? 'quiet' : 'secondary'} onPress={() => setItem(null)}>
              {words.t('production.another.back')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
