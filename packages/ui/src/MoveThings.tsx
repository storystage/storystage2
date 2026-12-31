import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ListBox, ListBoxItem } from 'react-aria-components';
import { Icon, type IconName } from './Icon.tsx';
import { messages, type MessageKey } from './messages.ts';
import { TextField } from './TextField.tsx';

/** One step of the chosen thing, as the stage names them. */
export type MoveStep =
  'left' | 'right' | 'away' | 'nearer' | 'up' | 'down' | 'turnLeft' | 'turnRight';

export interface MoveThing {
  readonly id: string;
  readonly name: string;
  /** Whether its middle is in the picture: one that isn't stays in the list, and says so. */
  readonly inPicture: boolean;
}

/** Where a thing is, for the sentence that says it: the others by their names. */
export interface MovePlace {
  readonly inPicture: boolean;
  readonly nearest: {
    readonly name: string;
    readonly way: 'left' | 'right' | 'inFront' | 'behind' | 'above' | 'below';
  } | null;
  /** Nearest first. */
  readonly touching: readonly string[];
}

/** `stopped`: it can't go any further that way. `lost`: it can't be moved now, as on a pause. */
export type MoveResult = 'moved' | 'stopped' | 'lost';

export interface MoveThingsProps {
  /** What the viewer can move now, in the scene's order. Empty in a scene with nothing to move. */
  things: readonly MoveThing[];
  /** The scene being played, so what can be moved is said once for each scene in a run. */
  scene: string;
  /** Whether the film is playing: on a pause the buttons stay, switched off, and keep focus. */
  active: boolean;
  /** Something else has its place for now, such as a question. It comes back as it was. */
  hidden?: boolean;
  onStep: (id: string, step: MoveStep, big: boolean) => MoveResult;
  /** What `id` can be put touching, asked again each time it's needed. */
  others: (id: string) => readonly MoveThing[];
  /** Move it to…: false if there isn't room, or the other is out of the picture. */
  onMoveTo: (id: string, other: string) => boolean;
  /** False if there's nothing to put back. */
  onPutBack: (id: string) => boolean;
  /** Lets go of what was chosen. */
  onDone: () => void;
  where: (id: string) => MovePlace;
  /** Tells the screen what's open and chosen, for the badges on the picture. */
  onShow?: (shown: { readonly open: boolean; readonly chosen: string | null }) => void;
  /** The scene ended with focus in the strip: the screen puts it on its play control. */
  onFocusHome?: () => void;
}

/** With more than this, a list with a box to find one by typing, in place of a button for each. */
const MANY = 8;
/** Held for this long, a button repeats its small steps; then this often. */
const HOLD_MS = 400;
const REPEAT_MS = 150;
/** Where a thing is gets said once the presses have stopped for this long. */
const SETTLED_MS = 1000;
/** A click this soon after a pointer is let go is that pointer's own. */
const OWN_CLICK_MS = 700;

const KEYS: Readonly<Record<string, MoveStep>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'away',
  ArrowDown: 'nearer',
  PageUp: 'up',
  PageDown: 'down',
  // As in the scene view (07-ux section 7.2).
  '[': 'turnRight',
  ']': 'turnLeft',
};

const GROUPS: readonly {
  readonly name: MessageKey;
  readonly steps: readonly {
    readonly step: MoveStep;
    /** What a screen reader hears. */
    readonly words: MessageKey;
    readonly icon?: IconName;
    /** What's on the button, where that isn't an icon. */
    readonly shows?: MessageKey;
  }[];
}[] = [
  {
    name: 'move.slide',
    steps: [
      { step: 'left', words: 'move.left', icon: 'arrow_back' },
      { step: 'right', words: 'move.right', icon: 'arrow_forward' },
      { step: 'away', words: 'move.away', icon: 'arrow_upward' },
      { step: 'nearer', words: 'move.nearer', icon: 'arrow_downward' },
    ],
  },
  {
    // In words, as these would be the same two arrows again.
    name: 'move.height',
    steps: [
      { step: 'up', words: 'move.moveUp', shows: 'move.up' },
      { step: 'down', words: 'move.moveDown', shows: 'move.down' },
    ],
  },
  {
    name: 'move.turn',
    steps: [
      { step: 'turnLeft', words: 'move.turnLeft', icon: 'rotate_left' },
      { step: 'turnRight', words: 'move.turnRight', icon: 'rotate_right' },
    ],
  },
];

