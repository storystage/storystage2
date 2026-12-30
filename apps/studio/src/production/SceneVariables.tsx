/**
 * Scene variables in the studio (the owner's choice of 2 Dec 2026; workplan 7.18; spec 14, 2.7):
 * a value the scene keeps while it runs, so a count made in "when the dragon is clicked" lasts
 * from one click to the next. New's **Scene variable…** opens the dialog that adds one; once the
 * scene has one, **Scene variables ▾** beside New lists each ("guesses: whole number, starts as
 * 0") with Rename, Change what it starts as and Remove. Each change is one undo step, from S6's
 * shared edits (`addSceneVariable` and the rest, #912), so Blocks and Tiles both see it. One the
 * code still uses can't be removed, and a dialog says where. D wrote the words.
 */
import {
  idMinter,
  indexProgram,
  type EditOperation,
  type Expression,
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
  addSceneVariable,
  aiWords,
  fill,
  removeSceneVariable,
  renameSceneVariable,
  restartSceneVariable,
  sceneVariableNameProblem,
  sceneVariablesOf,
  word as storyWord,
} from '@storystage/story-api/editing';
import {
  Button,
  Dialog,
  Icon,
  NeutralNote,
  Segmented,
  TextField,
  messages,
  useThemeStyle,
} from '@storystage/ui';
import type { FormEvent } from 'react';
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
import { listWords } from './inputWords.ts';
import { GIVES, type Gives } from './newMethodEdits.ts';

/** What the dialog is doing: adding one, renaming one, changing its start, or saying it's used. */
export type VariableDialog = (
  | { readonly kind: 'add'; readonly name: string; readonly type: Gives; readonly start: string }
  | { readonly kind: 'rename'; readonly variable: FieldDecl; readonly name: string }
  | { readonly kind: 'restart'; readonly variable: FieldDecl; readonly start: string }
  | { readonly kind: 'used'; readonly words: string; readonly at: NodeId | null }
) & {
  /** Add, Rename or Change was pressed, so what won't do says why. */
  readonly tried?: boolean;
};

/** A new variable's dialog: a whole number to start, starting at 0, named for the learner to change. */
export const NEW_VARIABLE: VariableDialog = {
  kind: 'add',
  name: '',
  type: 'WholeNumber',
  start: '0',
};

const typeName = (type: TypeRef): Gives | null =>
  type.kind === 'story' && (GIVES as readonly string[]).includes(type.name)
    ? (type.name as Gives)
    : null;

/** A row of choices with its label seen above it, as New's Gives back has (`pr-new-gives`). */
function Choices<K extends string>(props: {
  label: string;
  options: readonly { id: K; label: string }[];
  value: K;
  onChange: (value: K) => void;
}) {
  return (
    <div className="pr-new-gives">
      <span className="ss-field-label" aria-hidden="true">
        {props.label}
      </span>
      <Segmented {...props} />
    </div>
  );
}

/** What a starting value is typed as: "0", "2.5", the words, or "true". */
function startText(value: Expression | null): string {
  if (!value) return '';
  switch (value.kind) {
    case 'number':
    case 'wholeNumber':
      return String(value.value);
    case 'text':
      return value.value;
    case 'boolean':
      return value.value ? 'true' : 'false';
    default:
      return '';
  }
}

/** The start box's first value for a type: 0, no words, or false (S6's `startingValue`). */
const FIRST_START: Record<Gives, string> = {
  Number: '0',
  WholeNumber: '0',
  Text: '',
  Boolean: 'false',
};

/** The starting value as typed, or why it won't do. */
function startValue(
  type: Gives,
  typed: string,
  mint: () => NodeId,
): { value: Expression } | { problem: string } {
  const id = mint();
  const t = typed.trim();
  // A number too long to keep exactly is refused in the same words: past a safe whole number, or
  // so long it reads as Infinity, which the program can't hold (S6's review of #916).
  switch (type) {
    case 'WholeNumber':
      return /^-?\d+$/.test(t) && Number.isSafeInteger(Number(t))
        ? { value: { id, kind: 'wholeNumber', value: Number(t) } }
        : { problem: words.t('production.sceneVariable.wholeOnly') };
    case 'Number':
      return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) && Number.isFinite(Number(t))
        ? { value: { id, kind: 'number', value: Number(t) } }
        : { problem: words.t('production.sceneVariable.numberOnly') };
    case 'Text':
      return { value: { id, kind: 'text', value: typed } };
    case 'Boolean':
      return { value: { id, kind: 'boolean', value: t === 'true' } };
  }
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

