/**
 * A chosen track in Objects in this scene (spec 24, section 6; workplan 27.3): everything the
 * handles on the picture do, for the keyboard alone, a screen reader, and a tablet. Its loop, its
 * rails and its length; then all of it or one of its points, moved by the boxes, the buttons or
 * the arrow keys. Each press, or one hold, is one undo step. What stops a change is said here,
 * for a drag on the picture too.
 */
import type { SceneId } from '@storystage/production';
import {
  addTrackPoint,
  loopTrack,
  removeTrackPoint,
  resizeTrack,
  trackCurve,
  trackDirection,
  turnTrackPoint,
} from '@storystage/stage';
import type { TrackSetup, Transform } from '@storystage/story-api';
import {
  Button,
  Icon,
  MoveButtons,
  Segmented,
  Toggle,
  useThemeStyle,
  type MoveStep,
} from '@storystage/ui';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Button as AriaButton,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { NumberBox } from './NumberBox.tsx';
import { RenameButton } from './RenameButton.tsx';
import { FIELD_LIMITS } from './setup.ts';
import {
  GAUGE,
  GAUGE_LIMITS,
  POINT_LIMITS,
  nudgeTrack,
  otherMetres,
  placePoint,
  tracksOf,
  writeTrack,
  type Change,
  type Stop,
} from './tracks.ts';

/** Where it is gets said once the presses have stopped for this long. */
const SETTLED_MS = 1000;
const LENGTH_LIMITS = { min: 0.2, max: 2500, step: 1 };
const ALL = 'all';

const KEY_OF: Partial<Record<MoveStep, string>> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  away: 'ArrowUp',
  nearer: 'ArrowDown',
  up: 'PageUp',
  down: 'PageDown',
};
const MOVES = new Set(Object.values(KEY_OF));

/** What stopped something on its way: a drag, a step or a number. It went as far as it could. */
export const stoppedWords = (stop: Stop, name: string): string =>
  stop === 'points'
    ? words.t('production.track.tooMany')
    : words.t(`production.track.stopped.${stop}`, { name });