/** "Old brass key, Lamp and Treasure chest". */
function list(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return messages.t('move.and', {
    first: names.slice(0, -1).join(', '),
    last: names[names.length - 1]!,
  });
}

/** What can be moved in a scene, as it starts and as the Move things button's description. */
export function movableWords(things: readonly MoveThing[]): string {
  if (things.length === 0) return messages.t('move.nothing');
  if (things.length > MANY) return messages.t('move.sceneMany', { n: things.length });
  return messages.t('move.scene', { things: things.map((t) => t.name).join(', ') });
}

/** Where a thing is: "Old brass key is to the left of Treasure chest. It’s touching Rug." */
export function placeWords(name: string, place: MovePlace): string {
  const { inPicture, nearest, touching } = place;
  const said = [
    ...(inPicture ? [] : [messages.t('move.isOut', { name })]),
    ...(nearest ? [messages.t(`move.is.${nearest.way}`, { name, other: nearest.name })] : []),
    ...(touching.length > 0 ? [messages.t('move.touching', { others: list(touching) })] : []),
  ];
  return said.length > 0 ? said.join(' ') : messages.t('move.alone', { name });
}

interface StripButtonProps {
  children: ReactNode;
  /** Switched off, but still there for the keyboard, so focus isn't lost on a pause. */
  off?: boolean;
  /** Its name, where what it shows isn't enough. */
  label?: string;
  icon?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  describedBy?: string;
  buttonRef?: (at: HTMLButtonElement | null) => void;
  onPress: () => void;
}

function StripButton(p: StripButtonProps) {
  return (
    <button
      type="button"
      className="ss-button ss-move-button"
      data-variant="secondary"
      data-disabled={p.off || undefined}
      data-icon-only={p.icon || undefined}
      aria-disabled={p.off || undefined}
      aria-label={p.label}
      title={p.icon ? p.label : undefined}
      aria-pressed={p.pressed}
      aria-expanded={p.expanded}
      aria-describedby={p.describedBy}
      ref={p.buttonRef}
      onClick={() => {
        if (!p.off) p.onPress();
      }}
    >
      {p.children}
    </button>
  );
}

/** A direction: one step for a press, and more for as long as it's held. Nothing needs holding. */
function StepButton(p: {
  children: ReactNode;
  label: string;
  icon: boolean;
  off: boolean;
  /** `again`: still the same hold. False stops the repeating. */
  onStep: (again: boolean) => boolean;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The pointer's own click comes after it is let go, some way after with a finger, and mustn't
  // count as a second press.
  const letGo = useRef(-Infinity);
  const step = useRef(p.onStep);
  useEffect(() => {
    step.current = p.onStep;
  });
  const stop = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => stop, [stop]);

  const again = () => {
    if (step.current(true)) timer.current = setTimeout(again, REPEAT_MS);
  };

  return (
    <button
      type="button"
      className="ss-button ss-move-button"
      data-variant="secondary"
      data-disabled={p.off || undefined}
      data-icon-only={p.icon || undefined}
      aria-disabled={p.off || undefined}
      aria-label={p.label}
      title={p.icon ? p.label : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        stop();
        if (!p.off && step.current(false)) timer.current = setTimeout(again, HOLD_MS);
      }}
      onPointerUp={(e) => {
        stop();
        letGo.current = e.timeStamp;
      }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      // A long press with a finger is a hold, not a request for a menu.
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || !e.repeat) return;
        e.preventDefault();
        if (!p.off) step.current(true);
      }}
      // Enter, Space, or a screen reader pressing it. The keyboard's own click has no `detail`.
      onClick={(e) => {
        if (e.detail > 0 && e.timeStamp - letGo.current < OWN_CLICK_MS) return;
        if (!p.off) step.current(false);
      }}
    >
      {p.children}
    </button>
  );
}

export interface MoveButtonsProps {
  /** Without the two that turn it, for something with no turn of its own. */
  turns?: boolean;
  /** Switched off, but still there for the keyboard. */
  off?: boolean;
  /** One step. `again`: still the same hold. False stops the repeating. */
  onStep: (step: MoveStep, again: boolean) => boolean;
}

