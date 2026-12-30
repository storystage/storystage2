/**
 * 3D text and simple shapes in Backstage, for interactive films only (the owner, 30 Dec 2026):
 * signs, clues and scores to stand in the scene, and six shapes to build with. Their two buttons
 * come after Backdrops. A shape goes in with one press; 3D text asks for its words first. A linear
 * film has no buttons, and a search there says what they're for.
 */
import { Button } from '@storystage/ui';
import { useState } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { SHAPES, ShapePicture, type Shape } from '../storyboard/ShapePicture.tsx';
import { words } from '../strings.ts';

/** What the two buttons add, where they're offered. */
export interface TextAndShapesActions {
  onShape(shape: Shape): void;
  /** Adds 3D text that says this. */
  onText(text: string): void;
  /** A shape's Add button, for a screen reader: "Add a ball to the scene". */
  shapeLabel(shape: string): string;
  /** 3D text's button: "Add 3D text to the scene". */
  readonly textLabel: string;
  /** The most characters, and what to say at that many. */
  readonly textLimit: number;
  readonly textAtLimit: string;
  /** On several lines, where there's room for them. */
  readonly multiline: boolean;
}

export type TextOrShapes = 'text' | 'shapes';

/** Which of the two a search is after: "3D text" by its name, and a shape by its own. */
export function textOrShapesFound(search: string): readonly TextOrShapes[] {
  const q = search.trim().toLowerCase();
  if (q.length < 3) return [];
  const named = (names: readonly string[]) =>
    names.some((n) =>
      n
        .toLowerCase()
        .split(' ')
        .concat(n.toLowerCase())
        .some((w) => w.startsWith(q)),
    );
  return [
    ...(named([words.t('production.backstage.text')]) ? (['text'] as const) : []),
    ...(named([
      words.t('production.backstage.shapes'),
      ...SHAPES.map((s) => words.t(`production.backstage.shape.${s}`)),
    ])
      ? (['shapes'] as const)
      : []),
  ];
}

/** Above what a search found: a way to 3D text or 3D shapes, or, in a linear film, why not. */
export function TextOrShapesFound({
  found,
  onOpen,
}: {
  found: readonly TextOrShapes[];
  /** Left out in a linear film. */
  onOpen: ((which: TextOrShapes) => void) | null;
}) {
  return found.map((which) =>
    onOpen ? (
      <div key={which}>
        <Button
          variant="secondary"
          icon={which === 'text' ? 'title' : 'deployed_code'}
          onPress={() => onOpen(which)}
        >
          {words.t(`production.backstage.goTo.${which}`)}
        </Button>
      </div>
    ) : (
      <p key={which} className="pr-backstage-note">
        {words.t(`production.backstage.notLinear.${which}`)}
      </p>
    ),
  );
}

export function ShapesPanel({
  canAdd,
  actions,
}: {
  canAdd: boolean;
  actions: TextAndShapesActions;
}) {
  return (
    <>
      <p className="pr-backstage-note">{words.t('production.backstage.shapesHelp')}</p>
      <ul className="pr-shapes" aria-label={words.t('production.backstage.shapes')}>
        {SHAPES.map((shape) => (
          <li key={shape} className="pr-backstage-item">
            <span className="pr-backstage-thumb">
              <ShapePicture shape={shape} />
            </span>
            <span className="pr-backstage-name">
              {words.t(`production.backstage.shape.${shape}`)}
            </span>
            <Button
              variant="quiet"
              icon="add"
              isDisabled={!canAdd}
              aria-label={actions.shapeLabel(words.t(`production.backstage.a.${shape}`))}
              onPress={() => actions.onShape(shape)}
            >
              {words.t('production.backstage.add')}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** How near the limit the count of what's left shows. */
const NEARLY = 50;

export function TextPanel({ canAdd, actions }: { canAdd: boolean; actions: TextAndShapesActions }) {
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState(false);
  const left = actions.textLimit - typed.length;
  const add = () => {
    if (typed.trim() === '') return setProblem(true);
    actions.onText(typed.trim());
    setTyped('');
  };
  return (
    <form
      className="pr-add-text"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <p className="pr-backstage-note">{words.t('production.backstage.textHelp')}</p>
      <SpokenField
        field="backstage-text"
        multiline={actions.multiline}
        label={words.t('production.backstage.textLabel')}
        placeholder={words.t('production.backstage.textPlaceholder')}
        value={typed}
        onChange={(v) => {
          setTyped(v);
          setProblem(false);
        }}
        maxLength={actions.textLimit}
        isDisabled={!canAdd}
      />
      {left <= NEARLY && (
        <p className="pr-backstage-note">
          {left > 0 ? words.t('production.backstage.textLeft', { left }) : actions.textAtLimit}
        </p>
      )}
      {problem && (
        <p className="pr-backstage-note" role="alert">
          {words.t('production.backstage.textEmpty')}
        </p>
      )}
      <div>
        <Button type="submit" variant="secondary" icon="add" isDisabled={!canAdd}>
          {actions.textLabel}
        </Button>
      </div>
    </form>
  );
}