export function TrackPanel({
  studio,
  scene,
  track,
  point: chosenPoint,
  note,
  view,
  onPoint,
  onNote,
  onRenamed,
  onAnnounce,
}: {
  studio: Studio;
  scene: SceneId;
  track: TrackSetup;
  /** The chosen point, from 0, or `null` for the whole track. */
  point: number | null;
  /** What the last change said, here or on the picture. */
  note: string | null;
  /** Where the picture is looked at from: the arrow keys go by it. */
  view: () => Transform;
  onPoint: (point: number | null) => void;
  onNote: (words: string | null) => void;
  onRenamed: (name: string) => void;
  onAnnounce: (words: string) => void;
}) {
  const themeStyle = useThemeStyle();
  const [big, setBig] = useState(false);
  const readOnly = studio.readOnly !== null;
  const { id: name } = track;
  const count = track.points.length;
  const point = chosenPoint !== null && chosenPoint < count ? chosenPoint : null;
  const place = point === null ? null : track.points[point]!.position;
  const own = point !== null && track.points[point]!.heading !== undefined;
  const others = otherMetres(tracksOf(studio.production, scene), name);
  const length = trackCurve(track).length;
  const pointName = (n: number) => words.t('production.track.pointName', { n: n + 1 });
  const moving = point === null ? name : pointName(point);
  const moveLabel =
    point === null
      ? words.t('production.track.moveAllStep', { name })
      : words.t('production.track.moveStep', { name, part: moving });

  // How far apart its rails were, for when they're shown again.
  const [gauge, setGauge] = useState<number>(GAUGE);

  // One hold of a button or a key is one undo step.
  const presses = useRef(0);
  const settled = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(settled.current), []);

  const write = (label: string, next: TrackSetup, key?: string) =>
    writeTrack(studio, scene, name, label, next, next.rails, key);

  /** Writes what a change made of it, and says what stopped it. True if it changed. */
  const change = (label: string, made: Change, said: string | null, key?: string): boolean => {
    onNote(said);
    const { points, looped } = made.track;
    return write(label, { ...track, points, looped }, key);
  };
  /** A move or a new size, which goes as far as it can. */
  const move = (label: string, made: Change, key?: string) =>
    change(label, made, made.stopped && stoppedWords(made.stopped, moving), key);
  /** Something that's done or isn't: a point more or less, a direction, a loop. */
  const allOrNot = (label: string, made: Change, points: string): boolean =>
    change(
      label,
      made,
      made.stopped === null || made.stopped === 'edge'
        ? null
        : made.stopped === 'points'
          ? points
          : words.t(`production.track.refused.${made.stopped}`),
    );

  const nudge = (key: string, isBig: boolean, again: boolean): boolean => {
    if (!again) presses.current += 1;
    const made = nudgeTrack(track, point, key, isBig, view(), others);
    if (!made || readOnly) return false;
    move(moveLabel, made, `track:${scene}:${name}:${point}:${presses.current}`);
    clearTimeout(settled.current);
    const at = point === null ? null : made.track.points[point]!.position;
    settled.current = setTimeout(() => {
      onAnnounce(at ? placeWords(moving, at) : words.t('production.track.movedAll', { name }));
    }, SETTLED_MS);
    // A big step is a metre: held, it would go too fast to stop where it's wanted.
    return made.stopped === null && !isBig;
  };
  const onKeyDown = (k: KeyboardEvent) => {
    if (k.altKey || k.ctrlKey || k.metaKey || !MOVES.has(k.key)) return;
    k.preventDefault();
    k.stopPropagation();
    nudge(k.key, big || k.shiftKey, k.repeat);
  };

  const choosePoint = (n: number | null) => {
    studio.seal();
    onNote(null);
    onPoint(n);
  };
  const addAfter = () => {
    if (point === null) return;
    const made = addTrackPoint(track, point, others);
    const label = words.t('production.track.addPointStep', { name });
    if (!allOrNot(label, made, words.t('production.track.tooMany'))) return;
    onPoint(point + 1);
    onAnnounce(words.t('production.track.pointAdded', { n: point + 2, count: count + 1 }));
  };
  const removeIt = () => {
    if (point === null) return;
    const made = removeTrackPoint(track, point, others);
    const label = words.t('production.track.removePointStep', { name });
    const few = words.t(track.looped ? 'production.track.fewLoop' : 'production.track.few');
    if (!allOrNot(label, made, few)) return;
    onPoint(Math.min(point, count - 2));
    onAnnounce(words.t('production.track.pointRemoved', { n: point + 1, count: count - 1 }));
  };
  const toGround = () => {
    if (point === null || !place) return;
    if (Math.abs(place.y) < 1e-4)
      return onNote(words.t('production.objects.onGround', { name: moving }));
    const made = placePoint(track, point, { ...place, y: 0 }, others);
    move(words.t('production.objects.toGroundStep', { name: moving }), made);
    if (!made.stopped) onAnnounce(words.t('production.objects.toGroundDone', { name: moving }));
  };

  return (
    <div className="pr-track" role="group" aria-label={words.t('production.track.label', { name })}>
      {!readOnly && (
        <RenameButton
          studio={studio}
          scene={scene}
          kind="track"
          name={name}
          onOpen={() => onNote(null)}
          onRenamed={onRenamed}
          onAnnounce={onAnnounce}
        />
      )}
      <Toggle
        isSelected={track.looped}
        isDisabled={readOnly}
        onChange={(looped) =>
          allOrNot(
            words.t(looped ? 'production.track.loopStep' : 'production.track.openStep', { name }),
            loopTrack(track, looped, others),
            words.t('production.track.fewLoop'),
          )
        }
      >
        {words.t('production.track.loop')}
      </Toggle>
      <Toggle
        isSelected={track.rails !== undefined}
        isDisabled={readOnly}
        onChange={(on) => {
          onNote(null);
          if (track.rails) setGauge(track.rails.gauge);
          const line = { id: name, points: track.points, looped: track.looped };
          write(
            words.t(on ? 'production.track.railsOnStep' : 'production.track.railsOffStep', {
              name,
            }),
            on ? { ...line, rails: { gauge } } : line,
          );
        }}
      >
        {words.t('production.track.rails')}
      </Toggle>
      <p className="pr-objects-note">
        {words.t(track.rails ? 'production.track.railsOn' : 'production.track.railsOff')}
      </p>
      <div className="pr-object-fields">
        <NumberBox
          key={`${name}-length`}
          label={words.t('production.track.length')}
          value={length}
          limits={LENGTH_LIMITS}
          isDisabled={readOnly}
          onChange={(metres) =>
            move(
              words.t('production.objects.sizeStep', { name }),
              resizeTrack(track, metres / length, others),
              `track:${scene}:${name}:length`,
            )
          }
          onDone={() => studio.seal()}
        />
        {track.rails && (
          <NumberBox
            key={`${name}-gauge`}
            label={words.t('production.track.gauge')}
            value={track.rails.gauge}
            limits={GAUGE_LIMITS}
            isDisabled={readOnly}
            onChange={(gauge) =>
              write(
                words.t('production.track.gaugeStep', { name }),
                { ...track, rails: { gauge } },
                `track:${scene}:${name}:gauge`,
              )
            }
            onDone={() => studio.seal()}
          />
        )}
      </div>
      <Select
        className="pr-picker"
        selectedKey={point === null ? ALL : String(point)}
        onSelectionChange={(key) => {
          if (key !== null) choosePoint(key === ALL ? null : Number(key));
        }}
      >
        <Label className="pr-picker-label">{words.t('production.track.what')}</Label>
        <AriaButton className="pr-picker-button">
          <SelectValue />
          <Icon name="arrow_drop_down" />
        </AriaButton>
        <Popover className="ss-root sb-popover" style={themeStyle}>
          <ListBox className="sb-menu">
            <ListBoxItem id={ALL} className="sb-menu-item">
              {words.t('production.track.all')}
            </ListBoxItem>
            {track.points.map((_, n) => {
              const called = words.t('production.track.point', { n: n + 1, count });
              return (
                <ListBoxItem key={n} id={String(n)} className="sb-menu-item" textValue={called}>
                  {called}
                </ListBoxItem>
              );
            })}
          </ListBox>
        </Popover>
      </Select>
      {place && point !== null && (
        <div
          className="pr-object-fields"
          role="group"
          aria-label={words.t('production.objects.fieldsOf', { name: moving })}
        >
          {(['x', 'y', 'z'] as const).map((axis) => (
            <NumberBox
              key={`${name}-${point}-${axis}`}
              label={words.t(`production.objects.${axis}`)}
              value={place[axis]}
              limits={POINT_LIMITS[axis]}
              isDisabled={readOnly}
              onChange={(value) =>
                move(
                  moveLabel,
                  placePoint(track, point, { ...place, [axis]: value }, others),
                  `track:${scene}:${name}:${point}:${axis}`,
                )
              }
              onDone={() => studio.seal()}
            />
          ))}
        </div>
      )}
      {!readOnly && (
        <div
          className="pr-track-moves"
          role="group"
          aria-label={words.t('production.track.moves', { part: moving })}
          onKeyDown={onKeyDown}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) studio.seal();
          }}
        >
          <MoveButtons turns={false} onStep={(step, again) => nudge(KEY_OF[step]!, big, again)} />
          <Toggle isSelected={big} onChange={setBig}>
            {words.t('production.track.big')}
          </Toggle>
        </div>
      )}
      {point !== null && (
        <>
          <div className="pr-track-direction">
            {/* The buttons have it as their name. */}
            <span className="pr-picker-label" aria-hidden="true">
              {words.t('production.track.direction')}
            </span>
            <Segmented
              label={words.t('production.track.direction')}
              isDisabled={readOnly}
              options={[
                { id: 'worked', label: words.t('production.track.direction.worked') },
                { id: 'own', label: words.t('production.track.direction.own') },
              ]}
              value={own ? 'own' : 'worked'}
              onChange={(which) => {
                // It starts from what it already is.
                const now = Math.round(trackDirection(track, point) * 1000) / 1000;
                allOrNot(
                  words.t('production.objects.turnStep', { name: moving }),
                  turnTrackPoint(track, point, which === 'own' ? now : undefined),
                  '',
                );
              }}
            />
          </div>
          {own && (
            <NumberBox
              key={`${name}-${point}-turn`}
              label={words.t('production.objects.turn')}
              value={trackDirection(track, point)}
              limits={FIELD_LIMITS.turn}
              isDisabled={readOnly}
              onChange={(turns) => {
                const made = turnTrackPoint(track, point, turns);
                change(
                  words.t('production.objects.turnStep', { name: moving }),
                  made,
                  made.stopped && words.t('production.track.refused.slope'),
                  `track:${scene}:${name}:${point}:turn`,
                );
              }}
              onDone={() => studio.seal()}
            />
          )}
          {!readOnly && (
            <div className="pr-track-buttons">
              <Button variant="quiet" icon="add" onPress={addAfter}>
                {words.t('production.track.addPoint')}
              </Button>
              <Button variant="quiet" icon="arrow_downward" onPress={toGround}>
                {words.t('production.objects.toGround')}
              </Button>
              <Button variant="quiet" icon="remove" onPress={removeIt}>
                {words.t('production.track.removePoint')}
              </Button>
            </div>
          )}
        </>
      )}
      {/* Always here, so a screen reader says it when it comes. */}
      <p role="status" className="pr-objects-note">
        {note ?? ''}
      </p>
    </div>
  );
}

function placeWords(name: string, at: { x: number; y: number; z: number }): string {
  const round = (n: number) => Math.round(n * 100) / 100 + 0;
  return words.t('production.track.placed', {
    name,
    x: round(at.x),
    y: round(at.y),
    z: round(at.z),
  });
}
