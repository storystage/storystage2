/**
 * A billboard in Backstage, first under Set (the owner, 30 Dec 2026): in a linear film as in an
 * interactive one, as a painting or a sign belongs in both.
 */
import { Button } from '@storystage/ui';
import { ShapePicture } from '../storyboard/ShapePicture.tsx';
import { words } from '../strings.ts';

export interface BillboardAction {
  /** Its Add button, for a screen reader: "Add a billboard to the scene". */
  readonly label: string;
  onAdd(): void;
}

/** Whether a search is after one, by its name or by what it's for: "poster". */
export function billboardFound(search: string): boolean {
  const q = search.trim().toLowerCase();
  return (
    q.length >= 3 &&
    `${words.t('production.backstage.shape.billboard')} ${words.t('production.backstage.billboardFor')}`
      .toLowerCase()
      .split(' ')
      .some((w) => w.startsWith(q))
  );
}

export function BillboardCard({ canAdd, action }: { canAdd: boolean; action: BillboardAction }) {
  const name = words.t('production.backstage.shape.billboard');
  return (
    <section className="pr-board-card" aria-label={name}>
      <span className="pr-board-thumb">
        <ShapePicture shape="billboard" />
      </span>
      <span className="pr-board-words">
        <span className="pr-backstage-name">{name}</span>
        <span className="pr-backstage-note">{words.t('production.backstage.billboardHelp')}</span>
      </span>
      <Button
        variant="quiet"
        icon="add"
        isDisabled={!canAdd}
        aria-label={action.label}
        onPress={() => action.onAdd()}
      >
        {words.t('production.backstage.add')}
      </Button>
    </section>
  );
}
