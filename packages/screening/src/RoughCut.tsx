import type { NodeId } from '@storystage/ast';
import type { CaptionText } from '@storystage/export';
import { FILM_CAP, type Timeline } from '@storystage/playback';
import {
  moveScene,
  needsKeyboard,
  viewerActs,
  type FrameId,
  type Production,
  type SceneId,
  type SceneStep,
} from '@storystage/production';
import type { Micros } from '@storystage/story-api';
import { Button, Icon, NeutralNote } from '@storystage/ui';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  Button as AriaButton,
  GridList,
  GridListItem,
  useDragAndDrop,
} from 'react-aria-components';
import { useFullScreen } from './full-screen.ts';
import type { Showing } from './live-film.ts';
import {
  clock,
  currentFrame,
  frameLabel,
  nudge,
  sceneAt,
  segments,
  sliderText,
  timeLabel,
  type Segment,
} from './rough-cut.ts';
import type { Starting } from './screening-player.ts';
import { words } from './strings.ts';

/** When a film that isn't ready yet says that it can take a while. */
const LONG_WAIT_MS = 20_000;

/** A film with hundreds of objects takes a minute or more on a slow computer: it hasn't stuck. */
function GettingReady() {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), LONG_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <NeutralNote>
        <span role="status">{words.t('roughCut.measuring')}</span>
      </NeutralNote>
      {/* Its own, and always there, so a screen reader reads this line alone, once. */}
      <div role="status">
        {long && <NeutralNote>{words.t('roughCut.stillMeasuring')}</NeutralNote>}
      </div>
    </>
  );
}

/** The studio's shared place: the current scene and frame (spec 08, section 2). */
export interface Place {
  readonly scene: SceneId;
  readonly frame: FrameId | null;
}

/** A run that stopped with an error, in plain words, at a block. */
export interface RoughCutError {
  readonly words: string;
  readonly node: NodeId | null;
}

export interface RoughCutProps {
  readonly production: Production;
  /**
   * `null` while the film is being measured: the player shows, with a note, and the controls
   * come once it's ready. The player stays where it is, so the stage's canvas isn't remade.
   */
  readonly timeline: Timeline | null;
  /** The film's time now. */
  readonly time: Micros;
  readonly playing: boolean;
  /**
   * Play has been pressed and the film is on its way (`ScreeningState.starting`): the button is
   * already **Pause**, which stops it from starting, and a note says how the voices are getting on.
   */
  readonly starting?: Starting | null;
  /**
   * The scene and frame on the stage, when the film can wait for the viewer, whose clicks may lead
   * where the bar doesn't go (`ScreeningState.showing`). Without it, the time says them.
   */
  readonly showing?: Showing | null;
  /** The scene is waiting for a click or a key, so a note says so. */
  readonly waiting?: boolean;
  /** The host has no picture to show, and says so over the player. */
  readonly noPicture?: boolean;
  onPlayPause(): void;
  /** Play from a moment: a scene's start, or a point inside it (fast-forward). */
  onSeek(t: Micros): void;
  /** The stage's picture, which the host makes, with anything drawn over it behind the captions. */
  readonly player: ReactNode;
  /**
   * A row under the picture and inside the player, so it's there in full screen too, where the
   * picture gets smaller for it and is never covered (Move things, spec 23 section 4).
   */
  readonly below?: ReactNode;
  /** The captions showing now (`captionsAt`), earliest first. Always on here. */
  readonly captions: readonly CaptionText[];
  readonly error: RoughCutError | null;
  /** Covers the picture while nothing plays: a question about a saved place. */
  readonly cover?: ReactNode;
  /**
   * What's said about a saved place. It comes under everything else, so nothing else moves. In full
   * screen it's between the picture and its buttons, so those stay where they are.
   */
  readonly line?: ReactNode;
  /** "Start again", for a film that somebody plays; without it, there's no such button. */
  onStartAgain?(): void;
  /** Opens the block in the Code editor, with the place if it changes. */
  onOpenProductionStage(node: NodeId, place: Place | null): void;
  /** A running order change, one undo step through the production's session. */
  onStep(step: SceneStep): void;
  /** The current scene and frame changed. */
  onPlaceChange?(place: Place): void;
}

/** Where a click on the bar falls in the film. */
function timeAtClick(e: MouseEvent<HTMLElement>, length: Micros): Micros {
  const box = e.currentTarget.getBoundingClientRect();
  const at = box.width > 0 ? (e.clientX - box.left) / box.width : 0;
  return Math.round(Math.min(1, Math.max(0, at)) * length);
}

