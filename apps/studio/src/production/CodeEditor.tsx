import {
  indexProgram,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
  type MethodDecl,
  type NodeId,
  type TypeRef,
} from '@storystage/ast';
import type { EditorHost, EditorId } from '@storystage/editor-contract';
import {
  asksIn,
  isInteractive,
  isMarkerField,
  isTrackField,
  rideOf,
  controlKeys,
  sceneKeys,
  type Production,
  type SceneId,
} from '@storystage/production';
import { STORY_WORDS, findEvent, isViewerEvent, type BackstageId } from '@storystage/story-api';
import {
  PALETTE_TABS,
  describer,
  isSceneScript,
  methodTitle,
  neverRuns,
  takesParameters,
  type PaletteTab,
} from '@storystage/story-api/editing';
import { TEXT_STYLES, TextView, textViewWord } from '@storystage/text-view';
import {
  Button,
  Icon,
  NeutralNote,
  Segmented,
  Toggle,
  useTabPanel,
  useThemeStyle,
  type IconName,
} from '@storystage/ui';
import '../filmKind/filmKind.css';
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Button as AriaButton,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
  Tab,
  TabList,
  Tabs,
  type Key,
} from 'react-aria-components';
import { useReportEditor } from '../learn/signals.ts';
import { FoldButton } from '../folds.tsx';
import { words } from '../strings.ts';
import type { Highlights } from './BlocksPanel.tsx';
import { CantShow, CodeGuard, type CantShowProps } from './CantShow.tsx';
import { sceneNumber } from '../storyboard/edits.ts';
import {
  characterOf,
  characterOfClass,
  classMethods,
  classWords,
  modelOf,
  modelOfClass,
  sceneType,
  type ModelName,
} from './characters.ts';
import { paletteLines } from './scriptLines.ts';
import { InputsMenu } from './InputsMenu.tsx';
import { MOVE_PICTURES } from './movePictures.ts';
import { NewMethod } from './NewMethod.tsx';
import { SceneVariables, newVariable, type VariableDialog } from './SceneVariables.tsx';
import { useTextViewSetting } from './textViewSetting.ts';
import { EditorSwitch, editorName } from './EditorSwitch.tsx';
import { editorShown, useEditorSetting } from './editorSetting.ts';
import { paletteFold, usePaletteFold } from './folds.ts';
import { useHandoff } from './handoff.ts';
import { shownSoundWords, type SoundFilm, type SoundWords } from '../sound/codeWords.ts';
import { devicePlayer } from '../sound/player.ts';
import type { ShelfSource } from '../sound/ShelfDialog.tsx';

export interface CodeEditorProps {
  production: Production;
  scene: SceneId;
  host: EditorHost;
  /** Makes a linear film interactive (0097), where the learner can change the film. */
  onInteractive?: (() => void) | undefined;
  /** A block to open at: its method's tab, with keyboard focus on it (Screening's Fix). */
  reveal?: NodeId | null;
  /** Rehearse's marks (section 7.4). An error's block has its method's tab opened. */
  highlights?: Highlights;
  /** Set to the editor showing, for the block chosen in it (Rehearse to here). */
  editorRef?: { current: { selection(): readonly NodeId[] } | null };
  /**
   * The class's default editor, from policy (`editor.default`; `14-editors.md` 4.3). Blocks with
   * none. Whether it's locked is the host's `policy.editorLocked`.
   */
  editorDefault?: EditorId;
  /**
   * A study task holds the class's default editor (spec 14 section 6.5): the switch can't change,
   * and says why in these words. Only what's shown is held; the learner's own choice stays theirs.
   */
  held?: string | null;
  /** A Backstage model's name, for a character's own moves (decision 0074); else its id's. */
  modelName?: ModelName;
  /** Opens the Code editor at a block: where an input that can't be removed is used. */
  onReveal?: (node: NodeId) => void;
  /**
   * Backstage's sound shelf: while it has sounds, a block's sound offers From the shelf…, which
   * opens the shelf dialog (the owner's choice of 29 Nov 2026).
   */
  shelf?: ShelfSource | undefined;
  /** A model's Backstage record (`ModelSourceHandle.item`): a block on a joint lists its joints. */
  modelItem?: SoundFilm['item'];
  /**
   * A model's Backstage picture (`ModelSourceHandle.thumbnail`), as a URL, or `null`: "Blocks
   * for" shows each object's beside its name (spec 14 3a.1).
   */
  modelPicture?: (model: BackstageId) => string | null;
}

