/**
 * Scene variables in the studio (the owner's choice of 2 Dec 2026; workplan 7.18; spec 14, 2.7):
 * a value the scene keeps while it runs, so a count made in "when the dragon is clicked" lasts
 * from one click to the next. New's **Scene variable…** opens the dialog that adds one; once the
 * scene has one, **Scene variables ▾** beside New lists each ("guesses: whole number, starts as
 * 0") with Rename, Change what it starts as and Remove. Each change is one undo step, from S6's
 * shared edits (`addSceneVariable` and the rest, #912), so Blocks and Tiles both see it. One the
 * code still uses can't be removed, and a dialog says where. D wrote the words.
 *
 * The film's own variables (27.1; spec 22, section 2) are made and kept in the same way, with a
 * menu of their own: any scene uses them, and they last from one scene to the next. Either kind can
 * be shown to the viewer as a score (section 2.1), with the maker's words beside it.
 *
 * A scene's can hold a list too (27.9; section 2.2): "squares: a list of 9 whole numbers". A list of
 * objects, or one whose start is worked out, comes only from an import: it can be renamed and
 * removed, but its start can't be changed here.
 */
import {
  idMinter,
  indexProgram,
  type EditOperation,
  type FieldDecl,
  type ListenerDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type TypeRef,
} from '@storystage/ast';
import type { EditorHost, EditorId } from '@storystage/editor-contract';
import {
  AI_PENCIL,
  addFilmVariable,
  addSceneList,
  addSceneVariable,
  aiWords,
  canShow,
  fill,
  filmVariableNameProblem,
  filmVariablesOf,
  isFilmVariableName,
  removeSceneVariable,
  renameSceneVariable,
  restartSceneList,
  restartSceneVariable,
  sceneListsOf,
  sceneVariableNameProblem,
  sceneVariablesOf,
  showVariable,
  shownProblem,
  shownProblemWords,
  startingItems,
  viewerWords,
  word as storyWord,
} from '@storystage/story-api/editing';
import {
  Button,
  Dialog,
  Icon,
  NeutralNote,
  SCORE_LIMIT,
  Toggle,
  messages,
  useThemeStyle,
} from '@storystage/ui';
import { useEffect, useId, useRef, type FormEvent } from 'react';
import {
  Button as AriaButton,
  Header,
  Menu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Popover,
} from 'react-aria-components';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words, type WordKey } from '../strings.ts';
import { classWords } from './characters.ts';
import { listWords } from './inputWords.ts';
import { NEW_LIST, listItems, listStartOf, type ListStart } from './listStart.ts';
import { GIVES, type Gives } from './newMethodEdits.ts';
import { Choices, ListFields, StartField } from './StartField.tsx';
import { FIRST_START, startText, startValue, typeName } from './startValues.ts';

/** What the dialog is doing: adding one, renaming one, changing its start, or saying it's used. */
export type VariableDialog = (
  | ({
      readonly kind: 'add';
      /** The scene's, or the whole film's. */
      readonly of: 'scene' | 'film';
      readonly name: string;
      readonly type: Gives;
    } & Starting &
      Showing)
  | ({ readonly kind: 'show'; readonly variable: FieldDecl } & Showing)
  | { readonly kind: 'rename'; readonly variable: FieldDecl; readonly name: string }
  | ({
      readonly kind: 'restart';
      readonly variable: FieldDecl;
      readonly type: Gives;
    } & Starting)
  | {
      readonly kind: 'used';
      readonly name: string;
      readonly words: string;
      readonly at: NodeId | null;
    }
) & {
  /** How often Add, Rename or Change was pressed: once it was, what won't do says why. */
  readonly tried?: number;
  /** Whether a list's items show, to change one by itself. */
  readonly unfolded?: boolean;
};

/** What it starts as: a list's items, or one thing, which is what each item would start as. */
interface Starting {
  readonly asList: boolean;
  readonly start: ListStart;
}

/** Whether the viewer sees it, and beside which words: `null` for its name's, until they're changed. */
interface Showing {
  readonly shows: boolean;
  readonly shown: string | null;
}

