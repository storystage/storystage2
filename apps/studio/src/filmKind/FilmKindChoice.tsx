/**
 * Linear or interactive, before the Arc (10.12; decision 0097). Switching to linear first names any
 * scene that may then never play, as a linear film doesn't wait for a click or a key. Switching to
 * interactive sets the Arc to Free, for the learner to change if they like (the owner, 25 Dec).
 */
import {
  hasInteractiveBlocks,
  isInteractive,
  type FilmKind,
  type Production,
} from '@storystage/production';
import { Button, Dialog, Segmented } from '@storystage/ui';
import { useState } from 'react';
import { words } from '../strings.ts';
import { filmOfKind, viewerChoosesScene, viewerOnlyScenes } from './filmKind.ts';
import './filmKind.css';

export interface FilmKindChoiceProps {
  production: Production;
  /** One undo step. */
  onChange: (label: string, next: Production) => void;
}

export function FilmKindChoice({ production: p, onChange }: FilmKindChoiceProps) {
  const kind = isInteractive(p) ? 'interactive' : 'linear';
  // The scenes a linear film may never play, while the question is open.
  const [cutOff, setCutOff] = useState<readonly string[] | null>(null);
  // Said once, after a switch that leaves blocks doing nothing.
  const [kept, setKept] = useState(false);
  // Said once, after a switch that changed the Arc.
  const [freed, setFreed] = useState(false);
  const change = (to: FilmKind) => {
    setCutOff(null);
    setKept(to === 'linear' && hasInteractiveBlocks(p.program));
    const next = filmOfKind(p, to);
    setFreed(next.storyboard.arc !== p.storyboard.arc);
    onChange(words.t(`step.filmKind.${to}`), next);
  };
  const choose = (to: FilmKind) => {
    if (to === kind) return;
    const lost = to === 'linear' ? viewerOnlyScenes(p) : [];
    if (lost.length === 0) change(to);
    else
      setCutOff(
        lost.map((s) => {
          const n = p.manifest.runningOrder.findIndex((r) => r.scene === s) + 1;
          const heading = p.storyboard.cards.find((c) => c.id === s)?.heading.trim();
          return heading
            ? words.t('filmKind.toLinear.scene', { n, heading })
            : words.t('filmKind.toLinear.sceneOnly', { n });
        }),
      );
  };
  return (
    <div className="fk-choice">
      <span className="sb-arc-label fk-label" aria-hidden="true">
        {words.t('filmKind.label')}
      </span>
      <Segmented
        label={words.t('filmKind.label')}
        options={(['linear', 'interactive'] as const).map((id) => ({
          id,
          label: words.t(`filmKind.${id}`),
        }))}
        value={kind}
        onChange={choose}
      />
      <span className="sb-arc-parts" aria-live="polite">
        {words.t(kept && kind === 'linear' ? 'filmKind.kept' : `filmKind.${kind}.what`)}
        {kept && kind === 'linear' && viewerChoosesScene(p)
          ? ` ${words.t('filmKind.choices')}`
          : null}
        {freed && kind === 'interactive' && p.storyboard.arc.template === 'free'
          ? ` ${words.t('filmKind.arcFree')}`
          : null}
      </span>
      <Dialog
        isOpen={cutOff !== null}
        onOpenChange={(open) => !open && setCutOff(null)}
        title={words.t('filmKind.toLinear.title')}
        width={520}
      >
        {cutOff && (
          <>
            {cutOff.length === 1 ? (
              <p className="sb-dialog-text">
                {words.t('filmKind.toLinear.one', { scene: cutOff[0]! })}
              </p>
            ) : (
              <>
                <p className="sb-dialog-text">{words.t('filmKind.toLinear.many')}</p>
                <ul className="fk-scenes">
                  {cutOff.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="sb-dialog-text">{words.t('filmKind.toLinear.kept')}</p>
          </>
        )}
        <div className="sb-dialog-actions">
          <Button variant="primary" onPress={() => change('linear')}>
            {words.t('filmKind.toLinear.yes')}
          </Button>
          <Button variant="secondary" onPress={() => setCutOff(null)}>
            {words.t('filmKind.toLinear.no')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