const STORY = STORY_WORDS as Readonly<Record<string, string>>;

/** The scene's methods, one tab each: its script method first, then its listeners, then the rest. */
export function sceneMethods(p: Production, scene: SceneId): (MethodDecl | ListenerDecl)[] {
  const script = p.scenes.find((s) => s.id === scene)?.method;
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === script));
  if (!type) return [];
  const first = type.methods.filter((m) => m.id === script);
  const others = type.methods.filter((m) => m.id !== script);
  return [...first, ...type.listeners, ...others];
}

/**
 * The Code editor's tabs: the scene's methods, then the moves of the characters in it (decision
 * 0074), a class's once however many of its objects the scene has.
 */
export const codeTabs = (p: Production, scene: SceneId): (MethodDecl | ListenerDecl)[] => [
  ...sceneMethods(p, scene),
  ...classMethods(p, scene).map((c) => c.method),
];

/** Which of `methods` holds `node`, or `null` for a node in none of them. */
export function methodHolding(
  p: Production,
  methods: readonly (MethodDecl | ListenerDecl)[],
  node: NodeId,
): NodeId | null {
  const index = indexProgram(p.program);
  const ids = new Set<NodeId>(methods.map((m) => m.id));
  for (let at: NodeId | null = node; at !== null; at = index.get(at)?.parent ?? null)
    if (ids.has(at)) return at;
  return null;
}

/**
 * A tab's name: a method's own, or its listener's words with what it waits for ("when penguin is
 * clicked"), as Tiles words it (spec 14, 3a: this tab row serves both editors). The scene's script
 * method is "When the scene starts" (the owner, 21 Nov), though its code keeps `myFirstMethod`.
 * A character's move says whose it is ("penguin: waddle").
 */
function tabName(p: Production, scene: SceneId, m: MethodDecl | ListenerDecl): string {
  if (m.kind === 'listener') return describer(p.program)(m);
  if (isSceneScript(p.program, m.id)) return methodTitle(p.program, m.id);
  const owner = classMethods(p, scene).find((c) => c.method.id === m.id)?.type;
  return owner
    ? words.t('production.classTab', { model: classWords(owner), name: m.name })
    : m.name;
}

const BlocksPanel = lazy(() => import('./BlocksPanel.tsx'));
const ShelfDialog = lazy(() =>
  import('../sound/ShelfDialog.tsx').then((m) => ({ default: m.ShelfDialog })),
);
const NO_SHELF: ShelfSource['sounds'] = [];
const TilesPanel = lazy(() => import('./TilesPanel.tsx'));

/** The palette's object: the scene itself, or one of its objects. */
function paletteTarget(key: Key): Expression {
  const self: Expression = { id: 'palself' as NodeId, kind: 'this' };
  return key === SCENE
    ? self
    : { id: 'palobj' as NodeId, kind: 'fieldRef', target: self, field: key as NodeId };
}
const SCENE = 'scene';

/** A choice in "Blocks for": the scene, or one of its objects, with its figure. */
interface PickerObject {
  readonly id: string;
  readonly name: string;
  readonly picture: string | null;
  readonly icon: IconName;
}

const isCamera = (f: { readonly type: TypeRef }) =>
  f.type.kind === 'story' && f.type.name === 'Camera';

/**
 * A scene's object or its camera: a field with no start in the code, as the production format
 * keeps every set-up object's start in the scene's set-up, not the code (spec 03). A scene
 * variable always has one (7.18), and has no blocks of its own to offer in "Blocks for".
 */
const isObjectField = (f: FieldDecl) => f.initial === null && !isMarkerField(f) && !isTrackField(f);

/**
 * An object's figure in "Blocks for" (spec 14 3a.1): its model's Backstage picture, as the
 * Backstage rail shows it, else an icon: a film for the scene, a camera for the camera, and the
 * rail's model icon for a stand-in or a model with no picture. Only a picture: the name beside it
 * is what's read out.
 */
function Figure({ picture, icon }: { picture: string | null; icon: IconName }) {
  return (
    <span className="pr-picker-figure" aria-hidden="true">
      {picture ? <img src={picture} alt="" decoding="async" /> : <Icon name={icon} size={24} />}
    </span>
  );
}

/**
 * The Code editor (`07-ux.md` section 7.3; WP7): the palette's object and tab, then one tab per
 * method, each showing the Blocks editor (`@storystage/blocks`, loaded on demand so the Storyboard
 * opens without Blockly).
 */