/** The rough cut (WP11.1, spec 08 section 2): the player, the bar under it and the running order. */
export function RoughCut(props: RoughCutProps) {
  const { production: p, time } = props;
  const ready = props.timeline !== null;
  const going = props.playing || !!props.starting;
  const voices = props.starting?.voices ?? null;
  const timeline = props.timeline ?? MEASURING;
  const all = segments(p, timeline);
  // The scene the bar stops in, though the film goes on.
  const stopped = timeline.end.kind === 'goesOn' ? (all.at(-1) ?? null) : null;
  const there = sceneAt(all, time);
  const showing = props.showing ?? null;
  // Not on the bar: a click led to a scene the film doesn't play by itself.
  const segment = showing && showing.scene !== there?.scene ? null : there;
  const scene = showing?.scene ?? there?.scene ?? null;
  const frame = showing ? showing.frame : currentFrame(p, timeline, time);
  const number = p.manifest.runningOrder.findIndex((r) => r.scene === scene) + 1;
  const label = number > 0 ? frameLabel({ number }, frame) : null;
  const playerRef = useRef<HTMLDivElement>(null);
  const leaveRef = useRef<HTMLDivElement>(null);
  const fullScreen = useFullScreen(playerRef, leaveRef);

  const place: Place | null = scene ? { scene, frame: frame?.id ?? null } : null;
  const placeKey = place ? `${place.scene}/${place.frame ?? ''}` : '';
  const { onPlaceChange } = props;
  // Tells the studio only when the place itself changes.
  const told = useRef('');
  useEffect(() => {
    if (!place || placeKey === told.current) return;
    told.current = placeKey;
    onPlaceChange?.(place);
  });

  const onBarKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = nudge(time, e.key, timeline);
    if (to === null) return;
    e.preventDefault();
    props.onSeek(to);
  };

  return (
    <section className="sr-rough-cut" aria-label={words.t('roughCut.title')}>
      <div
        className="sr-player"
        ref={playerRef}
        role="region"
        aria-label={words.t('roughCut.player')}
      >
        <div className="sr-frame">
          <div className="sr-picture">
            {props.player}
            {label && !props.noPicture && (
              <span className="sr-player-label">
                {label.frame === null
                  ? words.t('roughCut.label.scene', { scene: label.scene })
                  : words.t('roughCut.label.frame', { scene: label.scene, frame: label.frame })}
              </span>
            )}
            {props.captions.length > 0 && (
              <div className="sr-captions" aria-live="off">
                {props.captions.map((c, i) => (
                  <p key={i} className="sr-caption">
                    {c.thoughtFrom === undefined ? (
                      c.text
                    ) : (
                      // A thought's own words in italics; its name and "(thinks):" upright (D).
                      <>
                        {c.text.slice(0, c.thoughtFrom)}
                        <i>{c.text.slice(c.thoughtFrom)}</i>
                      </>
                    )}
                  </p>
                ))}
              </div>
            )}
            {props.cover && <div className="sr-cover">{props.cover}</div>}
            {fullScreen.filled && (
              <div className="sr-leave" ref={leaveRef}>
                <Button variant="strong" icon="fullscreen_exit" onPress={fullScreen.leave}>
                  {words.t('roughCut.leaveFullScreen')}
                </Button>
              </div>
            )}
          </div>
        </div>
        {fullScreen.on && props.line}
        {props.below && <div className="sr-below">{props.below}</div>}
      </div>

      {!ready && !props.noPicture && <GettingReady />}

      {ready && (
        <>
          <div className="sr-controls">
            <Button
              variant="primary"
              icon={going ? 'pause' : 'play_arrow'}
              onPress={props.onPlayPause}
            >
              {going ? words.t('roughCut.pause') : words.t('roughCut.play')}
            </Button>
            <span className="sr-time">{timeLabel(time, timeline)}</span>
            {props.onStartAgain && (
              <Button variant="quiet" icon="replay" onPress={props.onStartAgain}>
                {words.t('roughCut.startAgain')}
              </Button>
            )}
            <Button variant="secondary" icon="fullscreen" onPress={fullScreen.open}>
              {words.t('roughCut.fullScreen')}
            </Button>
          </div>

          <div
            className="sr-bar"
            role="slider"
            tabIndex={0}
            aria-label={words.t('roughCut.bar')}
            aria-valuemin={0}
            aria-valuemax={Math.round(timeline.length / 1000)}
            aria-valuenow={Math.round(time / 1000)}
            aria-valuetext={sliderText(time, timeline)}
            onKeyDown={onBarKey}
            onClick={(e) => props.onSeek(timeAtClick(e, timeline.length))}
          >
            {all.map((s, i) => (
              <span
                key={i}
                className="sr-segment"
                data-current={s === segment || undefined}
                style={{ flexGrow: Math.max(1, s.length) }}
                title={segmentName(s)}
              >
                <span className="sr-segment-name">{segmentName(s)}</span>
                {s.waits && <span className="sr-waits">{words.t('roughCut.waits')}</span>}
              </span>
            ))}
            <span
              className="sr-bar-now"
              aria-hidden
              style={{ left: `${timeline.length > 0 ? (100 * time) / timeline.length : 0}%` }}
            />
          </div>

          {/* Always there, so a screen reader hears it when it's filled. */}
          <div role="status">
            {voices && <MakingVoices left={voices.of - voices.made} />}
            {props.waiting && scene && <NeutralNote>{waitingFor(p, scene)}</NeutralNote>}
          </div>
          {voices && (
            <div
              className="sr-export-bar"
              role="progressbar"
              aria-label={words.t('roughCut.voicesMade')}
              aria-valuemin={0}
              aria-valuemax={voices.of}
              aria-valuenow={voices.made}
              aria-valuetext={words.t('roughCut.voicesCount', { ...voices })}
            >
              <span style={{ width: `${(100 * voices.made) / voices.of}%` }} />
            </div>
          )}

          {!fullScreen.on && props.line}

          {timeline.end.kind === 'cap' && (
            <NeutralNote>{words.t('roughCut.cap', { minutes: FILM_CAP / 60_000_000 })}</NeutralNote>
          )}
          {stopped && (
            <NeutralNote>
              {words.t(
                stopped.number === p.manifest.runningOrder.length
                  ? 'roughCut.goesOn'
                  : 'roughCut.goesOnMissing',
                { n: stopped.number },
              )}
            </NeutralNote>
          )}
          {timeline.missing.map(({ scene, missing }) => {
            const n = p.manifest.runningOrder.findIndex((r) => r.scene === scene) + 1;
            // Measuring plays only the running order, so this is a guard, not a case.
            if (n === 0) return null;
            // As the studio's Class models card names them: the id's last part, dashes as spaces.
            const models = [
              ...new Set(
                missing.flatMap((m) =>
                  m.kind === 'model'
                    ? [m.model.slice(m.model.lastIndexOf('/') + 1).replace(/-/g, ' ')]
                    : [],
                ),
              ),
            ];
            const joints = new Map<string, string[]>();
            for (const m of missing)
              if (m.kind === 'joint') {
                const list = joints.get(m.object) ?? [];
                if (!list.includes(m.joint)) list.push(m.joint);
                joints.set(m.object, list);
              }
            const backdrop = missing.some((m) => m.kind === 'backdrop');
            // Sounds the film hasn't got, which played silent (decision 0076).
            const sounds = new Set(missing.flatMap((m) => (m.kind === 'sound' ? [m.sound] : [])));
            if (models.length === 0 && !backdrop && joints.size === 0 && sounds.size === 0)
              return null;
            return (
              <NeutralNote key={scene}>
                {models.length > 0 && (
                  <span>
                    {words.plural('roughCut.missingModels', models.length, {
                      n,
                      names: names(models),
                    })}
                  </span>
                )}
                {backdrop && <span> {words.t('roughCut.missingBackdrop', { n })}</span>}
                {[...joints].map(([object, list]) => (
                  <span key={object}>
                    {' '}
                    {words.plural('roughCut.missingJoints', list.length, {
                      n,
                      name: object,
                      joints: names(list),
                    })}
                  </span>
                ))}
                {sounds.size > 0 && (
                  <span>
                    {' '}
                    {words.plural('roughCut.missingSounds', sounds.size, {
                      n,
                      count: sounds.size,
                    })}
                  </span>
                )}
              </NeutralNote>
            );
          })}

          {props.error && (
            <NeutralNote>
              <span role="alert">{props.error.words}</span>{' '}
              {props.error.node !== null && (
                <Button
                  variant="secondary"
                  icon="handyman"
                  onPress={() => props.onOpenProductionStage(props.error!.node!, place)}
                >
                  {words.t('roughCut.fix')}
                </Button>
              )}
            </NeutralNote>
          )}

          <RunningOrder
            production={p}
            segments={all}
            current={scene}
            onSeek={props.onSeek}
            onStep={props.onStep}
          />
        </>
      )}
    </section>
  );
}