/** A new variable's dialog: a whole number to start, starting at 0, named for the learner to change. */
export const newVariable = (of: 'scene' | 'film'): VariableDialog => ({
  kind: 'add',
  of,
  name: '',
  type: 'WholeNumber',
  asList: false,
  start: { ...NEW_LIST, each: '0' },
  shows: false,
  shown: null,
});

/** Changing what `variable` starts as, or `null` for a list whose start can't be changed here. */
function restartOf(variable: FieldDecl): VariableDialog | null {
  if (variable.type.kind !== 'array') {
    const type = typeName(variable.type);
    const start = { ...NEW_LIST, each: startText(variable.initial) };
    return type && { kind: 'restart', variable, type, asList: false, start };
  }
  const type = typeName(variable.type.of);
  const items = startingItems(variable);
  if (!type || !items) return null;
  // An import's empty list has nothing to show, but can be given some.
  const start = items.length > 0 ? listStartOf(items) : { ...NEW_LIST, each: FIRST_START[type] };
  return { kind: 'restart', variable, type, asList: true, start };
}

/** The mark "made with AI" beside a scene variable (spec 14, 3j), as Blocks draws it on a block. */
function SavedAiMark({ variable }: { readonly variable: FieldDecl }) {
  const mark = aiWords(variable);
  if (!mark) return null;
  return (
    <>
      <span className="ss-visually-hidden">, {mark.words}</span>
      <span className="pr-ai-saved" aria-hidden="true" title={mark.words}>
        {messages.t('prompter.badge')}
        {mark.pencil && (
          <svg viewBox={AI_PENCIL.viewBox}>
            <path d={AI_PENCIL.path} />
          </svg>
        )}
      </span>
    </>
  );
}

/** "guesses: whole number, starts as 0", as D words it (words in quotes, or "starts with no words"). */
export function sceneVariableWords(variable: FieldDecl): string {
  if (variable.type.kind === 'array') {
    const { name, initial, type } = variable;
    if (initial?.kind !== 'arrayOf') return words.t('production.sceneList.listedOther', { name });
    const n = initial.items.length;
    return n === 0
      ? words.t('production.sceneList.listedEmpty', { name })
      : words.plural(`production.sceneList.listed.${typeName(type.of) ?? 'Objects'}`, n, { name });
  }
  const type = typeName(variable.type);
  const start = variable.initial;
  // No words is said so, not shown as empty quotes (D's review of #916).
  if (start?.kind === 'text' && start.value === '')
    return words.t('production.sceneVariable.listedEmpty', { name: variable.name });
  const value =
    start?.kind === 'text'
      ? `“${start.value}”`
      : start?.kind === 'boolean'
        ? storyWord(start.value ? 'words.true' : 'words.false')
        : startText(start);
  return words.t('production.sceneVariable.listed', {
    name: variable.name,
    type: type ? storyWord(`parameter.type.${type}`) : '',
    value,
  });
}

/**
 * The scene that already shows as many values as a picture has room for, so `variable` (or a new one
 * of `of`) can't join them; else `null`. One of the film's shows in every scene.
 */
function fullScene(
  program: Program,
  scenes: readonly NodeId[],
  scene: NodeId,
  film: boolean,
  variable: NodeId | null,
): NodeId | null {
  const count = (fields: readonly FieldDecl[]) =>
    fields.filter((f) => f.shown !== undefined && f.id !== variable).length;
  const everywhere = count(filmVariablesOf(program));
  return (
    (film ? scenes : [scene]).find(
      (s) => everywhere + count(sceneVariablesOf(program, s)) >= SCORE_LIMIT,
    ) ?? null
  );
}

/** The methods and listeners that hold `uses`, once each, in the order they're found. */
function holdersOf(program: Program, uses: readonly NodeId[]): (MethodDecl | ListenerDecl)[] {
  const index = indexProgram(program);
  const found = new Map<NodeId, MethodDecl | ListenerDecl>();
  for (const use of uses) {
    let at = index.get(use);
    while (at && at.node.kind !== 'method' && at.node.kind !== 'listener')
      at = at.parent ? index.get(at.parent) : undefined;
    if (at && (at.node.kind === 'method' || at.node.kind === 'listener'))
      found.set(at.node.id, at.node);
  }
  return [...found.values()];
}

