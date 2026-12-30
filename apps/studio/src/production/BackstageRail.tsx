/**
 * Backstage on the Production stage (`07-ux.md` section 7.1; decision 0058): a rail of Cast,
 * Props, Set and Backdrops, each opening a panel over the scene view, searchable across all four.
 * Choosing a model and pressing Enter (or Add) puts it on the ground in front of the camera,
 * facing it, as one undo step ("Add owl"); choosing a backdrop sets the scene's ground, sky or
 * lighting. Dragging onto the stage itself waits on the stage's editing contract (S3).
 */
import type { BackstageItem, Section } from '@storystage/backstage';
import { Button, Icon, type IconName } from '@storystage/ui';
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  GridList,
  GridListItem,
  Input,
  Label,
  SearchField,
  Size,
  ToggleButton,
  Virtualizer,
  useDragAndDrop,
} from 'react-aria-components';
import { words } from '../strings.ts';
import { BackstageThumb, type Thumbnails } from './BackstageThumb.tsx';
import { BillboardCard, billboardFound, type BillboardAction } from './BillboardCard.tsx';
import { LooksDialog } from './LooksDialog.tsx';
import { cardsOf, picksOf, type BackstageCard } from './looks.ts';
import { NearLayout } from './nearLayout.ts';
import {
  ShapesPanel,
  TextOrShapesFound,
  TextPanel,
  textOrShapesFound,
  type TextAndShapesActions,
  type TextOrShapes,
} from './TextAndShapes.tsx';

/** A Backstage item dragged from the rail: its id. */
export const MODEL_DRAG_TYPE = 'application/x-storystage-model';

const SECTIONS: readonly { id: Section; icon: IconName }[] = [
  { id: 'cast', icon: 'groups' },
  { id: 'props', icon: 'category' },
  { id: 'set', icon: 'landscape' },
  { id: 'backdrops', icon: 'flip_to_back' },
];
/** For an interactive film, after the four. */
const TEXT_AND_SHAPES: readonly { id: TextOrShapes; icon: IconName }[] = [
  { id: 'text', icon: 'title' },
  { id: 'shapes', icon: 'deployed_code' },
];

/** Whether an item matches a search: its name, description or themes. */
const matches = (item: BackstageItem, search: string) => {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return [item.displayName, item.description ?? '', ...item.themes].some((t) =>
    t.toLowerCase().includes(q),
  );
};

/**
 * Only the cards near the ones on screen are drawn: drawing a whole section of several hundred took
 * seconds on a slow computer. A card is at least this big; each row is as tall as its tallest card.
 */
const CARDS = { minItemSize: new Size(150, 210), minSpace: new Size(6, 6) };
/** About as many as are drawn at once. With more, a search says it can be narrowed. */
const DRAWN_AT_ONCE = 6;

export interface BackstageRailProps extends Thumbnails {
  /** The open film, which keeps the looks picked in it: its session. */
  readonly film: object;
  readonly catalogue: readonly BackstageItem[];
  /** Add a model to the scene, or set a backdrop. */
  onUse(item: BackstageItem): void;
  /** False for a read-only film, or before the scene can be set: nothing is added. */
  readonly canAdd: boolean;
  /** The Add button's words, when they aren't "Add Owl to the scene" (the Storyboard's). */
  addLabel?(item: BackstageItem, name: string): string;
  /** Under the items: the Storyboard's "Can't find it?". */
  readonly footer?: ReactNode;
  /**
   * To choose one model in a dialog: the panel is open from the start, at this section, and stays
   * open. There's no Backdrops, and the button says Choose.
   */
  readonly choosing?: Exclude<Section, 'backdrops'>;
  /** Items drag onto the scene view. Off where there's nowhere to drop them. Default true. */
  readonly draggable?: boolean;
  /** 3D text and 3D shapes: given in an interactive film only. */
  readonly textAndShapes?: TextAndShapesActions | undefined;
  /** A billboard, under Set in any film. */
  readonly billboard?: BillboardAction | undefined;
}