/**
 * The note while speak lines are made (D's words, 28 Dec 2026). With only a line or two `left` as
 * it first shows, it doesn't speak of minutes. It keeps its words, so they're read out once.
 */
function MakingVoices({ left }: { readonly left: number }) {
  const [soon] = useState(left <= 2);
  return (
    <NeutralNote>
      {words.t(soon ? 'roughCut.makingLastVoices' : 'roughCut.makingVoices')}
    </NeutralNote>
  );
}

/** The note for a scene that's waiting, by what it listens for (D's words, 25 and 28 Dec 2026). */
function waitingFor(p: Production, scene: SceneId): string {
  const { clicks, keys, moves, joystick, clickFirst } = viewerActs(p.program, p, scene);
  const first = keys && clickFirst;
  // Move things and the buttons for keys are among the controls under the picture, so a key is
  // named only where it has no button.
  if (moves && joystick) {
    if (needsKeyboard(p, scene))
      return words.t(
        clicks ? 'roughCut.waiting.movesEverything' : 'roughCut.waiting.movesControlsAndKeys',
      );
    return words.t(
      clicks ? 'roughCut.waiting.movesControlsClicks' : 'roughCut.waiting.movesControls',
    );
  }
  if (joystick && clicks)
    return words.t(keys ? 'roughCut.waiting.everything' : 'roughCut.waiting.controlsAndClicks');
  if (joystick)
    return words.t(keys ? 'roughCut.waiting.controlsAndKeys' : 'roughCut.waiting.controls');
  if (moves) {
    if (!keys) return words.t(clicks ? 'roughCut.waiting.movesClicks' : 'roughCut.waiting.moves');
    if (clicks)
      return words.t(first ? 'roughCut.waiting.movesBothClickFirst' : 'roughCut.waiting.movesBoth');
    return words.t(first ? 'roughCut.waiting.movesKeysClickFirst' : 'roughCut.waiting.movesKeys');
  }
  if (!keys) return words.t('roughCut.waiting.clicks');
  return clicks
    ? words.t(first ? 'roughCut.waiting.bothClickFirst' : 'roughCut.waiting.both')
    : words.t(first ? 'roughCut.waiting.keysClickFirst' : 'roughCut.waiting.keys');
}