export interface SceneVariablesProps {
  host: EditorHost;
  /** The program as the Code editor shows it. */
  program: Program;
  /** The scene's class, whose variables these are. */
  type: NodeId;
  /** The scene's number, for the words. */
  n: number;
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
  dialog: open,
  onDialog: setOpen,
  nameOf,
  source = 'blocks',
  onReveal,
  part,
}: SceneVariablesProps) {
  const themeStyle = useThemeStyle();
  const tried = open?.tried === true;
  const variables = sceneVariablesOf(program, type);

  const apply = (edits: readonly EditOperation[], label: string) => {
    const result = host.apply(edits, label, source);
    host.announce(result.ok ? label : result.reason);
    return result.ok;
  };

  const show = (next: VariableDialog | null) => setOpen(next);

  const remove = (variable: FieldDecl) => {
    const label = fill(storyWord('sceneVariable.removed'), { name: variable.name });
    const removed = removeSceneVariable(program, variable.id, label);
    if (!removed) return;
    if ('usedBy' in removed) {
      const holders = holdersOf(program, removed.usedBy).map(nameOf);
      const said = words.t('production.sceneVariable.inUse', {
        name: variable.name,
        methods: listWords(holders),
      });
      host.announce(said);
      show({ kind: 'used', words: said, at: removed.usedBy[0] ?? null });
      return;
    }
    apply(removed.edits, label);
  };

  const naming = open?.kind === 'add' || open?.kind === 'rename';
  const chosen = naming ? open.name.trim() : '';
  const problem =
    open?.kind === 'add'
      ? sceneVariableNameProblem(program, type, chosen)
      : open?.kind === 'rename'
        ? sceneVariableNameProblem(program, type, chosen, open.variable.id)
        : null;
  const startType: Gives | null =
    open?.kind === 'add'
      ? open.type
      : open?.kind === 'restart'
        ? typeName(open.variable.type)
        : null;
  const starting =
    startType && (open?.kind === 'add' || open?.kind === 'restart')
      ? startValue(startType, open.start, idMinter(program))
      : null;
  const startProblem = starting && 'problem' in starting ? starting.problem : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!open || open.kind === 'used') return;
    setOpen({ ...open, tried: true });
    if (open.kind === 'rename') {
      if (problem) return;
      const label = fill(storyWord('sceneVariable.renamed'), {
        old: open.variable.name,
        name: chosen,
      });
      const renamed = renameSceneVariable(program, open.variable.id, chosen, label);
      if (renamed === null) return;
      if (renamed.length === 0 || apply(renamed, label)) show(null);
      return;
    }
    if (!starting || !('value' in starting) || (open.kind === 'add' && problem)) return;
    if (open.kind === 'restart') {
      const label = fill(storyWord('sceneVariable.restarted'), { name: open.variable.name });
      const restarted = restartSceneVariable(program, open.variable.id, starting.value, label);
      if (restarted && apply(restarted, label)) show(null);
      return;
    }
    const label = fill(storyWord('sceneVariable.added'), { name: chosen });
    const added = addSceneVariable(
      program,
      type,
      chosen,
      { kind: 'story', name: open.type },
      starting.value,
      label,
    );
    if (added && apply(added.edits, label)) show(null);
  };

  const title =
    open?.kind === 'add'
      ? words.t('production.sceneVariable.title')
      : open?.kind === 'rename'
        ? words.t('production.sceneVariable.renameTitle', { name: open.variable.name })
        : open?.kind === 'restart'
          ? words.t('production.sceneVariable.restartTitle', { name: open.variable.name })
          : words.t('production.sceneVariable.remove').replace(/…$/, '');

  /** What it starts as: a number box, a box for words, or true and false. */
  const startField = (start: string, change: (start: string) => void) => {
    if (!startType) return null;
    if (startType === 'Boolean')
      return (
        <Choices
          label={words.t('production.sceneVariable.starts')}
          options={(['false', 'true'] as const).map((b) => ({
            id: b,
            label: storyWord(`words.${b}`),
          }))}
          value={start === 'true' ? 'true' : 'false'}
          onChange={change}
        />
      );
    if (startType === 'Text')
      return (
        <SpokenField
          field="production.sceneVariable.starts"
          label={words.t('production.sceneVariable.starts')}
          description={words.t('production.sceneVariable.startsText')}
          value={start}
          onChange={change}
        />
      );
    return (
      <TextField
        label={words.t('production.sceneVariable.starts')}
        description={
          tried && startProblem ? startProblem : words.t('production.sceneVariable.startsNumber')
        }
        isInvalid={tried && startProblem !== null}
        validationBehavior="aria"
        inputMode={startType === 'WholeNumber' ? 'numeric' : 'decimal'}
        value={start}
        onChange={change}
      />
    );
  };

  if (part === 'menu')
    return (
      variables.length > 0 && (
        <MenuTrigger>
          <AriaButton
            className="pr-new"
            aria-label={words.t('production.sceneVariable.menuIn', { n })}
          >
            <Icon name="category" size={20} />
            {words.t('production.sceneVariable.menu')}
            <Icon name="arrow_drop_down" size={20} />
          </AriaButton>
          <Popover
            className="ss-root sb-popover pr-new-popover"
            style={themeStyle}
            placement="bottom end"
          >
            <Menu
              className="sb-menu"
              aria-label={words.t('production.sceneVariable.menuIn', { n })}
              onAction={(key) => {
                const k = String(key);
                const variable = variables.find((v) => k.endsWith(`:${v.id}`));
                if (!variable) return;
                if (k.startsWith('rename:'))
                  show({ kind: 'rename', variable, name: variable.name });
                else if (k.startsWith('restart:'))
                  show({ kind: 'restart', variable, start: startText(variable.initial) });
                else remove(variable);
              }}
            >
              {variables.map((variable) => (
                <MenuSection key={variable.id}>
                  <Header className="pr-new-heading">
                    {sceneVariableWords(variable)}
                    <SavedAiMark variable={variable} />
                  </Header>
                  <MenuItem
                    id={`restart:${variable.id}`}
                    className="sb-menu-item"
                    textValue={`${words.t('production.sceneVariable.restart')} ${variable.name}`}
                  >
                    {words.t('production.sceneVariable.restart')}
                  </MenuItem>
                  <MenuItem
                    id={`rename:${variable.id}`}
                    className="sb-menu-item"
                    textValue={`${words.t('production.sceneVariable.rename')} ${variable.name}`}
                  >
                    {words.t('production.sceneVariable.rename')}
                  </MenuItem>
                  <MenuItem
                    id={`remove:${variable.id}`}
                    className="sb-menu-item"
                    textValue={`${words.t('production.sceneVariable.remove')} ${variable.name}`}
                  >
                    {words.t('production.sceneVariable.remove')}
                  </MenuItem>
                </MenuSection>
              ))}
            </Menu>
          </Popover>
        </MenuTrigger>
      )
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
          <form className="pr-new-form" onSubmit={submit}>
            {open.kind === 'add' && (
              <p className="pr-new-note">{words.t('production.sceneVariable.note', { n })}</p>
            )}
            {(open.kind === 'add' || open.kind === 'rename') && (
              <SpokenField
                field="production.sceneVariable.name"
                label={words.t('production.newName')}
                description={
                  tried && problem
                    ? // The scene's words for a name, as New's procedure has (D, 2 Dec).
                      words.t(`production.name.${problem}` as WordKey, { n, name: chosen })
                    : words.t('production.sceneVariable.nameHint')
                }
                isInvalid={tried && problem !== null}
                validationBehavior="aria"
                value={open.name}
                onChange={(v) => setOpen({ ...open, name: v })}
                autoFocus
              />
            )}
            {open.kind === 'add' && (
              <Choices
                label={words.t('production.inputHoldsOnly')}
                options={GIVES.map((g) => ({
                  id: g,
                  label: words.t(`production.gives.${g}` as WordKey),
                }))}
                value={open.type}
                onChange={(t) => setOpen({ ...open, type: t, start: FIRST_START[t] })}
              />
            )}
            {(open.kind === 'add' || open.kind === 'restart') &&
              startField(open.start, (start) => setOpen({ ...open, start }))}
            <div className="sb-dialog-actions">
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