/** The buttons that slide something, raise and lower it, and turn it. Held, each repeats. */
export function MoveButtons({ turns = true, off = false, onStep }: MoveButtonsProps) {
  return GROUPS.filter((g) => turns || g.name !== 'move.turn').map((g) => (
    <div key={g.name} className="ss-move-group" role="group">
      <span className="ss-move-caption" aria-hidden="true">
        {messages.t(g.name)}
      </span>
      {g.steps.map((s) => (
        <StepButton
          key={s.step}
          label={messages.t(s.words)}
          icon={s.icon !== undefined}
          off={off}
          onStep={(again) => onStep(s.step, again)}
        >
          {s.icon ? <Icon name={s.icon} /> : messages.t(s.shows ?? s.words)}
        </StepButton>
      ))}
    </div>
  ));
}

/** Names to choose from: a button for each, or a list with a box to find one by typing. */
function Names(p: {
  label: string;
  things: readonly MoveThing[];
  off: boolean;
  /** What a thing's button is called, such as "Move Old brass key". */
  named: 'move.thing' | 'move.toThing';
  onChoose: (thing: MoveThing) => void;
}) {
  const [typed, setTyped] = useState('');
  const out = (t: MoveThing) =>
    t.inPicture ? null : <span className="ss-move-out"> {messages.t('move.out')}</span>;
  const called = (t: MoveThing) =>
    messages.t(p.named, { name: t.name }) + (t.inPicture ? '' : ` ${messages.t('move.out')}`);

  if (p.things.length <= MANY) {
    return (
      <div className="ss-move-row ss-move-names">
        {p.things.map((t) => (
          <StripButton key={t.id} label={called(t)} off={p.off} onPress={() => p.onChoose(t)}>
            {t.name}
            {out(t)}
          </StripButton>
        ))}
      </div>
    );
  }
  const wanted = typed.trim().toLocaleLowerCase();
  const found = p.things.filter((t) => t.name.toLocaleLowerCase().includes(wanted));
  return (
    <div className="ss-move-find" data-own-keys="true">
      <TextField label={messages.t('move.find')} value={typed} onChange={setTyped} />
      <ListBox
        className="ss-move-list"
        aria-label={p.label}
        items={found}
        // The list keeps its rows: what a press does is read again when this changes.
        dependencies={[p.off]}
        onAction={(id) => {
          const thing = found.find((t) => t.id === id);
          if (thing && !p.off) p.onChoose(thing);
        }}
        renderEmptyState={() => messages.t('move.notFound')}
      >
        {(t) => (
          <ListBoxItem id={t.id} textValue={called(t)} className="ss-move-item">
            {t.name}
            {out(t)}
          </ListBoxItem>
        )}
      </ListBox>
    </div>
  );
}

/**
 * Move things (spec 23, section 4): moving what the viewer may move without a mouse. A button,
 * and a strip of ordinary buttons under the picture that opens from it and stays open for the
 * run. It knows nothing of the stage: Rehearse, the Screening room and the Player each give it
 * the scene's things and what to do. Give it a new `key` for each run.
 *
 * It's shown inside the player, so it's there in full screen, and its lines are heard there too.
 */
