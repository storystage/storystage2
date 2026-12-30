/**
 * 3D text and simple shapes in Backstage, for interactive films only (the owner, 30 Dec 2026):
 * titles, scores and signs to stand on the stage, and six shapes to build with. Their two buttons
 * come after Backdrops. A shape goes in with one press; 3D text asks for its words first.
 */
import { Button, TextField } from '@storystage/ui';
import { useState, type ReactNode } from 'react';
import { words } from '../strings.ts';

/** The shapes Backstage offers. Not `billboard`: a thin box does the same (S1, 30 Dec). */
export const SHAPES = ['box', 'ball', 'cylinder', 'cone', 'disc', 'ring'] as const;
export type Shape = (typeof SHAPES)[number];

/** Each shape in line art, on a 64 by 64 square, as the frames' sketches are drawn. */
const PICTURES: Record<Shape, ReactNode> = {
  box: <path d="M12 22 32 12l20 10v22L32 54 12 44zM12 22l20 10 20-10M32 32v22" />,
  ball: (
    <>
      <circle cx="32" cy="32" r="21" />
      <path d="M11 32c0 4 9 7 21 7s21-3 21-7" />
    </>
  ),
  cylinder: (
    <>
      <ellipse cx="32" cy="17" rx="17" ry="6" />
      <path d="M15 17v30c0 3 8 6 17 6s17-3 17-6V17" />
    </>
  ),
  cone: <path d="M32 9 13 47c0 4 9 7 19 7s19-3 19-7zM13 47c0-3 9-6 19-6s19 3 19 6" />,
  disc: <ellipse cx="32" cy="34" rx="23" ry="10" />,
  ring: (
    <>
      <ellipse cx="32" cy="32" rx="23" ry="13" />
      <ellipse cx="32" cy="30" rx="12" ry="5" />
    </>
  ),
};

export function ShapePicture({ shape }: { shape: Shape }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinejoin="round"
    >
      {PICTURES[shape]}
    </svg>
  );
}

/** What the two buttons add, where they're offered. */
export interface TextAndShapesActions {
  onShape(shape: Shape): void;
  onText(text: string): void;
  /** The Add button's words, for a shape's or a text's name: "Add Ball to the scene". */
  addLabel(name: string): string;
}

export function ShapesPanel({
  canAdd,
  onShape,
  addLabel,
}: Pick<TextAndShapesActions, 'onShape' | 'addLabel'> & { canAdd: boolean }) {
  return (
    <>
      <p className="pr-backstage-note">{words.t('production.backstage.shapesHelp')}</p>
      <ul className="pr-shapes" aria-label={words.t('production.backstage.shapes')}>
        {SHAPES.map((shape) => {
          const name = words.t(`production.backstage.shape.${shape}`);
          return (
            <li key={shape} className="pr-backstage-item">
              <span className="pr-backstage-thumb">
                <ShapePicture shape={shape} />
              </span>
              <span className="pr-backstage-name">{name}</span>
              <Button
                variant="quiet"
                icon="add"
                isDisabled={!canAdd}
                aria-label={addLabel(name)}
                onPress={() => onShape(shape)}
              >
                {words.t('production.backstage.add')}
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The most letters 3D text can have (S4's `TEXT_MODEL_LENGTH`). */
const TEXT_LIMIT = 1000;

export function TextPanel({
  canAdd,
  onText,
  addLabel,
}: Pick<TextAndShapesActions, 'onText' | 'addLabel'> & { canAdd: boolean }) {
  const [typed, setTyped] = useState('');
  const add = () => {
    onText(typed);
    setTyped('');
  };
  return (
    <div className="pr-add-text">
      <p className="pr-backstage-note">{words.t('production.backstage.textHelp')}</p>
      <TextField
        multiline
        label={words.t('production.backstage.textLabel')}
        placeholder={words.t('production.backstage.textPlaceholder')}
        value={typed}
        onChange={setTyped}
        maxLength={TEXT_LIMIT}
        isDisabled={!canAdd}
      />
      <div>
        <Button
          variant="secondary"
          icon="add"
          isDisabled={!canAdd || typed.trim() === ''}
          onPress={add}
        >
          {addLabel(words.t('production.backstage.text'))}
        </Button>
      </div>
    </div>
  );
}
