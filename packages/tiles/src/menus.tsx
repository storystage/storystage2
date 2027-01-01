/**
 * The cascade on a value pill, "Other number…", and "add detail ▾" (spec 14, 2.3 and 3e), with
 * React Aria's menus, so arrows, Enter, Escape and submenus behave as screen readers expect.
 * They open in a portal, outside the editor's root, so each carries the tile colours itself.
 * React Aria draws a menu's popover as a dialog, so each popover is named as its menu is
 * (axe's aria-dialog-name).
 */
import { idMinter, indexProgram } from '@storystage/ast';
import type { Expression, NodeId, Program } from '@storystage/ast';
import { colourFromCode } from '@storystage/story-api';
import {
  answerAt,
  cascadeFor,
  colourCodeAt,
  colourWords,
  describer,
  detailsToAdd,
  isJoint,
  menuFor,
  noteAt,
  type MenuAction,
  type Ask,
  type CascadeOptions,
  type Choice,
  type ChoicePicture,
  type NameInScope,
  type ReferenceType,
  type ValuePlace,
  VARIABLE_TYPES,
  wantedAt,
  word,
} from '@storystage/story-api/editing';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Button,
  Dialog,
  Input,
  Label,
  Menu,
  MenuItem,
  Popover,
  Radio,
  RadioGroup,
  SubmenuTrigger,
  Text,
  TextField,
} from 'react-aria-components';
import { tileVariables } from './tokens.ts';
import { Arrow } from './arrow.tsx';
import { t } from './words.ts';

/** The kinds of value a new variable may hold. */
export type VariableType = (typeof VARIABLE_TYPES)[number];

interface Anchored {
  /** The pill or button the menu opens from. */
  readonly anchor: Element;
  /**
   * Closed without a choice: Escape, or a click outside. Not called after a choice, an ask or
   * a removal, so a caller never has to tell React Aria's own close from the learner's.
   */
  readonly onClose: () => void;
}

/**
 * A menu's `onClose`, and a way to mark that an item has acted: React Aria closes a menu after
 * its action, and that close isn't the learner's.
 */
function useCloseUnlessActed(onClose: () => void) {
  const acted = useRef(false);
  return {
    acted: () => void (acted.current = true),
    closed: () => {
      if (!acted.current) onClose();
    },
  };
}

/**
 * Puts focus on the item a menu opens on. React Aria marks that item, but leaves focus on the menu
 * when it was opened by a key's or a screen reader's click, or as another menu closed: then Enter
 * chose nothing. Two frames on, React Aria has moved focus where it's going to.
 */
function useItemFocus() {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const list = menu.current;
        const active = document.activeElement;
        if (!list || !active) return;
        if (active === list) list.querySelector<HTMLElement>('[data-focused]')?.focus();
        // Or on the box around it, which takes it when the menu has a line above its choices. The item
        // to open on is then the one Tab would reach.
        else if (active !== document.body && active.contains(list))
          (
            list.querySelector<HTMLElement>('[role^="menuitem"][tabindex="0"]') ??
            list.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled])')
          )?.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return menu;
}

/**
 * Puts focus in a box's field as it opens, if React Aria hasn't. In the Claude app's browser
 * (28 Dec 2026) the second "Other words…" in a row left focus on the box, so what was typed went
 * nowhere. Edge didn't do it, so no test can show it.
 */
function useFieldFocus() {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const box = field.current?.closest('.tl-ask');
        if (box && !box.contains(document.activeElement)) field.current!.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return field;
}

/** Everything a menu's popover takes but its anchor, which is passed straight in as `triggerRef`. */
const popoverProps = (onClose: () => void) =>
  ({
    isOpen: true,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
    placement: 'bottom start',
    shouldFlip: true,
    className: 'tl-popover',
    style: tileVariables(),
  }) as const;

const REMOVE = 'remove';

export interface ValueMenuProps extends Anchored {
  readonly program: Program;
  readonly place: ValuePlace;
  /** What the value is for, in words ("amount"): the menu's name. */
  readonly label: string;
  readonly options?: CascadeOptions;
  /** For a detail's pill: offers taking the detail out. */
  readonly detail?: string;
  /** The words of the value there now, which the menu marks as chosen and opens on. */
  readonly current?: string;
  readonly onChoose: (value: Expression) => void;
  readonly onAsk: (ask: Ask) => void;
  /**
   * "From the shelf…" was chosen: the editor opens the studio's picker (`pickReference`). Without
   * it the menu doesn't offer the item, so an editor that can't open the picker never shows it.
   */
  readonly onPick?: (type: ReferenceType) => void;
  readonly onRemoveDetail?: () => void;
  /** For one of a list's items: offers taking it out (the owner, 24 Nov 2026). */
  readonly onRemoveItem?: () => void;
  /**
   * Offers the maths and tests ("??? + ???", "??? = ???", "not ???", "??? joined to ???"; 7.18),
   * for an editor that then asks for their sides (`emptySlots`), as Tiles does. Off, they're left
   * out, so an editor that can't yet ask never puts in an empty one.
   */
  readonly offerMaths?: boolean;
}