/**
 * Where in the film `uses` are, in words: its scenes in their order ("scene 2"), then its
 * characters' own moves ("penguin’s waddle").
 */
function placesOf(program: Program, scenes: readonly NodeId[], uses: readonly NodeId[]): string[] {
  const index = indexProgram(program);
  const inScenes = new Set<number>();
  const inMoves = new Set<string>();
  for (const use of uses) {
    let method: MethodDecl | null = null;
    let at = index.get(use);
    while (at && at.node.kind !== 'type') {
      if (at.node.kind === 'method') method = at.node;
      at = at.parent ? index.get(at.parent) : undefined;
    }
    if (at?.node.kind !== 'type') continue;
    const place = scenes.indexOf(at.node.id);
    if (place >= 0) inScenes.add(place + 1);
    else
      inMoves.add(
        method
          ? words.t('production.filmVariable.inMove', {
              model: classWords(at.node),
              name: method.name,
            })
          : words.t('production.filmVariable.elsewhere'),
      );
  }
  return [
    ...[...inScenes]
      .sort((a, b) => a - b)
      .map((s) => words.t('filmKind.toLinear.sceneOnly', { n: s })),
    ...inMoves,
  ];
}

export interface SceneVariablesProps {
  host: EditorHost;
  /** The program as the Code editor shows it. */
  program: Program;
  /** The scene's class, whose variables these are. */
  type: NodeId;
  /** The scene's number, for the words. */
  n: number;
  /** Every scene's class, in the film's order, so a scene is its place in it. */
  scenes: readonly NodeId[];
  /** The dialog open, if any: New opens it to add one. */
  dialog: VariableDialog | null;
  onDialog: (dialog: VariableDialog | null) => void;
  /** A method's or listener's tab words, to say where a variable is used. */
  nameOf: (m: MethodDecl | ListenerDecl) => string;
  /** The editor showing, which the edits come from. */
  source?: EditorId;
  /** Opens the Code editor at a block: where a variable that can't be removed is used. */
  onReveal?: (node: NodeId) => void;
  /**
   * The menu, in the tab row, or the dialog, beside the tabs: React Aria draws what's in Tabs
   * twice, once hidden, so the dialog mustn't be in it.
   */
  part: 'menu' | 'dialog';
}