export function MoveThings(props: MoveThingsProps) {
  const { things, scene, active, hidden = false, onShow, onFocusHome } = props;
  const [open, setOpen] = useState(false);
  // Its name is kept, as it's needed to say that it has gone.
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const [big, setBig] = useState(false);
  const [choosingTo, setChoosingTo] = useState(false);
  const [said, setSaid] = useState({ n: 0, words: '', heardOnly: false });
  const about = useId();

  const strip = useRef<HTMLDivElement>(null);
  const moveTo = useRef<HTMLButtonElement | null>(null);
  const inside = useRef(false);
  const wantFocus = useRef<'strip' | 'moveTo' | null>(null);
  const settled = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The hold that has been told it can't go further: that's said once for each hold. */
  const toldStopped = useRef(false);
  const toldScenes = useRef(new Set<string>());
  const lastScene = useRef(scene);
  /** It had the focus as it was hidden, so it has it back. */
  const hadFocus = useRef(false);

  const say = useCallback(
    // A new element each time, so a line said twice running is heard twice.
    (words: string, heardOnly = false) =>
      setSaid((before) => ({ n: before.n + 1, words, heardOnly })),
    [],
  );
  const quiet = () => clearTimeout(settled.current);
  useEffect(() => quiet, []);

  const nothing = things.length === 0;
  const shown = open && !nothing;
  const chosenId = chosen?.id ?? null;
  useEffect(() => {
    onShow?.({ open: shown, chosen: shown ? chosenId : null });
  }, [onShow, shown, chosenId]);

  // What can be moved, as each scene starts, once in a run.
  useEffect(() => {
    if (nothing || toldScenes.current.has(scene)) return;
    toldScenes.current.add(scene);
    // Seen, it would only repeat the names on the buttons.
    say(movableWords(things), true);
  }, [nothing, scene, things, say]);

  // Hidden, it can't hold the focus: what hides it, such as a question, takes that. This is before
  // the others, so nothing below asks for the focus meanwhile.
  useLayoutEffect(() => {
    if (hidden) {
      if (inside.current || wantFocus.current !== null) hadFocus.current = true;
      inside.current = false;
      wantFocus.current = null;
      return;
    }
    if (!hadFocus.current) return;
    hadFocus.current = false;
    if (document.activeElement !== document.body) return;
    if (nothing) onFocusHome?.();
    else wantFocus.current = 'strip';
  });

  // A new scene, or what was chosen has gone. Before the picture is drawn, so focus never rests on
  // something that isn't there.
  useLayoutEffect(() => {
    const was = lastScene.current;
    lastScene.current = scene;
    if (was !== scene || nothing) {
      quiet();
      // Everything is back where the new scene starts it, so a line from before isn't true now.
      if (was !== scene) say('');
      setChosen(null);
      setChoosingTo(false);
      if (inside.current) {
        inside.current = false;
        onFocusHome?.();
      }
      return;
    }
    if (chosen && !things.some((t) => t.id === chosen.id)) {
      quiet();
      setChosen(null);
      setChoosingTo(false);
      say(messages.t('move.gone', { name: chosen.name }));
      if (inside.current) wantFocus.current = 'strip';
    } else if (inside.current && !strip.current?.contains(document.activeElement)) {
      // The button that had focus went, as when the thing it was for was hidden.
      wantFocus.current = 'strip';
    }
  }, [things, scene, nothing, chosen, say, onFocusHome]);

  useLayoutEffect(() => {
    if (wantFocus.current === null) return;
    const to = wantFocus.current === 'moveTo' ? moveTo.current : strip.current;
    wantFocus.current = null;
    to?.focus();
  });

  const choose = (thing: MoveThing | null) => {
    quiet();
    setChosen(thing && { id: thing.id, name: thing.name });
    setChoosingTo(false);
    wantFocus.current = 'strip';
  };

  const sayWhere = (at: { id: string; name: string }) => {
    quiet();
    say(placeWords(at.name, props.where(at.id)));
  };

  const step = (which: MoveStep, isBig: boolean, again: boolean): boolean => {
    if (!chosen || !active) return false;
    // A big step is a metre: held, it would go too fast to stop where it's wanted (S3).
    if (isBig && again) return false;
    if (!again) toldStopped.current = false;
    const result = props.onStep(chosen.id, which, isBig);
    if (result === 'lost') return false;
    quiet();
    settled.current = setTimeout(() => sayWhere(chosen), SETTLED_MS);
    if (result === 'stopped') {
      if (!toldStopped.current) say(messages.t('move.stopped', { name: chosen.name }));
      toldStopped.current = true;
    }
    return result === 'moved' && !isBig;
  };

  const putTo = (other: MoveThing) => {
    if (!chosen) return;
    setChoosingTo(false);
    wantFocus.current = 'moveTo';
    if (props.onMoveTo(chosen.id, other.id)) return sayWhere(chosen);
    quiet();
    const names = { name: chosen.name, other: other.name };
    say(messages.t(props.where(other.id).inPicture ? 'move.noRoom' : 'move.otherOut', names));
  };

  const done = () => {
    if (!chosen) return;
    sayWhere(chosen);
    props.onDone();
    setChosen(null);
    setChoosingTo(false);
    wantFocus.current = 'strip';
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = e.target as HTMLElement;
    // Esc first closes the list of places to move it to.
    if (e.key === 'Escape' && choosingTo) {
      e.preventDefault();
      setChoosingTo(false);
      wantFocus.current = 'moveTo';
      return;
    }
    if (!chosen || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      // Nothing can be dropped on a pause, so it stays chosen until Play.
      if (active) done();
      return;
    }
    // The box and the list have their own use for the arrows and Enter.
    if (at.closest('[data-own-keys]')) return;
    // On a button, Enter presses that button.
    if (e.key === 'Enter' && at === strip.current) {
      e.preventDefault();
      if (active) done();
      return;
    }
    const which = KEYS[e.key];
    if (!which) return;
    e.preventDefault();
    step(which, big || e.shiftKey, e.repeat);
  };

  const others = shown && chosen ? props.others(chosen.id) : [];

  return (
    <div
      className="ss-move"
      hidden={hidden}
      onFocus={() => (inside.current = strip.current?.contains(document.activeElement) ?? false)}
      onBlur={(e) => {
        const from = e.target;
        if (e.relatedTarget) inside.current = false;
        // Taken away while it had focus, it hasn't been left.
        else
          queueMicrotask(() => {
            if (from.isConnected && document.activeElement !== from) inside.current = false;
          });
      }}
    >
      <div className="ss-move-row">
        <StripButton
          off={nothing}
          expanded={shown}
          describedBy={about}
          onPress={() => {
            if (open) {
              // On a pause it stays chosen, for Done after Play.
              if (chosen && active) done();
              setChoosingTo(false);
              wantFocus.current = null;
              setOpen(false);
              return;
            }
            setOpen(true);
            if (!chosen && things.length === 1) choose(things[0]!);
          }}
        >
          <Icon name="drag_pan" />
          {messages.t('move.things')}
        </StripButton>
        <span id={about} hidden>
          {movableWords(things)}
        </span>
      </div>
      {shown && (
        <div
          className="ss-move-strip"
          ref={strip}
          role="group"
          tabIndex={-1}
          aria-label={
            chosen ? messages.t('move.moving', { name: chosen.name }) : messages.t('move.choose')
          }
          onKeyDown={onKeyDown}
        >
          {chosen === null ? (
            <>
              <span className="ss-move-title" aria-hidden="true">
                {messages.t('move.choose')}
              </span>
              <Names
                label={messages.t('move.choose')}
                things={things}
                off={!active}
                named="move.thing"
                onChoose={choose}
              />
            </>
          ) : (
            <>
              <span className="ss-move-title" aria-hidden="true">
                {chosen.name}
              </span>
              <div className="ss-move-row">
                <MoveButtons off={!active} onStep={(which, again) => step(which, big, again)} />
              </div>
              <div className="ss-move-row">
                <StripButton off={!active} pressed={big} onPress={() => setBig(!big)}>
                  {messages.t('move.big')}
                </StripButton>
                <StripButton
                  off={!active || others.length === 0}
                  expanded={choosingTo}
                  buttonRef={(at) => (moveTo.current = at)}
                  onPress={() => setChoosingTo(!choosingTo)}
                >
                  {messages.t('move.to')}
                </StripButton>
                <StripButton
                  off={!active}
                  onPress={() => {
                    if (props.onPutBack(chosen.id)) return sayWhere(chosen);
                    quiet();
                    say(messages.t('move.nothingBack'));
                  }}
                >
                  {messages.t('move.back')}
                </StripButton>
                <StripButton off={!active} onPress={done}>
                  {messages.t('move.done')}
                </StripButton>
              </div>
              {choosingTo && others.length > 0 && (
                <div
                  role="group"
                  className="ss-move-to"
                  aria-label={messages.t('move.toWhich', { name: chosen.name })}
                >
                  <span className="ss-move-title" aria-hidden="true">
                    {messages.t('move.toWhich', { name: chosen.name })}
                  </span>
                  <Names
                    label={messages.t('move.toWhich', { name: chosen.name })}
                    things={others}
                    off={!active}
                    named="move.toThing"
                    onChoose={putTo}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}
      {/* Always there, so its lines are heard; seen too while the strip is open. */}
      <p role="status" className={shown ? 'ss-move-said' : 'ss-visually-hidden'}>
        <span key={said.n} className={said.heardOnly ? 'ss-visually-hidden' : undefined}>
          {said.words}
        </span>
      </p>
    </div>
  );
}