/** The kinds the maths, chance, tests and "an item of squares" put in, each with a value to ask for. */
const OPERATORS: ReadonlySet<string> = new Set([
  'arithmetic',
  'compare',
  'logic',
  'not',
  'join',
  'randomNumber',
  'randomItem',
  'arrayItem',
]);

/** `choices` without the maths and tests, and without a group they leave empty. */
function withoutOperators(choices: readonly Choice[]): Choice[] {
  return choices.flatMap((c) => {
    if (c.value && OPERATORS.has(c.value.kind)) return [];
    if (!c.choices || c.value) return [c];
    const inner = withoutOperators(c.choices);
    return inner.length > 0 ? [{ ...c, choices: inner }] : [];
  });
}

/**
 * The way to the value there now: its place in the menu, or its group's place and then its own
 * ("chop" is in "work and tools"). One outside the groups comes first. Null if it isn't there.
 */
function wayTo(
  choices: readonly Choice[],
  words: string,
  wordsOf: (value: Expression) => string,
): readonly number[] | null {
  // A joint is "head" in its object's menu, and "cat’s head" where it's used.
  const here = choices.findIndex(
    (c) => c.value && (isJoint(c.value) ? wordsOf(c.value) : c.words) === words,
  );
  if (here >= 0) return [here];
  for (const [i, c] of choices.entries()) {
    const inside = c.choices ? wayTo(c.choices, words, wordsOf) : null;
    if (inside) return [i, ...inside];
  }
  return null;
}

/**
 * A choice's picture, before its words. The words name the choice, so `alt` is empty, or a screen
 * reader would say them twice. It moves only while `playing`: a whole menu of moving pictures is
 * too much for some learners (WCAG 2.2.2). That follows the focus, which the pointer takes with it,
 * and not the pointer as well, or two would move once the arrow keys leave the pointer behind. With reduced motion the browser never takes the moving
 * one, even if the setting changes while the menu is open.
 */
function Picture({ picture, playing }: { picture: ChoicePicture; playing: boolean }) {
  return (
    <picture className="tl-menu-picture">
      {playing ? (
        <source srcSet={picture.moving} media="(prefers-reduced-motion: no-preference)" />
      ) : null}
      <img src={picture.still} alt="" width={48} height={48} decoding="async" draggable={false} />
    </picture>
  );
}