export function BackstageRail({
  film,
  catalogue,
  thumbnail,
  readThumbnail,
  onUse,
  canAdd,
  addLabel,
  footer,
  choosing,
  draggable = true,
  textAndShapes,
  billboard,
}: BackstageRailProps) {
  const [open, setOpen] = useState<Section | TextOrShapes | null>(choosing ?? null);
  const [search, setSearch] = useState('');
  // Searching looks across all four sections (decision 0058); otherwise the open one.
  // The box shows each letter at once; the list follows when it's ready.
  const looked = useDeferredValue(search);
  // A model with several looks has one card, which opens them (0096).
  const [looksOf, setLooksOf] = useState<BackstageCard | null>(null);
  /** The button that opened them, until a look is added. */
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (!looksOf) return;
    // Focus goes back to the card without scrolling to it, and the panel can have changed shape
    // meanwhile, as when a tablet is turned: once focus is back, the card is brought into view.
    // Closed with nothing added, focus goes on to the button that opened the looks (D).
    return () => {
      const bringBack = () => {
        const card = document.activeElement?.closest('.pr-backstage-item');
        const button = opener.current;
        if (button instanceof HTMLElement && card?.contains(button))
          button.focus({ preventScroll: true });
        card?.scrollIntoView({ block: 'nearest' });
      };
      // It comes back on a drawn frame, however long that takes: a wait of a fixed length missed it
      // on a slow computer, and left the card focused but out of sight.
      document.addEventListener('focusin', () => requestAnimationFrame(bringBack), { once: true });
    };
  }, [looksOf]);
  const picks = picksOf(film);
  const picked = useSyncExternalStore(picks.subscribe, picks.get);
  const openLooks = useCallback((card: BackstageCard, button: Element) => {
    opener.current = button;
    setLooksOf(card);
  }, []);
  const shown = useMemo(
    () =>
      cardsOf(catalogue, (i) => (looked.trim() ? matches(i, looked) : i.section === open), picked),
    [catalogue, looked, open, picked],
  );
  const countId = useId();
  const count = shown.length;
  // They're nowhere in a dialog that chooses a model.
  const alsoFound = choosing ? [] : textOrShapesFound(looked);
  const board =
    billboard && !choosing && (looked.trim() ? billboardFound(looked) : open === 'set')
      ? billboard
      : null;
  const line = looked.trim()
    ? count > DRAWN_AT_ONCE
      ? 'foundMany'
      : 'found'
    : open === 'backdrops'
      ? 'countBackdrops'
      : 'count';
  return (
    <div className={choosing ? 'pr-rail-area pr-rail-choosing' : 'pr-rail-area'}>
      <nav className="pr-rail" aria-label={words.t('production.backstage')}>
        {[
          ...SECTIONS.filter((s) => !choosing || s.id !== 'backdrops'),
          ...(textAndShapes ? TEXT_AND_SHAPES : []),
        ].map((s) => (
          <ToggleButton
            key={s.id}
            className="pr-rail-button"
            isSelected={open === s.id}
            onChange={(on) => {
              setOpen(on || choosing ? s.id : null);
              setSearch('');
            }}
          >
            <Icon name={s.icon} size={24} />
            <span>{words.t(`production.backstage.${s.id}`)}</span>
          </ToggleButton>
        ))}
      </nav>
      {open && (
        <section className="pr-backstage" aria-label={words.t(`production.backstage.${open}`)}>
          <div className="pr-backstage-head">
            <SearchField className="pr-backstage-search" value={search} onChange={setSearch}>
              <Label className="ss-visually-hidden">{words.t('production.backstage.search')}</Label>
              <Input
                className="ss-input"
                placeholder={words.t('production.backstage.searchPlaceholder')}
              />
            </SearchField>
            {!choosing && (
              <Button
                variant="quiet"
                icon="close"
                aria-label={words.t('production.backstage.close')}
                onPress={() => setOpen(null)}
              />
            )}
          </div>
          <TextOrShapesFound
            found={alsoFound}
            onOpen={
              textAndShapes
                ? (which) => {
                    setOpen(which);
                    setSearch('');
                  }
                : null
            }
          />
          {board && <BillboardCard canAdd={canAdd} action={board} />}
          {textAndShapes && open === 'text' && !looked.trim() ? (
            <TextPanel canAdd={canAdd} actions={textAndShapes} />
          ) : textAndShapes && open === 'shapes' && !looked.trim() ? (
            <ShapesPanel canAdd={canAdd} actions={textAndShapes} />
          ) : shown.length === 0 ? (
            alsoFound.length === 0 &&
            !board && (
              <p className="pr-backstage-note">
                {catalogue.length === 0
                  ? words.t('production.backstage.empty')
                  : words.t('production.backstage.none')}
              </p>
            )
          ) : (
            <>
              {/* Only some cards are on the page at a time, so someone reading or swiping through
                  them with a screen reader is told first how many there are (D, 7.8). */}
              {count > 1 && (
                <p id={countId} className="pr-backstage-count ss-visually-hidden">
                  {words.t(`production.backstage.${line}`, { count })}
                </p>
              )}
              <Cards
                describedBy={count > 1 ? countId : undefined}
                label={words.t(`production.backstage.${open}`)}
                cards={shown}
                thumbnail={thumbnail}
                readThumbnail={readThumbnail}
                onUse={onUse}
                onLooks={openLooks}
                canAdd={canAdd}
                addLabel={addLabel}
                choosing={choosing !== undefined}
                draggable={draggable}
              />
            </>
          )}
          {open !== 'text' && open !== 'shapes' && footer}
        </section>
      )}
      {looksOf && (
        <LooksDialog
          card={looksOf}
          thumbnail={thumbnail}
          readThumbnail={readThumbnail}
          addLabel={addLabel ?? addWords}
          onUse={(item) => {
            opener.current = null;
            // The card shows it from now on, and Add adds it (the owner, 27 Dec).
            picks.pick(looksOf, item);
            onUse(item);
          }}
          onClose={() => setLooksOf(null)}
        />
      )}
    </div>
  );
}