/** "red fox", "fox and penguin", "fox, owl and penguin". */
const names = (all: readonly string[]) =>
  all.length <= 1 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}`;

/** Stands in for the timeline while the film is measured. */
const MEASURING: Timeline = {
  scenes: [],
  blocks: [],
  lines: [],
  length: 0,
  end: { kind: 'ended' },
  missing: [],
};

const segmentName = (s: Segment) =>
  words.t('roughCut.segment', {
    n: s.number,
    heading: s.heading.trim() || words.t('roughCut.noHeading'),
  });

/**
 * Moves a scene in the running order, as the Storyboard does: one step through the session.
 * `null` if the move isn't allowed.
 */
export function reorder(
  production: Production,
  moving: SceneId,
  target: SceneId,
  position: 'before' | 'after',
): SceneStep | null {
  const order = production.manifest.runningOrder.map((r) => r.scene);
  const n = order.indexOf(moving) + 1;
  const rest = order.filter((s) => s !== moving);
  const at = rest.indexOf(target);
  if (n === 0 || at < 0) return null;
  const result = moveScene(
    production,
    moving,
    position === 'before' ? at : at + 1,
    words.t('roughCut.step.move', { n }),
  );
  return result.ok ? result.step : null;
}

interface RunningOrderProps {
  readonly production: Production;
  readonly segments: readonly Segment[];
  readonly current: SceneId | null;
  onSeek(t: Micros): void;
  onStep(step: SceneStep): void;
}

/**
 * The running order strip: one card per scene with its number, heading and length. Choosing a
 * card plays from its scene's start. Drag its handle to move it, or with the keyboard: Enter on
 * the handle, the arrow keys, Enter.
 */
function RunningOrder({
  production: p,
  segments: all,
  current,
  onSeek,
  onStep,
}: RunningOrderProps) {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  const first = (scene: SceneId) => all.find((s) => s.scene === scene);
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': String(key) })),
    onReorder: (e) => {
      const [moving] = [...e.keys] as SceneId[];
      if (!moving || e.target.dropPosition === 'on') return;
      const step = reorder(p, moving, e.target.key as SceneId, e.target.dropPosition);
      if (step) onStep(step);
    },
  });

  return (
    <GridList
      className="sr-order"
      aria-label={words.t('roughCut.order')}
      layout="grid"
      items={order.map((id) => ({ id }))}
      onAction={(key) => {
        const s = first(key as SceneId);
        if (s) onSeek(s.start);
      }}
      dragAndDropHooks={dragAndDropHooks}
    >
      {({ id }) => {
        const n = order.indexOf(id) + 1;
        const s = first(id);
        const heading =
          p.storyboard.cards.find((c) => c.id === id)?.heading.trim() ||
          words.t('roughCut.noHeading');
        const name = words.t('roughCut.segment', { n, heading });
        return (
          <GridListItem
            id={id}
            textValue={name}
            className="sr-card"
            data-current={id === current || undefined}
          >
            <AriaButton
              slot="drag"
              className="sr-card-handle"
              aria-label={words.t('roughCut.card.move', { n })}
            >
              <Icon name="drag_indicator" size={20} />
            </AriaButton>
            <span className="sr-card-name">{name}</span>
            {s && (
              <span className="sr-card-length">
                {words.t(s.waits ? 'roughCut.card.lengthWaits' : 'roughCut.card.length', {
                  time: clock(s.length),
                })}
              </span>
            )}
          </GridListItem>
        );
      }}
    </GridList>
  );
}