/** The menu of values that fit a slot. */
export function ValueMenu(props: ValueMenuProps) {
  const { program, place, options, anchor } = props;
  const anchorRef = useRef(anchor);
  const picks = Boolean(props.onPick);
  const maths = Boolean(props.offerMaths);
  const choices = useMemo(() => {
    const all = cascadeFor(program, place, idMinter(program), options).filter(
      (c) => picks || !c.pick,
    );
    return maths ? all : withoutOperators(all);
  }, [program, place, options, picks, maths]);

  // The value there now; for an empty slot, the one the cascade suggests (Alice's default).
  const suggested = choices.findIndex((c) => c.suggested);
  const chosen =
    props.current !== undefined
      ? wayTo(choices, props.current, describer(program, options))
      : suggested >= 0
        ? [suggested]
        : null;
  /** Marks the choice in one menu, or the group it's in, so the menu opens on it. */
  const marked = (way: readonly number[] | null, path: string) =>
    way
      ? ({
          selectionMode: 'single',
          selectedKeys: [`${path}${way[0]}${way.length > 1 ? '-sub' : ''}`],
        } as const)
      : ({ selectionMode: 'none' } as const);

  const close = useCloseUnlessActed(props.onClose);
  const menu = useItemFocus();
  const pick = (key: string) => {
    close.acted();
    if (key === REMOVE) return (props.onRemoveItem ?? props.onRemoveDetail)?.();
    let list: readonly Choice[] = choices;
    let choice: Choice | undefined;
    for (const i of key.split('.').map(Number)) {
      choice = list[i];
      list = choice?.choices ?? [];
    }
    if (choice?.value) props.onChoose(choice.value);
    else if (choice?.ask) props.onAsk(choice.ask);
    else if (choice?.pick) props.onPick?.(choice.pick);
  };

  const items = (
    list: readonly Choice[],
    path: string,
    way: readonly number[] | null,
  ): ReactNode[] =>
    list.flatMap((c, i) => {
      const key = `${path}${i}`;
      const inside = way && way.length > 1 && way[0] === i ? way.slice(1) : null;
      const item = (
        <MenuItem key={key} id={key} textValue={c.words} className="tl-menu-item">
          {({ isFocused, isPressed }) => (
            <>
              {c.picture ? <Picture picture={c.picture} playing={isFocused || isPressed} /> : null}
              {c.words}
              <Arrow arrow={c.arrow} />
            </>
          )}
        </MenuItem>
      );
      if (!c.choices) return [item];
      // An object's joints are "penguin's joints"; any other group goes by its own name ("maths").
      const named = c.value ? t('partsOf', { name: c.words }) : c.words;
      const sub = (
        <SubmenuTrigger key={`${key}-sub`}>
          <MenuItem id={`${key}-sub`} textValue={named} className="tl-menu-item">
            {named}
          </MenuItem>
          <Popover className="tl-popover" style={tileVariables()} aria-label={named}>
            <Menu
              aria-label={named}
              {...marked(inside, `${key}.`)}
              onAction={(k) => pick(String(k))}
            >
              {items(c.choices, `${key}.`, inside)}
            </Menu>
          </Popover>
        </SubmenuTrigger>
      );
      return c.value ? [item, sub] : [sub];
    });

  const note = useMemo(() => noteAt(program, place), [program, place]);
  const noteId = useId();
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(close.closed)} aria-label={props.label}>
      {note ? (
        <p id={noteId} className="tl-menu-says">
          {note}
        </p>
      ) : null}
      <Menu
        ref={menu}
        aria-label={props.label}
        {...(note ? { 'aria-describedby': noteId } : {})}
        autoFocus={chosen ? true : 'first'}
        {...marked(chosen, '')}
        onAction={(k) => pick(String(k))}
      >
        {items(choices, '', chosen)}
        {choices.length === 0 ? (
          // Nothing to choose: say why, rather than open an empty menu (7.17).
          <MenuItem id="nothing" isDisabled className="tl-menu-item tl-menu-note">
            {nothingWords(program, place)}
          </MenuItem>
        ) : null}
        {props.onRemoveItem || props.detail ? (
          <MenuItem id={REMOVE} className="tl-menu-item tl-menu-remove">
            {props.onRemoveItem
              ? t('removeItem', { item: props.current ?? props.label })
              : t('removeDetail', { detail: props.label })}
          </MenuItem>
        ) : null}
      </Menu>
    </Popover>
  );
}

/** Why a value menu has nothing in it: no sounds yet, for a sound. */
function nothingWords(program: Program, place: ValuePlace): string {
  const wanted = wantedAt(program, place);
  return wanted?.kind === 'story' && wanted.name === 'Audio' ? t('noSounds') : t('noChoices');
}

export interface AskProps extends Anchored {
  readonly program: Program;
  readonly place: ValuePlace;
  readonly ask: Ask;
  readonly label: string;
  readonly onAnswer: (value: Expression) => void;
}

/** A value the learner types: "Other number…", "Other words…". */
export function AskValue(props: AskProps) {
  return props.ask === 'colour' ? <AskColour {...props} /> : <AskPlain {...props} />;
}

/**
 * Any colour by its code (the owner, 1 Jan 2027), in the words the panels' own box has. It starts
 * with the code of the colour there now and shows the colour beside it. Nothing changes until it's
 * used, so it's one step to undo; Escape or Cancel leaves the colour as it was.
 */
