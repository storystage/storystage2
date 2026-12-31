/**
 * What only a simple shape or 3D text has in Objects in this scene (the owner, 30 Dec 2026): a
 * shape's sides in metres, in place of Size, and the words 3D text
 * says when the scene starts. Each run of typing is one undo step.
 */
import { withObject, type SceneId } from '@storystage/production';
import {
  STARTING_SIZE,
  TEXT_MODEL_LENGTH,
  shapeOf,
  type SceneObjectSetup,
  type StandInShape,
  type Vec3,
} from '@storystage/story-api';
import { useRef } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { NumberBox } from './NumberBox.tsx';

type Side = 'width' | 'height' | 'depth' | 'across' | 'thickness';
/** Each shape's boxes, and which ways of its size each one is. */
const SIDES: Partial<Record<StandInShape, readonly (readonly [Side, readonly (keyof Vec3)[]])[]>> =
  {
    box: [
      ['width', ['x']],
      ['height', ['y']],
      ['depth', ['z']],
    ],
    ball: [['across', ['x', 'y', 'z']]],
    cylinder: [
      ['across', ['x', 'z']],
      ['height', ['y']],
    ],
    cone: [
      ['across', ['x', 'z']],
      ['height', ['y']],
    ],
    disc: [['across', ['x', 'z']]],
    ring: [
      ['across', ['x', 'z']],
      ['thickness', ['y']],
    ],
    billboard: [
      ['width', ['x']],
      ['height', ['y']],
      ['thickness', ['z']],
    ],
  };
/** In metres: from a coin to a field. */
export const SIDE_LIMITS = { min: 0.01, max: 100, step: 0.1 };
/** A board starts 1 cm thick. */
const THICKNESS_STEP = 0.01;

/** An object's shape, or `null` for a model or a labelled outline. */
export const shapeOfObject = (o: SceneObjectSetup): StandInShape | null =>
  typeof o.model === 'string'
    ? null
    : // An older film's billboard, from an Alice world, doesn't say its shape.
      o.class === 'Billboard'
      ? 'billboard'
      : shapeOf(o.model);

/** Whether an object has boxes for its own sides, in place of Size. */
export function hasSides(o: SceneObjectSetup): boolean {
  const shape = shapeOfObject(o);
  return shape !== null && SIDES[shape] !== undefined;
}

/** What the list calls a shape or 3D text beside its name: "Ball", "3D text". `null` for others. */
export function shapeName(o: SceneObjectSetup): string | null {
  if (o.class === 'Text') return words.t('production.backstage.text');
  const shape = shapeOfObject(o);
  return shape && shape !== 'text' ? words.t(`production.backstage.shape.${shape}`) : null;
}

interface Props {
  readonly studio: Studio;
  readonly scene: SceneId;
  readonly object: SceneObjectSetup;
}

export function ShapeSides({ studio, scene, object }: Props) {
  const shape = shapeOfObject(object);
  if (typeof object.model === 'string' || shape === null) return null;
  const size = object.model.size ?? STARTING_SIZE[shape];
  const { scale } = object.transform;
  return (SIDES[shape] ?? []).map(([side, ways]) => {
    const way = ways[0]!;
    // As big as it is on the stage, with its Size counted in.
    const now = Math.round(size[way] * scale[way] * 1e6) / 1e6;
    return (
      <NumberBox
        key={`${object.id}-${side}`}
        label={words.t(`production.objects.side.${side}`)}
        value={now}
        limits={{
          ...SIDE_LIMITS,
          ...(shape === 'billboard' && side === 'thickness' ? { step: THICKNESS_STEP } : {}),
          min: Math.min(SIDE_LIMITS.min, now),
          max: Math.max(SIDE_LIMITS.max, now),
        }}
        isDisabled={studio.readOnly !== null}
        onChange={(value) => {
          const next = { ...size };
          for (const w of ways) next[w] = value / scale[w];
          const changed = withObject(studio.production, scene, object.id, { size: next });
          if ('code' in changed) return;
          studio.commit(
            words.t('production.objects.sidesStep', { name: object.id }),
            changed,
            `object:${scene}:${object.id}:${side}`,
          );
        }}
        onDone={() => studio.seal()}
      />
    );
  });
}

export function TextWords({
  studio,
  scene,
  object,
  onAnnounce,
}: Props & { onAnnounce: (words: string) => void }) {
  const before = useRef<string | null>(null);
  const said = object.text ?? '';
  return (
    <div
      className="pr-object-words"
      onFocus={() => (before.current ??= said)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        const was = before.current;
        before.current = null;
        studio.seal();
        if (was !== null && was !== said && said !== '')
          onAnnounce(
            words.t('production.objects.nowSays', { name: object.id, words: shortened(said) }),
          );
      }}
    >
      <SpokenField
        field={`object-words-${scene}-${object.id}`}
        multiline
        label={words.t('production.objects.words')}
        {...(object.text === '' ? { description: words.t('production.objects.wordsNone') } : {})}
        value={said}
        maxLength={TEXT_MODEL_LENGTH}
        isDisabled={studio.readOnly !== null}
        onChange={(text) => {
          const changed = withObject(studio.production, scene, object.id, { text });
          if ('code' in changed) return;
          studio.commit(
            words.t('production.objects.wordsStep', { name: object.id }),
            changed,
            `object:${scene}:${object.id}:words`,
          );
        }}
      />
    </div>
  );
}

/** Words for a screen reader: the first 100 characters are enough (D). */
export const shortened = (text: string): string =>
  text.length > 100 ? `${text.slice(0, 100)}…` : text;