export function CodeEditor({
  production: p,
  scene,
  host,
  onInteractive,
  reveal = null,
  highlights,
  editorRef,
  editorDefault = 'blocks',
  held = null,
  modelName = () => null,
  onReveal,
  shelf,
  modelItem,
  modelPicture = () => null,
}: CodeEditorProps) {
  const themeStyle = useThemeStyle();
  // Blocks or Tiles (14-editors section 4): the learner's choice, the class default, or locked.
  // A host without policy (a test's own) leaves the switch unlocked, as the browser's has it.
  const locked =
    held !== null || (host.policy as EditorHost['policy'] | undefined)?.editorLocked === true;
  const [editorChoice, setEditorChoice] = useEditorSetting();
  const shown = editorShown(editorChoice, { default: editorDefault, locked });
  const handoff = useHandoff();
  // The film's sounds, for a block's sound (7.17): read as the editors ask, so they aren't made
  // again when one is imported.
  const shelfSounds = shelf?.sounds ?? NO_SHELF;
  const filmNow = { production: p, shelf: shelfSounds, ...(modelItem ? { item: modelItem } : {}) };
  const [film] = useState(() => shownSoundWords(filmNow));
  // Before the editors' own effects, which ask for what's in it.
  useLayoutEffect(() => film.show(filmNow));
  // From the shelf…, while the shelf has sounds: the dialog's answer goes to the editor that asked.
  // The editors are made again once when the shelf first has sounds, so they offer it.
  const [picking, setPicking] = useState<((id: string | null) => void) | null>(null);
  const hasShelf = shelfSounds.length > 0;
  // The moves' pictures in the menus: read once, and looked up as each menu opens.
  useEffect(() => void MOVE_PICTURES.ready(), []);
  const [filmWords] = useState<SoundWords>(() => ({
    ...film.words,
    pictureOf: MOVE_PICTURES.pictureOf,
  }));
  const sounds = useMemo<SoundWords>(
    () =>
      hasShelf
        ? {
            ...filmWords,
            pickReference: (type) =>
              type === 'Audio'
                ? new Promise<string | null>((resolve) => setPicking(() => resolve))
                : Promise.resolve(null),
          }
        : filmWords,
    [filmWords, hasShelf, setPicking],
  );
  const [player] = useState(devicePlayer);
  // The scene's dialogue lines, for the palette's "from the script" (spec 06, 4.1): the same array
  // until the script changes.
  const script = p.script;
  const lines = useMemo(() => paletteLines(script, scene), [script, scene]);
  const methods = codeTabs(p, scene);
  // Opened to show a block: its method first. Each reveal opens the editor afresh (a new key).
  const [chosen, setChosen] = useState<Key | null>(() =>
    reveal ? methodHolding(p, methods, reveal) : null,
  );
  // A rehearsal stopped at an error: its block's method shows, so the error is seen beside it.
  // Only a new error moves the tab; the learner may choose another tab afterwards.
  const errorAt = highlights?.error[0]?.node ?? null;
  const [errorShown, setErrorShown] = useState<NodeId | null>(null);
  if (errorAt !== errorShown) {
    setErrorShown(errorAt);
    const holding = errorAt ? methodHolding(p, methods, errorAt) : null;
    if (holding) setChosen(holding);
  }
  const [object, setObject] = useState<Key>(SCENE);
  const [tab, setTab] = useState<PaletteTab>('actions');
  const [rolled, roll] = usePaletteFold();
  // The scene variable dialog (7.18), opened by New's Scene variable… or the variables' menu.
  const [variableDialog, setVariableDialog] = useState<VariableDialog | null>(null);
  // Show as text, beside the code, in the wording chosen (07-ux 7.3), kept on this device.
  const [text, setText] = useTextViewSetting();
  const open = methods.find((m) => m.id === chosen)?.id ?? methods[0]?.id ?? null;
  const n = sceneNumber(p, scene);
  const type = p.program.types.find(
    (t) => t.methods.some((m) => m.id === open) || t.listeners.some((l) => l.id === open),
  );
  const own = sceneType(p, scene);
  const sceneTypes = p.manifest.runningOrder.flatMap((r) => sceneType(p, r.scene)?.id ?? []);
  // In a character's move, its blocks are for "this penguin" only (decision 0074).
  const inClass = type !== undefined && type.id !== own?.id ? type : null;
  const pictureOf = (model: BackstageId | null) => (model ? modelPicture(model) : null);
  const objects: readonly PickerObject[] = inClass
    ? [
        {
          id: SCENE,
          name: words.t('production.thisCharacter', { model: classWords(inClass) }),
          picture: pictureOf(modelOfClass(p, inClass)),
          icon: 'view_in_ar',
        },
      ]
    : [
        { id: SCENE, name: words.t('production.theScene'), picture: null, icon: 'movie' },
        // The scene's objects and its camera, not its variables, nor its markers and
        // tracks, which do nothing.
        ...(type?.fields ?? []).filter(isObjectField).map((f) => ({
          id: f.id as string,
          name: f.name,
          picture: pictureOf(modelOf(p, scene, f.id)),
          icon: isCamera(f) ? ('photo_camera' as const) : ('view_in_ar' as const),
        })),
      ];
  const picked = objects.some((o) => o.id === object) ? object : SCENE;
  // New's move and question are for the character chosen, or whose move is open.
  const character = inClass
    ? characterOfClass(p, inClass, modelName)
    : picked === SCENE
      ? null
      : characterOf(p, scene, picked as NodeId, modelName);
  const target = useMemo(() => paletteTarget(picked), [picked]);
  // What Learn's checks see: whose blocks show, and Blocks or Tiles (decision 0077).
  useReportEditor(
    scene,
    picked === SCENE ? null : (picked as NodeId),
    open === null ? null : shown,
  );
  // The open method's panel is our own, not React Aria's TabPanel, whose search for a tab stop
  // walked the whole editor on every change (S6, #526; `useTabPanel`).
  const { tabRef, panelRef } = useTabPanel();
  // The method and editor last said not to show, so trying again after a change to another part of
  // the film doesn't say it again.
  const cantShow = useRef<string | null>(null);
  /** The block asked for has been brought into view: once, not as the editor is drawn again. */
  const brought = useRef(false);
  // See it in Tiles was pressed, which takes its button away.
  const [seeing, setSeeing] = useState<NodeId | null>(null);
  if (open === null) return null;
  const m = methods.find((x) => x.id === open)!;
  const linear = !isInteractive(p);
  const asks = asksIn(m);
  // Beside an event for keys: whether a viewer without a keyboard has a button for each (spec 22).
  const used = m.kind === 'listener' && findEvent(m.event)?.from === 'key' && sceneKeys(p, scene);
  const buttons = used ? used.arrows.length + used.others.length : 0;
  const needsKeyboard = !used
    ? null
    : buttons < used.named
      ? words.t('keys.tooMany', { n: used.named })
      : buttons === 0 && used.anyKey
        ? words.t('keys.none')
        : null;
  // A keyboard has the joystick's arrow buttons then, by Tab: every scene can be played with one.
  const noKeysToSteer =
    m.kind === 'listener' &&
    m.event === 'steerWithJoystick' &&
    controlKeys(p, scene).steer.size === 0;
  // A rider that's moved leaves its vehicle behind, which can be meant (D).
  const moves =
    m.kind !== 'listener'
      ? null
      : m.event === 'moveWithArrowKeys'
        ? 'riding.arrowKeys'
        : m.event === 'steerWithJoystick'
          ? 'riding.joystick'
          : null;
  const ride = moves && m.kind === 'listener' ? rideOf(p, scene, m.args.object) : null;
  const drawn = () => {
    cantShow.current = null;
    if (!reveal || brought.current) return;
    brought.current = true;
    // The code often starts below the page's foot, and Blockly shows a block without moving the
    // page. A frame later, once the editor has its height.
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      panel?.scrollIntoView?.({ block: 'nearest' });
      panel?.querySelector('.blocklySelected')?.scrollIntoView?.({ block: 'nearest' });
    });
  };
  const cant = (what: CantShowProps['what'], takeFocus: boolean) => (
    <CantShow
      what={what}
      others={methods.length > 1}
      alice={p.manifest.origin === 'alice'}
      takeFocus={takeFocus}
      onSeeInTiles={() => {
        // Focus goes into Tiles, as after the switch.
        handoff.switching();
        handoff.leave({ method: m.id, selection: [], focus: null });
        setSeeing(m.id);
        setEditorChoice({ ...editorChoice, chosen: 'tiles' });
        host.announce(words.t('production.nowShowing', { editor: editorName('tiles') }));
      }}
      onShown={(said) => {
        const part = `${m.id} ${what}`;
        if (cantShow.current !== part) host.announce(said);
        cantShow.current = part;
      }}
    />
  );
  return (
    <section
      className="pr-code"
      aria-label={words.t('production.codeOf', { n, editor: editorName(shown) })}
      data-editor={shown}
    >
      <div className="pr-palette-bar">
        <EditorSwitch
          shown={shown}
          locked={locked}
          {...(held !== null ? { lockNote: held } : {})}
          explained={editorChoice.explained}
          program={p.program}
          method={methods.find((m) => m.id === open) ?? null}
          onSwitch={(to, explained) => {
            handoff.switching();
            setEditorChoice({ chosen: to, explained: editorChoice.explained || explained });
            host.announce(words.t('production.nowShowing', { editor: editorName(to) }));
          }}
          onStay={(explained) => {
            if (explained) setEditorChoice({ ...editorChoice, explained: true });
          }}
        />
        <Select
          className="pr-picker"
          selectedKey={picked}
          onSelectionChange={(key) => {
            if (key === null) return;
            setObject(key);
            paletteFold.open('blocks');
          }}
        >
          <Label className="pr-picker-label">{words.t('production.blocksFor')}</Label>
          <AriaButton className="pr-picker-button">
            <SelectValue className="pr-picker-value" />
            <Icon name="arrow_drop_down" />
          </AriaButton>
          <Popover className="ss-root sb-popover" style={themeStyle}>
            <ListBox className="sb-menu" items={objects}>
              {(o) => (
                <ListBoxItem id={o.id} className="sb-menu-item pr-picker-item" textValue={o.name}>
                  <Figure picture={o.picture} icon={o.icon} />
                  <span>{o.name}</span>
                </ListBoxItem>
              )}
            </ListBox>
          </Popover>
        </Select>
        <Segmented
          label={words.t('production.paletteTab')}
          options={PALETTE_TABS.map((t) => ({ id: t, label: STORY[`tab.${t}`] ?? t }))}
          value={tab}
          onChange={(next) => {
            setTab(next);
            paletteFold.open('blocks');
          }}
        />
        {shown === 'blocks' && (
          <FoldButton
            rolled={rolled}
            onRoll={roll}
            rollName={words.t('production.palette.rollUp')}
            unfoldName={words.t('production.palette.unfold')}
          />
        )}
        <div className="pr-text-choice">
          <Toggle isSelected={text.shown} onChange={(shown) => setText({ ...text, shown })}>
            {words.t('production.showAsText')}
          </Toggle>
          {text.shown && (
            <Segmented
              label={words.t('production.textWording')}
              options={TEXT_STYLES.map((s) => ({ id: s, label: textViewWord(`style.${s}`) }))}
              value={text.style}
              onChange={(style) => setText({ ...text, style })}
            />
          )}
        </div>
      </div>
      {/* Tabs and the panel in one box, as Tabs' own held them, so the layout is as it was. */}
      <div className="pr-tabs-box">
        <Tabs selectedKey={open} onSelectionChange={setChosen}>
          <div className="pr-tab-row">
            <TabList className="pr-tabs" aria-label={words.t('production.methods', { n })}>
              {methods.map((x) => (
                <Tab
                  key={x.id}
                  id={x.id}
                  className="pr-tab"
                  {...(x.id === open ? { ref: tabRef } : {})}
                >
                  {tabName(p, scene, x)}
                </Tab>
              ))}
            </TabList>
            {/* The open procedure's or function's inputs (7.14); none for a script or listener. */}
            {m.kind === 'method' && takesParameters(p.program, m.id) && (
              <InputsMenu
                host={host}
                program={p.program}
                method={m}
                source={shown}
                {...(onReveal ? { onReveal } : {})}
              />
            )}
            {own && (
              <SceneVariables
                host={host}
                program={p.program}
                type={own.id}
                n={n}
                scenes={sceneTypes}
                dialog={variableDialog}
                onDialog={setVariableDialog}
                nameOf={(m) => tabName(p, scene, m)}
                source={shown}
                part="menu"
              />
            )}
            {own && (
              <NewMethod
                host={host}
                type={own.id}
                n={n}
                onAdded={setChosen}
                character={character}
                source={shown}
                onNewVariable={(of) => setVariableDialog(newVariable(of))}
                onInteractive={linear ? onInteractive : undefined}
              />
            )}
          </div>
        </Tabs>
        {own && (
          <SceneVariables
            host={host}
            program={p.program}
            type={own.id}
            n={n}
            scenes={sceneTypes}
            dialog={variableDialog}
            onDialog={setVariableDialog}
            nameOf={(m) => tabName(p, scene, m)}
            source={shown}
            {...(onReveal ? { onReveal } : {})}
            part="dialog"
          />
        )}
        {linear && m.kind === 'listener' && isViewerEvent(m.event) && (
          <div className="fk-note">
            <NeutralNote>{words.t('filmKind.eventOff')}</NeutralNote>
            {onInteractive && (
              <Button variant="secondary" onPress={onInteractive}>
                {words.t('filmKind.makeInteractive')}
              </Button>
            )}
          </div>
        )}
        {/* Tiles says this itself, under the event's name (S6). */}
        {shown === 'blocks' && m.kind === 'listener' && neverRuns(p.program, m) && (
          <div className="fk-note">
            <NeutralNote>{neverRuns(p.program, m)}</NeutralNote>
          </div>
        )}
        {/* Beside Tabs, not in it: React Aria draws what's in Tabs twice, once hidden. A new
            method's panel is a new one, as React Aria's was. */}
        <div
          key={m.id}
          ref={panelRef}
          role="tabpanel"
          className="pr-tab-panel"
          data-text={text.shown || undefined}
        >
          <CodeGuard
            key={shown}
            again={p.program}
            fallback={(hadFocus) =>
              shown === 'tiles'
                ? cant('here', hadFocus || seeing === m.id)
                : cant(locked ? (text.shown ? 'blocksWithText' : 'blocksOnly') : 'blocks', hadFocus)
            }
          >
            <Suspense fallback={<p className="pr-loading">{words.t('production.loading')}</p>}>
              {shown === 'tiles' ? (
                <TilesPanel
                  method={m.id}
                  host={host}
                  target={target}
                  tab={tab}
                  lines={lines}
                  focus={reveal && m.id === chosen ? reveal : null}
                  handoff={handoff}
                  sounds={sounds}
                  onDrawn={drawn}
                  {...(highlights ? { highlights } : {})}
                  {...(editorRef ? { editorRef } : {})}
                />
              ) : (
                <BlocksPanel
                  method={m.id}
                  host={host}
                  target={target}
                  tab={tab}
                  lines={lines}
                  focus={reveal && m.id === chosen ? reveal : null}
                  handoff={handoff}
                  sounds={sounds}
                  onDrawn={drawn}
                  {...(highlights ? { highlights } : {})}
                  {...(editorRef ? { editorRef } : {})}
                />
              )}
            </Suspense>
          </CodeGuard>
          {text.shown && (
            <div className="pr-text">
              <CodeGuard again={p.program} fallback={() => cant('here', false)}>
                <TextView
                  program={p.program}
                  style={text.style}
                  method={m.id}
                  label={words.t('production.textOf', { name: tabName(p, scene, m) })}
                  {...(highlights ? { highlight: highlights } : {})}
                />
              </CodeGuard>
            </div>
          )}
        </div>
        {needsKeyboard && (
          <div className="fk-note">
            <NeutralNote>{needsKeyboard}</NeutralNote>
          </div>
        )}
        {noKeysToSteer && (
          <div className="fk-note">
            <NeutralNote>{words.t('keys.noneToSteer')}</NeutralNote>
          </div>
        )}
        {ride && moves && (
          <div className="fk-note">
            <NeutralNote>{words.t(moves, ride)}</NeutralNote>
          </div>
        )}
        {/* How to name the joystick's button, for both editors: neither has room for a hint. */}
        {m.kind === 'listener' && m.event === 'buttonPress' && (
          <div className="fk-note">
            <NeutralNote>{words.t('keys.buttonWords')}</NeutralNote>
          </div>
        )}
        {/* Under the code, so a question put in doesn't move the blocks as it lands. */}
        {asks && (
          <div className="fk-note">
            <NeutralNote>{words.t('production.question.about')}</NeutralNote>
            {linear && (
              <>
                <NeutralNote>{words.t('filmKind.questionOff')}</NeutralNote>
                {onInteractive && (
                  <Button variant="secondary" onPress={onInteractive}>
                    {words.t('filmKind.makeInteractive')}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {picking && shelf && (
        <Suspense fallback={null}>
          <ShelfDialog
            sounds={shelf.sounds}
            bytes={shelf.bytes}
            player={player}
            choose={words.t('sound.shelf.choose')}
            chooseNamed={(name) => words.t('sound.shelf.chooseNamed', { name })}
            onChoose={(s) => {
              picking(s.id);
              setPicking(null);
            }}
            onClose={() => {
              picking(null);
              setPicking(null);
            }}
          />
        </Suspense>
      )}
    </section>
  );
}