function AskColour({ program, place, label, anchor, onAnswer, onClose }: AskProps) {
  const anchorRef = useRef(anchor);
  const field = useFieldFocus();
  const [text, setText] = useState(() => colourCodeAt(program, place));
  const [problem, setProblem] = useState<string | null>(null);
  const colour = colourFromCode(text);
  // Its name, for a screen reader, in place of the patch. Three characters may be half of six.
  const seen = colour !== null && text.trim().length >= 6 ? colourWords(colour) : '';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = answerAt(program, place, 'colour', text, idMinter(program));
    if (result.ok) onAnswer(result.value);
    else setProblem(result.reason);
  };
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(onClose)}>
      <Dialog aria-label={label} className="tl-ask tl-ask-colour">
        <form onSubmit={submit} noValidate>
          <TextField
            className="tl-ask-field"
            value={text}
            onChange={(v) => {
              setText(v);
              setProblem(null);
            }}
            isInvalid={problem !== null}
            validationBehavior="aria"
            autoComplete="off"
            autoFocus
          >
            <Label className="tl-ask-label">{t('colour.code')}</Label>
            <span className="tl-ask-row">
              <Input
                ref={field}
                className="tl-ask-input"
                spellCheck="false"
                onFocus={(e) => e.currentTarget.select()}
              />
              <span
                className="tl-ask-patch"
                {...(colour === null ? { 'data-none': true } : { style: { background: colour } })}
                aria-hidden
              />
            </span>
            <Text slot="description" className="tl-ask-note">
              {t('colour.help')}
            </Text>
          </TextField>
          <p role="status" className="tl-visually-hidden">
            {seen}
          </p>
          {problem ? (
            <p role="alert" className="tl-ask-problem">
              {problem}
            </p>
          ) : null}
          <div className="tl-ask-actions">
            <Button type="submit" className="tl-ask-ok">
              {t('colour.use')}
            </Button>
            <Button className="tl-ask-cancel" onPress={onClose}>
              {t('colour.cancel')}
            </Button>
          </div>
        </form>
      </Dialog>
    </Popover>
  );
}

function AskPlain(props: AskProps) {
  const { program, place, ask, label, anchor } = props;
  const anchorRef = useRef(anchor);
  const field = useFieldFocus();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const note = useMemo(() => noteAt(program, place), [program, place]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = answerAt(program, place, ask, text, idMinter(program));
    if (result.ok) props.onAnswer(result.value);
    else setProblem(result.reason);
  };
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(props.onClose)}>
      <Dialog aria-label={label} className="tl-ask">
        <form onSubmit={submit}>
          <TextField
            className="tl-ask-field"
            value={text}
            onChange={(v) => {
              setText(v);
              setProblem(null);
            }}
            isInvalid={problem !== null}
            autoFocus
          >
            <Label className="tl-ask-label">{label}</Label>
            <Input
              ref={field}
              className="tl-ask-input"
              inputMode={ask === 'text' ? 'text' : 'decimal'}
            />
            {note ? (
              <Text slot="description" className="tl-ask-note">
                {note}
              </Text>
            ) : null}
          </TextField>
          {problem ? (
            <p role="alert" className="tl-ask-problem">
              {problem}
            </p>
          ) : null}
          <Button type="submit" className="tl-ask-ok">
            {t('use')}
          </Button>
        </form>
      </Dialog>
    </Popover>
  );
}

export interface DetailMenuProps extends Anchored {
  readonly program: Program;
  readonly node: NodeId;
  readonly onChoose: (detail: string) => void;
}

export interface RowMenuProps extends Anchored {
  readonly program: Program;
  readonly node: NodeId;
  readonly onChoose: (action: MenuAction) => void;
}

/**
 * A row's menu (spec 14, 3c.7), opened by right-click, a long press or the Menu key: the shared
 * statement menu (`menuFor`), the same items in the same words as Blocks' block menu.
 */