export function SceneVariables({
  host,
  program,
  type,
  n,
  scenes,
  dialog: open,
  onDialog: setOpen,
  nameOf,
  source = 'blocks',
  onReveal,
  part,
}: SceneVariablesProps) {
  const themeStyle = useThemeStyle();
  const tried = (open?.tried ?? 0) > 0;
  const aboutId = useId();
  // What won't do says why, and has the focus: a list's item may be far down.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (open?.tried) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [open?.tried]);
  const isFilms = (v: FieldDecl) => filmVariablesOf(program).some((f) => f.id === v.id);

  const apply = (edits: readonly EditOperation[], label: string) => {
    const result = host.apply(edits, label, source);
    host.announce(result.ok ? label : result.reason);
    return result.ok;
  };

  const show = (next: VariableDialog | null) => setOpen(next);

  const remove = (variable: FieldDecl) => {
    const label = fill(storyWord(`${isFilms(variable) ? 'film' : 'scene'}Variable.removed`), {
      name: variable.name,
    });
    const removed = removeSceneVariable(program, variable.id, label);
    if (!removed) return;
    if ('usedBy' in removed) {
      const holders = isFilms(variable)
        ? placesOf(program, scenes, removed.usedBy)
        : holdersOf(program, removed.usedBy).map(nameOf);
      const said = words.t('production.sceneVariable.inUse', {
        name: variable.name,
        methods: listWords(holders),
      });
      host.announce(said);
      show({ kind: 'used', name: variable.name, words: said, at: removed.usedBy[0] ?? null });
      return;
    }
    apply(removed.edits, label);
  };

  const naming = open?.kind === 'add' || open?.kind === 'rename';
  const chosen = naming ? open.name.trim() : '';
  const problem =
    open?.kind === 'add'
      ? open.of === 'film'
        ? filmVariableNameProblem(program, chosen)
        : sceneVariableNameProblem(program, type, chosen)
      : open?.kind === 'rename'
        ? isFilms(open.variable)
          ? filmVariableNameProblem(program, chosen, open.variable.id)
          : sceneVariableNameProblem(program, type, chosen, open.variable.id)
        : null;
  const films =
    open?.kind === 'add'
      ? open.of === 'film'
      : open !== null && open.kind !== 'used' && isFilms(open.variable);
  const startingAs = open?.kind === 'add' || open?.kind === 'restart' ? open : null;
  const mint = idMinter(program);
  const starting =
    startingAs && !startingAs.asList
      ? startValue(startingAs.type, startingAs.start.each, mint)
      : null;
  const startProblem = starting && 'problem' in starting ? starting.problem : null;
  const list = startingAs?.asList ? listItems(startingAs.start, startingAs.type, mint) : null;

  // A list can't be shown on the screen.
  const showing = (open?.kind === 'add' && !open.asList) || open?.kind === 'show' ? open : null;
  const shownName = open?.kind === 'show' ? open.variable.name : chosen;
  const shownWords = showing ? (showing.shown ?? viewerWords(shownName)) : '';
  const shownWrong = showing?.shows ? shownProblem(shownWords) : null;
  const full = showing
    ? fullScene(program, scenes, type, films, open?.kind === 'show' ? open.variable.id : null)
    : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!open || open.kind === 'used') return;
    setOpen({
      ...open,
      tried: (open.tried ?? 0) + 1,
      // An item that won't do has to be seen.
      ...(list && 'changed' in list && Object.keys(list.changed).length > 0
        ? { unfolded: true }
        : {}),
    });
    if (open.kind === 'show') {
      if (shownWrong) return;
      const change = showVariable(program, open.variable.id, open.shows ? shownWords : null);
      if (change && (change.length === 0 || apply(change, change[0]!.label!))) show(null);
      return;
    }
    if (open.kind === 'rename') {
      if (problem) return;
      const label = fill(storyWord(`${films ? 'film' : 'scene'}Variable.renamed`), {
        old: open.variable.name,
        name: chosen,
      });
      const renamed = renameSceneVariable(program, open.variable.id, chosen, label);
      if (renamed === null) return;
      if (renamed.length === 0 || apply(renamed, label)) show(null);
      return;
    }
    const value = starting && 'value' in starting ? starting.value : null;
    const items = list && 'items' in list ? list.items : null;
    if (!value && !items) return;
    if (open.kind === 'add' && (problem || shownWrong)) return;
    if (open.kind === 'restart') {
      const label = fill(storyWord('sceneVariable.restarted'), { name: open.variable.name });
      const restarted = items
        ? restartSceneList(program, open.variable.id, items, label, mint)
        : restartSceneVariable(program, open.variable.id, value!, label);
      if (restarted && apply(restarted, label)) show(null);
      return;
    }
    const holds: TypeRef = { kind: 'story', name: open.type };
    const label = fill(storyWord(`${open.of}Variable.added`), { name: chosen });
    const added = items
      ? addSceneList(program, type, chosen, holds, items, label, mint)
      : films
        ? addFilmVariable(program, chosen, holds, value!, label)
        : addSceneVariable(program, type, chosen, holds, value!, label);
    if (!added) return;
    // Shown from the start, so making it is one step to undo.
    const edits = added.edits.map((e) =>
      showing?.shows && e.kind === 'declare' && e.node.id === added.id && e.node.kind === 'field'
        ? { ...e, node: { ...e.node, shown: shownWords.trim() } }
        : e,
    );
    if (apply(edits, label)) show(null);
  };

  const title =
    open?.kind === 'add'
      ? words.t(`production.${open.of}Variable.title`)
      : open?.kind === 'rename'
        ? words.t(`production.${films ? 'film' : 'scene'}Variable.renameTitle`, {
            name: open.variable.name,
          })
        : open?.kind === 'restart'
          ? words.t('production.sceneVariable.restartTitle', { name: open.variable.name })
          : open?.kind === 'show'
            ? words.t('production.shown.title', { name: open.variable.name })
            : words.t('production.variable.inUseTitle', { name: open?.name ?? '' });

  /** The Show on the screen switch, and the words beside the value once it's on. */
  const showField = (at: Showing, change: (next: Showing) => void) => (
    <div className="pr-shown">
      <Toggle
        isSelected={at.shows}
        isDisabled={full !== null && !at.shows}
        aria-describedby={aboutId}
        onChange={(shows) => change({ ...at, shows })}
      >
        {words.t('production.shown.switch')}
      </Toggle>
      <p id={aboutId} className="pr-new-note">
        {full === null
          ? words.t('production.shown.help')
          : words.t('production.shown.full', { n: scenes.indexOf(full) + 1 })}
      </p>
      {at.shows && (
        <SpokenField
          field="production.shown.words"
          label={words.t('production.shown.words')}
          description={tried && shownWrong ? shownProblemWords(shownWrong, shownName) : undefined}
          isInvalid={tried && shownWrong !== null}
          validationBehavior="aria"
          value={shownWords}
          onChange={(shown) => change({ ...at, shown })}
        />
      )}
    </div>
  );

  /** The scene's variables, or the film's, each with what can be done to it. */
  const menu = (of: 'scene' | 'film', variables: readonly FieldDecl[]) => {
    const name = words.t(`production.${of}Variable.menuIn`, { n });
    if (variables.length === 0) return null;
    return (
      <MenuTrigger key={of}>
        <AriaButton className="pr-new" aria-label={name}>
          <Icon name="category" size={20} />
          {words.t(`production.${of}Variable.menu`)}
          <Icon name="arrow_drop_down" size={20} />
        </AriaButton>
        <Popover
          className="ss-root sb-popover pr-new-popover"
          style={themeStyle}
          placement="bottom end"
        >
          <Menu
            className="sb-menu"
            aria-label={name}
            onAction={(key) => {
              const k = String(key);
              const variable = variables.find((v) => k.endsWith(`:${v.id}`));
              if (!variable) return;
              if (k.startsWith('rename:')) show({ kind: 'rename', variable, name: variable.name });
              else if (k.startsWith('restart:')) show(restartOf(variable));
              else if (k.startsWith('show:'))
                show({
                  kind: 'show',
                  variable,
                  shows: variable.shown !== undefined,
                  shown: variable.shown ?? null,
                });
              else remove(variable);
            }}
          >
            {variables.map((variable) => (
              <MenuSection key={variable.id}>
                <Header className="pr-new-heading">
                  {sceneVariableWords(variable)}
                  <SavedAiMark variable={variable} />
                </Header>
                {(
                  [
                    ...(restartOf(variable)
                      ? [['restart', words.t('production.sceneVariable.restart')] as const]
                      : []),
                    ...(canShow(program, variable.id)
                      ? [['show', words.t('production.shown.item')] as const]
                      : []),
                    ['rename', words.t(`production.${of}Variable.rename`)],
                    ['remove', words.t(`production.${of}Variable.remove`)],
                  ] as const
                ).map(([does, said]) => (
                  <MenuItem
                    key={does}
                    id={`${does}:${variable.id}`}
                    className="sb-menu-item"
                    textValue={`${said} ${variable.name}`}
                  >
                    {said}
                  </MenuItem>
                ))}
              </MenuSection>
            ))}
          </Menu>
        </Popover>
      </MenuTrigger>
    );
  };

  if (part === 'menu')
    return (
      <>
        {menu('scene', [...sceneVariablesOf(program, type), ...sceneListsOf(program, type)])}
        {menu('film', filmVariablesOf(program))}
      </>
    );

  return (
    <Dialog isOpen={open !== null} onOpenChange={(o) => !o && show(null)} title={title} width={520}>
      {open?.kind === 'used' ? (
        <div className="pr-new-form">
          <NeutralNote>{open.words}</NeutralNote>
          <div className="sb-dialog-actions">
            {/* Where it's used, as an input's refusal shows it. */}
            {open.at && onReveal && (
              <Button
                variant="primary"
                icon="arrow_forward"
                onPress={() => {
                  const at = open.at!;
                  show(null);
                  onReveal(at);
                }}
              >
                {words.t('production.check.block')}
              </Button>
            )}
            <Button
              variant={open.at && onReveal ? 'secondary' : 'primary'}
              onPress={() => show(null)}
            >
              {messages.t('dialog.close')}
            </Button>
          </div>
        </div>
      ) : (
        open && (
          <form className="pr-new-form" onSubmit={submit} ref={form}>
            {open.kind === 'add' && (
              <p className="pr-new-note">{words.t(`production.${open.of}Variable.note`, { n })}</p>
            )}
            {(open.kind === 'add' || open.kind === 'rename') && (
              <SpokenField
                field="production.sceneVariable.name"
                label={words.t('production.newName')}
                description={
                  tried && problem
                    ? // The scene's words for a name, as New's procedure has (D, 2 Dec).
                      words.t(
                        `production.name.${problem === 'taken' && (films || isFilmVariableName(program, chosen)) ? 'takenInFilm' : problem}` as WordKey,
                        { n, name: chosen },
                      )
                    : words.t('production.sceneVariable.nameHint')
                }
                isInvalid={tried && problem !== null}
                validationBehavior="aria"
                value={open.name}
                onChange={(v) => setOpen({ ...open, name: v })}
                autoFocus
              />
            )}
            {open.kind === 'add' && open.of === 'scene' && (
              <Choices
                label={words.t('production.sceneList.oneOrList')}
                options={[
                  { id: 'one', label: words.t('production.sceneList.one') },
                  { id: 'list', label: words.t('production.sceneList.list') },
                ]}
                value={open.asList ? 'list' : 'one'}
                onChange={(id) => setOpen({ ...open, asList: id === 'list' })}
              />
            )}
            {open.kind === 'add' && (
              <Choices
                label={words.t(
                  open.asList ? 'production.sceneList.holds' : 'production.inputHoldsOnly',
                )}
                options={GIVES.map((g) => ({
                  id: g,
                  label: words.t(`production.gives.${g}` as WordKey),
                }))}
                value={open.type}
                onChange={(t) =>
                  setOpen({
                    ...open,
                    type: t,
                    start: { ...open.start, each: FIRST_START[t], changed: {} },
                  })
                }
              />
            )}
            {startingAs &&
              (startingAs.asList ? (
                <ListFields
                  type={startingAs.type}
                  list={startingAs.start}
                  problems={tried ? list : null}
                  onChange={(start) => setOpen({ ...startingAs, start })}
                  unfolded={open.unfolded === true}
                  onUnfold={(unfolded) => setOpen({ ...startingAs, unfolded })}
                />
              ) : (
                <StartField
                  type={startingAs.type}
                  field="production.sceneVariable.starts"
                  label={words.t('production.sceneVariable.starts')}
                  help={words.t(
                    startingAs.type === 'Text'
                      ? 'production.sceneVariable.startsText'
                      : `production.${films ? 'film' : 'scene'}Variable.startsNumber`,
                  )}
                  problem={tried ? startProblem : null}
                  value={startingAs.start.each}
                  onChange={(each) =>
                    setOpen({ ...startingAs, start: { ...startingAs.start, each } })
                  }
                />
              ))}
            {showing && showField(showing, (next) => setOpen({ ...showing, ...next }))}
            <div className="sb-dialog-actions" data-keep={startingAs?.asList || undefined}>
              <Button
                variant="primary"
                icon={open.kind === 'add' ? 'add' : undefined}
                type="submit"
              >
                {words.t(
                  open.kind === 'add'
                    ? 'production.add'
                    : open.kind === 'rename'
                      ? 'production.rename'
                      : 'production.sceneVariable.change',
                )}
              </Button>
              <Button variant="secondary" onPress={() => show(null)}>
                {words.t('production.cancel')}
              </Button>
            </div>
          </form>
        )
      )}
    </Dialog>
  );
}