const verbOf = (item: BackstageItem) => (item.section === 'backdrops' ? 'use' : 'add');
const addWords = (item: BackstageItem, name: string) =>
  words.t(`production.backstage.${verbOf(item)}Named`, { name });

/** The cards themselves, drawn again only when what they show or do changes. */
const Cards = memo(function Cards({
  label,
  describedBy,
  cards,
  thumbnail,
  readThumbnail,
  onUse,
  onLooks,
  canAdd,
  addLabel = addWords,
  choosing,
  draggable,
}: Pick<BackstageRailProps, 'thumbnail' | 'readThumbnail' | 'onUse' | 'canAdd'> & {
  label: string;
  describedBy: string | undefined;
  cards: readonly BackstageCard[];
  onLooks(card: BackstageCard, button: Element): void;
  addLabel: BackstageRailProps['addLabel'];
  choosing: boolean;
  draggable: boolean;
}) {
  const items = useMemo(() => cards.map((c) => ({ ...c, id: c.key })), [cards]);
  // An item dragged onto the scene view lands where it's dropped (07-ux section 7.2).
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) =>
      items
        .filter((i) => [...keys].includes(i.id))
        .map(({ item }) => ({ [MODEL_DRAG_TYPE]: item.id, 'text/plain': item.displayName })),
    getAllowedDropOperations: () => ['copy'],
  });
  return (
    <Virtualizer layout={NearLayout} layoutOptions={CARDS} shouldObserveItemSize>
      <GridList
        className="pr-backstage-items"
        aria-label={label}
        aria-describedby={describedBy}
        items={items}
        // Rows are drawn again when what they do changes: a cached row would add to the
        // film as it was, losing what was added since.
        dependencies={[onUse, addLabel, canAdd, draggable, thumbnail, readThumbnail]}
        layout="grid"
        disabledBehavior="all"
        disabledKeys={canAdd ? [] : items.map((i) => i.id)}
        {...(canAdd && draggable ? { dragAndDropHooks } : {})}
        onAction={(key) => {
          const card = items.find((i) => i.id === key);
          if (card && canAdd) onUse(card.item);
        }}
      >
        {(card) => {
          const { item, name, model, looks } = card;
          return (
            <GridListItem className="pr-backstage-item" textValue={name}>
              <BackstageThumb id={item.id} thumbnail={thumbnail} readThumbnail={readThumbnail} />
              {canAdd && draggable && (
                <Button
                  slot="drag"
                  variant="quiet"
                  icon="drag_indicator"
                  aria-label={words.t('production.backstage.dragNamed', { name })}
                />
              )}
              <span className="pr-backstage-name">{name}</span>
              {looks.length > 0 && (
                <Button
                  slot={null}
                  variant="quiet"
                  icon="grid_view"
                  isDisabled={!canAdd}
                  aria-label={words.t('production.backstage.looksNamed', {
                    count: looks.length,
                    name: model,
                  })}
                  onPress={(e) => onLooks(card, e.target)}
                >
                  {words.t('production.backstage.looks', { count: looks.length })}
                </Button>
              )}
              <Button
                slot={null}
                variant="quiet"
                {...(choosing ? {} : { icon: 'add' })}
                isDisabled={!canAdd}
                aria-label={addLabel(item, name)}
                onPress={() => onUse(item)}
              >
                {words.t(`production.backstage.${choosing ? 'choose' : verbOf(item)}`)}
              </Button>
            </GridListItem>
          );
        }}
      </GridList>
    </Virtualizer>
  );
});
