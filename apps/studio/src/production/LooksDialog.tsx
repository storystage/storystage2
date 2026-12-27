/**
 * A model's looks (`07-ux.md` section 7.1; decision 0096), as a grid of named pictures: choosing
 * one adds it. Alice's ground pieces come in 120, so only those near the ones on screen are drawn.
 */
import type { BackstageItem } from '@storystage/backstage';
import { Dialog, TextField } from '@storystage/ui';
import { useId, useState } from 'react';
import { GridList, GridListItem, Size, Virtualizer } from 'react-aria-components';
import { words } from '../strings.ts';
import { BackstageThumb, type Thumbnails } from './BackstageThumb.tsx';
import type { BackstageCard } from './looks.ts';
import { NearLayout } from './nearLayout.ts';

const PICTURES = { minItemSize: new Size(130, 150), minSpace: new Size(8, 8) };
/** Up to this many are all drawn, so nothing is missed; with more, there's a box to find one. */
const ALL_DRAWN = 12;

export interface LooksDialogProps extends Thumbnails {
  readonly card: BackstageCard;
  /** What choosing a look does, in words: "Add Dragon, green to the scene". */
  addLabel(item: BackstageItem, name: string): string;
  onUse(item: BackstageItem): void;
  onClose(): void;
}

export function LooksDialog({
  card,
  thumbnail,
  readThumbnail,
  addLabel,
  onUse,
  onClose,
}: LooksDialogProps) {
  const [query, setQuery] = useState('');
  const lineId = useId();
  const q = query.trim().toLowerCase();
  const found = card.looks
    .filter((l) => l.name.toLowerCase().includes(q))
    .map((l) => ({ ...l, id: l.item.id }));
  const title = words.t('production.backstage.looksTitle', {
    name: card.model,
    count: card.looks.length,
  });
  const many = found.length > ALL_DRAWN;
  // What a screen reader is told before the pictures, as in Backstage's panel.
  const line = !q
    ? many && 'looksCount'
    : found.length > 1 && (many ? 'looksFoundMany' : 'looksFound');
  const pictures = (
    <GridList
      className={`pr-backstage-items pr-looks${many ? '' : ' pr-looks-few'}`}
      aria-label={title}
      aria-describedby={line ? lineId : undefined}
      items={found}
      layout="grid"
      onAction={(key) => {
        const look = found.find((l) => l.id === key);
        if (!look) return;
        onClose();
        onUse(look.item);
      }}
    >
      {(look) => (
        <GridListItem
          className="pr-backstage-item"
          // Typing goes to a look by its own name; a screen reader hears what it does.
          textValue={look.name}
          aria-label={addLabel(look.item, look.item.displayName)}
        >
          <BackstageThumb id={look.item.id} thumbnail={thumbnail} readThumbnail={readThumbnail} />
          <span className="pr-backstage-name">{look.name}</span>
        </GridListItem>
      )}
    </GridList>
  );
  return (
    <Dialog
      isOpen
      title={title}
      width={640}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {card.looks.length > ALL_DRAWN && (
        <TextField
          label={words.t('production.backstage.looksFind')}
          type="search"
          value={query}
          onChange={setQuery}
        />
      )}
      <p className="pr-backstage-note" role="status" hidden={found.length > 0}>
        {found.length === 0 && words.t('production.backstage.looksNone')}
      </p>
      {line && (
        <p id={lineId} className="pr-backstage-count ss-visually-hidden">
          {words.t(`production.backstage.${line}`, { count: found.length })}
        </p>
      )}
      {many ? (
        <Virtualizer layout={NearLayout} layoutOptions={PICTURES} shouldObserveItemSize>
          {pictures}
        </Virtualizer>
      ) : (
        found.length > 0 && pictures
      )}
    </Dialog>
  );
}