export function RowMenu(props: RowMenuProps) {
  const anchorRef = useRef(props.anchor);
  const items = useMemo(() => menuFor(props.program, props.node), [props.program, props.node]);
  const name = useMemo(() => {
    const node = indexProgram(props.program).get(props.node)?.node;
    return t('rowMenu', { what: node ? describer(props.program).short(node) : '' });
  }, [props.program, props.node]);
  const close = useCloseUnlessActed(props.onClose);
  const menu = useItemFocus();
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(close.closed)} aria-label={name}>
      <Menu
        ref={menu}
        aria-label={name}
        autoFocus="first"
        onAction={(k) => {
          close.acted();
          props.onChoose(items[Number(k)]!.action);
        }}
      >
        {items.map((item, i) => (
          <MenuItem key={i} id={i} className="tl-menu-item">
            {item.words}
          </MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}

/** "add detail ▾": the details a block can still take. */
export function DetailMenu(props: DetailMenuProps) {
  const anchorRef = useRef(props.anchor);
  const details = useMemo(
    () => detailsToAdd(props.program, props.node),
    [props.program, props.node],
  );
  const close = useCloseUnlessActed(props.onClose);
  const menu = useItemFocus();
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(close.closed)} aria-label={t('addDetail')}>
      <Menu
        ref={menu}
        aria-label={t('addDetail')}
        autoFocus="first"
        onAction={(k) => {
          close.acted();
          props.onChoose(String(k));
        }}
      >
        {details.map((d) => (
          <MenuItem key={d.name} id={d.name} className="tl-menu-item">
            {d.words}
          </MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}

/** The longest name the program format takes (`ast` schema). */
const NAME_MAX = 60;
const NAME = /^\p{L}[\p{L}\p{N}_]*$/u;

/** Why `name` can't be a new variable's here, or null if it can (spec 14, 2.3). */
export function variableNameProblem(name: string, taken: readonly string[]): string | null {
  if (name === '') return t('variable.noName');
  if (name.length > NAME_MAX) return t('variable.long');
  if (!NAME.test(name)) return t('variable.badName');
  // "Coins" and "coins" can't be told apart in a menu read aloud, and one may be the film's.
  if (taken.some((x) => x.toLowerCase() === name.toLowerCase()))
    return t('variable.taken', { name });
  return null;
}

export interface NewVariableProps extends Anchored {
  /** The names already in scope where it goes, which it may not have. */
  readonly taken: readonly string[];
  readonly onMake: (name: string, type: VariableType) => void;
}

/**
 * The variable tile's question (spec 14, 2.3): a name and the kind of value it holds. What it
 * starts as is asked next, by the cascade, like any other value.
 */
export function NewVariable(props: NewVariableProps) {
  const anchorRef = useRef(props.anchor);
  const field = useFieldFocus();
  const [name, setName] = useState('');
  const [type, setType] = useState<VariableType>('Number');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const why = variableNameProblem(trimmed, props.taken);
    if (why) setProblem(why);
    else props.onMake(trimmed, type);
  };
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(props.onClose)}>
      <Dialog aria-label={t('variable.title')} className="tl-ask">
        <form onSubmit={submit}>
          <TextField
            className="tl-ask-field"
            value={name}
            onChange={(v) => {
              setName(v);
              setProblem(null);
            }}
            isInvalid={problem !== null}
            autoFocus
          >
            <Label className="tl-ask-label">{t('variable.name')}</Label>
            <Input ref={field} className="tl-ask-input" />
          </TextField>
          {problem ? (
            <p role="alert" className="tl-ask-problem">
              {problem}
            </p>
          ) : null}
          <RadioGroup
            className="tl-ask-types"
            value={type}
            onChange={(v) => setType(v as VariableType)}
          >
            <Label className="tl-ask-label">{t('variable.type')}</Label>
            {VARIABLE_TYPES.map((v) => (
              <Radio key={v} value={v} className="tl-ask-type">
                {t(`variable.type.${v}`)}
              </Radio>
            ))}
          </RadioGroup>
          <Button type="submit" className="tl-ask-ok">
            {t('use')}
          </Button>
        </form>
      </Dialog>
    </Popover>
  );
}

export interface ChooseVariableProps extends Anchored {
  readonly names: readonly NameInScope[];
  /** What it's called: "Which variable to set" unless it says otherwise. */
  readonly title?: string;
  /**
   * Offers "an item of squares" after each list (27.9), for an editor that then makes "set item"
   * (`newSetItem`). Off, a list can only be set as a whole.
   */
  readonly offerItems?: boolean;
  /** `item`: one item of the list was chosen, not the whole of it. */
  readonly onChoose: (variable: NodeId, item: boolean) => void;
}

const ITEM_OF = '/item';

/** The set tile's question, which variable it sets (only those that may be changed), or set item's. */
export function ChooseVariable(props: ChooseVariableProps) {
  const anchorRef = useRef(props.anchor);
  const close = useCloseUnlessActed(props.onClose);
  const menu = useItemFocus();
  const title = props.title ?? t('assign.title');
  const choices = props.names.flatMap((v) => [
    { key: String(v.id), words: v.name },
    ...(props.offerItems && v.type.kind === 'array'
      ? [
          {
            key: `${v.id}${ITEM_OF}`,
            words: word('cascade.itemOf').replace('{list}', () => v.name),
          },
        ]
      : []),
  ]);
  return (
    <Popover triggerRef={anchorRef} {...popoverProps(close.closed)} aria-label={title}>
      <Menu
        ref={menu}
        aria-label={title}
        autoFocus="first"
        onAction={(k) => {
          close.acted();
          const [id, item] = String(k).split('/');
          props.onChoose(id as NodeId, item !== undefined);
        }}
      >
        {choices.map((c) => (
          <MenuItem key={c.key} id={c.key} className="tl-menu-item">
            {c.words}
          </MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}
