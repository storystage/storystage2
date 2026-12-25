/**
 * Linear or interactive, beside the Arc (10.12; decision 0097). Switching to linear first names any
 * scene that only a click or a key can reach, as a linear film never plays it.
 */
import type { Production } from '@storystage/production';
import { Button, Dialog, Segmented } from '@storystage/ui';
import { useState } from 'react';
import { listWords } from '../production/inputWords.ts';
import { words } from '../strings.ts';
import { filmKind, setFilmKind, viewerOnlyScenes, type FilmKind } from './filmKind.ts';
import './filmKind.css';

export interface FilmKindChoiceProps {
  production: Production;
  /** One undo step. */
  onChange: (label: string, next: Production) => void;
}

export function FilmKindChoice({ production: p, onChange }: FilmKindChoiceProps) {
  const kind = filmKind(p);
  // The scenes' places in the film, while the question is open.
  const [cutOff, setCutOff] = useState<readonly string[] | null>(null);
  const change = (to: FilmKind) => {
    setCutOff(null);
    onChange(words.t(`step.filmKind.${to}`), setFilmKind(p, to));
  };
  const choose = (to: FilmKind) => {
    if (to === kind) return;
    const lost = to === 'linear' ? viewerOnlyScenes(p) : [];
    if (lost.length === 0) change(to);
    else
      setCutOff(
        lost.map((s) => String(p.manifest.runningOrder.findIndex((r) => r.scene === s) + 1)),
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
      <span className="sb-arc-parts">{words.t(`filmKind.${kind}.what`)}</span>
      <Dialog
        isOpen={cutOff !== null}
        onOpenChange={(open) => !open && setCutOff(null)}
        title={words.t('filmKind.toLinear.title')}
        width={520}
      >
        {cutOff && (
          <p className="sb-dialog-text">
            {cutOff.length === 1
              ? words.t('filmKind.toLinear.one', { n: cutOff[0]! })
              : words.t('filmKind.toLinear.many', { list: listWords(cutOff) })}
          </p>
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
