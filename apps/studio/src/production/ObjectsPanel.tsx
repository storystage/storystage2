/**
 * Objects in this scene (`07-ux.md` section 7.2): the scene's set-up as a list beside the view,
 * its keyboard path, as the sketches are on a frame: its objects, its markers, then its tracks,
 * which have a panel of their own (`TrackPanel`). Choosing one
 * shows its fields: x, y and z in metres, its turn in turns (Alice's unit) and, for an object, its
 * size and its colour, its model's own until one is chosen. A light has no size: it has its own values (`LightPanel`) and, for a spotlight, a tilt. Typing in a field moves it on the stage, as one undo step for each run of typing ("Move
 * penguin"). The choice is the scene view's too: clicking an object or a marker on the stage
 * chooses it here, and choosing it here gives it the stage's outline and handles. From the
 * keyboard, Enter (or Space) picks the focused one up: the arrow keys, Page Up and Page Down,
 * [ and ], and + and − move, raise, turn and resize it, and Enter, Space or Esc puts it down,
 * saying where it is. One pick-up is one undo step, as one drag is.
 */
import type { SceneId } from '@storystage/production';
import type { EditableStage } from '@storystage/stage';
import type { LightLook, SceneObjectSetup, TrackSetup, Transform } from '@storystage/story-api';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ListBox, ListBoxItem, type Key } from 'react-aria-components';
import { FoldButton } from '../folds.tsx';
import { words } from '../strings.ts';
import { useStageFold } from './folds.ts';
import type { Studio } from '../studio.ts';
import type { NodeId } from '@storystage/ast';
import {
  canChangeModel,
  removeObject,
  withObject,
  type SceneRefusal,
} from '@storystage/production';
import { Button, NeutralNote } from '@storystage/ui';
import {
  FIELD_LIMITS,
  fieldOf,
  nudgeObject,
  withField,
  withMarker,
  withObjectTransform,
  type SetupField,
} from './setup.ts';
import { MarkerButtons } from './MarkerButtons.tsx';
import { removeMarker } from './markers.ts';
import { refusalWords } from './refusals.ts';
import { ColourSelect, isNamedColour, namedColours, type ColourChoice } from './ColourSelect.tsx';
import { LightPanel } from './LightPanel.tsx';
import { darkLights, isLight } from './lights.ts';
import { NumberBox } from './NumberBox.tsx';
import { PosePanel } from './PosePanel.tsx';
import type { PoseJoint } from './pose.ts';
import {
  BillboardLook,
  BillboardPictures,
  isBillboard,
  isPicturedShape,
  PictureOnShape,
  type PictureTools,
} from './BillboardFields.tsx';
import { ShapeSides, TextWords, hasSides } from './ShapeFields.tsx';
import { TrackPanel, stoppedWords } from './TrackPanel.tsx';
import { nudgeTrack, otherMetres, removeTrack, writeTrack } from './tracks.ts';

const OBJECT_FIELDS: readonly SetupField[] = ['x', 'y', 'z', 'turn', 'size'];
/** A marker has a place and a turn, and no size. */
const MARKER_FIELDS: readonly SetupField[] = ['x', 'y', 'z', 'turn'];
/** Nor has a light; a spotlight has a tilt too (spec 21 section 5). */
const SPOT_FIELDS: readonly SetupField[] = ['x', 'y', 'z', 'turn', 'tilt'];

const STEP_WORD: Record<
  SetupField,
  | 'production.objects.moveStep'
  | 'production.objects.turnStep'
  | 'production.objects.tiltStep'
  | 'production.objects.sizeStep'
> = {
  x: 'production.objects.moveStep',
  y: 'production.objects.moveStep',
  z: 'production.objects.moveStep',
  turn: 'production.objects.turnStep',
  tilt: 'production.objects.tiltStep',
  size: 'production.objects.sizeStep',
};

/** The first colour on an object's list: its model's own, with no paint in the film. */
const OWN_COLOURS = 'own';

/** What an object can be painted: back to its own, any other colour it has now, then the list. */
const paintsFor = (now: string | undefined): readonly ColourChoice[] => [
  { id: OWN_COLOURS, name: words.t('production.objects.ownColours'), swatch: false },
  ...(now === undefined || isNamedColour(now)
    ? []
    : [{ id: now, name: words.t('production.light.otherColour') }]),
  ...namedColours(),
];

/** A marker's key in the list and in `chosen`: object names can't hold a colon. */
export const MARKER_KEY = 'marker:';
/** And a track's. */
export const TRACK_KEY = 'track:';

/** A track's part of the panel, shared with the scene view: a drag there changes it too. */
export interface TrackChoice {
  /** The chosen point, from 0, or `null` for the whole track. */
  readonly point: number | null;
  readonly onPoint: (track: string, point: number | null) => void;
  /** What the last change said. */
  readonly note: string | null;
  readonly onNote: (words: string | null) => void;
}
const NO_TRACK: TrackChoice = { point: null, onPoint: () => {}, note: null, onNote: () => {} };

/** One row of the list: an object, a marker or a track. */
interface Placed {
  readonly key: string;
  readonly name: string;
  readonly transform: Transform;
  /** The object, or null for a marker. */
  readonly object: SceneObjectSetup | null;
  readonly track?: undefined;
}
interface Tracked {
  readonly key: string;
  readonly name: string;
  readonly track: TrackSetup;
  readonly object: null;
}
type Entry = Placed | Tracked;

export function ObjectsPanel({
  studio,
  scene,
  modelName,
  onReveal,
  chosen,
  onChoose,
  onAnnounce = () => {},
  poseJoints = () => [],
  lightOf = () => null,
  takesPaint = () => true,
  isPerson = () => false,
  onAnother,
  poseStage = null,
  poseShown = 0,
  trackChoice = NO_TRACK,
  pictures = null,
}: {
  studio: Studio;
  /** The scene view's stage, for Pose on the stage (7.16): null until it shows the set-up. */
  poseStage?: EditableStage | null;
  /** How many times that stage has shown the set-up: Pose asks it again after each. */
  poseShown?: number;
  trackChoice?: TrackChoice;
  /** The film's pictures, for a billboard. */
  pictures?: PictureTools | null;
  /** The joints an object can be posed by, from its model's joints and its class's joint map. */
  poseJoints?: (object: SceneObjectSetup) => readonly PoseJoint[];
  /** A light's own values in Backstage (spec 21 section 5), or null until it opens. */
  lightOf?: (object: SceneObjectSetup) => LightLook | null;
  /** False for a model that paint barely shows on: one that glows, such as the sun. */
  takesPaint?: (object: SceneObjectSetup) => boolean;
  /** A person, whose paint colours their skin and hair too: the panel says so (D). */
  isPerson?: (object: SceneObjectSetup) => boolean;
  /** Opens Backstage to choose another model for an object, by its name. */
  onAnother?: ((name: string) => void) | undefined;
  /** Says a pick-up and a put-down to a screen reader. */
  onAnnounce?: (words: string) => void;
  /** What's chosen, here or on the stage: an object's name, or `marker:` or `track:` and an id. */
  chosen: string | null;
  onChoose: (key: string | null) => void;
  /** Opens the Code editor at a block: Remove says where the code uses an object. */
  onReveal?: (node: NodeId) => void;
  scene: SceneId;
  /** A model's name in Backstage, for the list: "Emperor penguin". */
  modelName: (object: SceneObjectSetup) => string | null;
}) {
  const [rolled, roll] = useStageFold('objects');
  // One chosen on the stage comes into view in a long list. Only the list moves, not the page.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = list.current?.querySelector('[role="option"][aria-selected="true"]');
    if (!list.current || !row) return;
    const all = list.current.getBoundingClientRect();
    const one = row.getBoundingClientRect();
    if (one.top < all.top) list.current.scrollTop -= all.top - one.top + 3;
    else if (one.bottom > all.bottom) list.current.scrollTop += one.bottom - all.bottom + 3;
  }, [chosen, rolled]);
  const p = studio.production;
  const setup = p.scenes.find((s) => s.id === scene)?.setup;
  const entries: Entry[] = [
    ...(setup?.objects ?? []).map((o) => ({
      key: o.id as string,
      name: o.id as string,
      transform: o.transform,
      object: o,
    })),
    ...(setup?.markers ?? []).map((m) => ({
      key: `${MARKER_KEY}${m.id}`,
      name: m.id,
      transform: m.transform,
      object: null,
    })),
    ...(setup?.tracks ?? []).map((track) => ({
      key: `${TRACK_KEY}${track.id}`,
      name: track.id,
      track,
      object: null,
    })),
  ];
  const entry = entries.find((e) => e.key === chosen) ?? null;
  const readOnly = studio.readOnly !== null;
  const dark = darkLights(setup?.objects ?? []);
  const light = entry?.object && isLight(entry.object) ? lightOf(entry.object) : null;
  /** A marker and a light have no size of their own. */
  const sized = (e: Entry) => e.object !== null && !isLight(e.object);
  const fields = (e: Placed) =>
    // A shape's own sides say how big it is, so it has no Size as well (D).
    sized(e) && !(e.object && hasSides(e.object))
      ? OBJECT_FIELDS
      : light?.kind === 'spot'
        ? SPOT_FIELDS
        : MARKER_FIELDS;
  // What the last Remove said: refused while code uses the object, with where.
  const [refusal, setRefusal] = useState<{ name: string; refusal: SceneRefusal } | null>(null);
  // The entry picked up from the keyboard, and which pick-up this is, for its one undo step.
  const [lifted, setLifted] = useState<string | null>(null);
  const lifts = useRef(0);
  const camera = setup?.camera.transform ?? null;

  /** An object that can be painted, or that has a paint to take off. */
  const paintable = (o: SceneObjectSetup) =>
    !isLight(o) && (o.paint !== undefined || takesPaint(o));
  const paint = (o: SceneObjectSetup, id: string) => {
    const next = withObject(p, scene, o.id, { paint: id === OWN_COLOURS ? null : id });
    if (!('code' in next))
      studio.commit(words.t('production.light.colourStep', { name: o.id }), next);
  };

  /** The production with an entry given a new transform. */
  const placed = (e: Placed, transform: Transform) =>
    e.object
      ? withObjectTransform(studio.production, scene, e.name, transform)
      : withMarker(studio.production, scene, e.name, transform);

  const putDown = () => {
    if (lifted === null) return;
    const e = entries.find((k) => k.key === lifted);
    setLifted(null);
    studio.seal();
    if (!e) return;
    if (e.track) return onAnnounce(words.t('production.track.putDown', { name: e.name }));
    const where = {
      name: e.name,
      x: fieldOf(e.transform, 'x'),
      y: fieldOf(e.transform, 'y'),
      z: fieldOf(e.transform, 'z'),
      turn: fieldOf(e.transform, 'turn'),
    };
    onAnnounce(
      sized(e)
        ? words.t('production.objects.putDown', { ...where, size: fieldOf(e.transform, 'size') })
        : words.t('production.objects.putDownMarker', where),
    );
  };

  // Before the list's own keys: while something is up, its keys move it, not the focus.
  const onKeyDownCapture = (k: KeyboardEvent<HTMLDivElement>) => {
    if (k.altKey || k.ctrlKey || k.metaKey) return;
    const key = (k.target as HTMLElement).closest('[data-key]')?.getAttribute('data-key');
    const e = entries.find((x) => x.key === key);
    if (!e) return;
    const stop = () => {
      k.preventDefault();
      k.stopPropagation();
    };
    if (lifted !== e.key) {
      if ((k.key === 'Enter' || k.key === ' ') && !readOnly && camera) {
        stop();
        onChoose(e.key);
        setLifted(e.key);
        lifts.current += 1;
        const how = e.track
          ? 'production.track.pickedUp'
          : sized(e)
            ? 'production.objects.pickedUp'
            : 'production.objects.pickedUpNoSize';
        onAnnounce(words.t(how, { name: e.name }));
      }
      return;
    }
    if (k.key === 'Enter' || k.key === ' ' || k.key === 'Escape') {
      stop();
      return putDown();
    }
    // Nothing else happens to the list while something is up.
    const nothing = () => {
      if (k.key.startsWith('Arrow') || k.key === 'Home' || k.key === 'End' || k.key.length === 1)
        stop();
    };
    if (e.track) {
      const others = otherMetres(setup?.tracks ?? [], e.name);
      const at = camera && nudgeTrack(e.track, null, k.key, k.shiftKey, camera, others);
      if (!at) return nothing();
      stop();
      trackChoice.onNote(at.stopped && stoppedWords(at.stopped, e.name));
      const label = words.t(STEP_WORD[at.kind === 'move' ? 'x' : 'size'], { name: e.name });
      const lift = `lift:${scene}:${e.key}:${lifts.current}`;
      writeTrack(studio, scene, e.name, label, at.track, e.track.rails, lift);
      return;
    }
    const nudge = camera && nudgeObject(e.transform, k.key, k.shiftKey, camera);
    if (!nudge || (nudge.kind === 'size' && !sized(e))) return nothing();
    stop();
    studio.commit(
      words.t(STEP_WORD[nudge.kind === 'move' ? 'x' : nudge.kind], { name: e.name }),
      placed(e, nudge.transform),
      `lift:${scene}:${e.key}:${lifts.current}`,
    );
  };

  const remove = (e: Entry) => {
    const name = e.name;
    const label = words.t('production.objects.removeStep', { name });
    const removes = e.object ? removeObject : e.track ? removeTrack : removeMarker;
    const result = removes(p, scene, name, label);
    if (!result.ok) return setRefusal({ name, refusal: result.refusal });
    const done = studio.step(result.step);
    if (!done.ok) return setRefusal({ name, refusal: { code: 'refused', reason: done.reason } });
    setRefusal(null);
    onChoose(null);
  };

  const removeButton = (e: Entry) => (
    <Button
      variant="quiet"
      icon="delete"
      aria-label={words.t('production.objects.removeNamed', { name: e.name })}
      onPress={() => remove(e)}
    >
      {words.t('production.objects.remove')}
    </Button>
  );

  const head = (
    <div className="pr-card-head">
      <h2 id="pr-objects-title" className="pr-objects-title">
        {words.t('production.objects.title')}
      </h2>
      <FoldButton
        rolled={rolled}
        onRoll={roll}
        rollName={words.t('production.objects.rollUp')}
        unfoldName={words.t('production.objects.unfold')}
      />
    </div>
  );
  if (rolled)
    return (
      <section className="pr-objects" aria-labelledby="pr-objects-title">
        {head}
      </section>
    );
  return (
    <section className="pr-objects" aria-labelledby="pr-objects-title">
      {head}
      {entries.length === 0 ? (
        <p className="pr-objects-note">{words.t('production.objects.none')}</p>
      ) : (
        <div
          className="pr-objects-keys"
          onKeyDownCapture={onKeyDownCapture}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) putDown();
          }}
        >
          <ListBox
            ref={list}
            className="pr-objects-list"
            aria-labelledby="pr-objects-title"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={chosen === null ? [] : [chosen]}
            onSelectionChange={(keys) => {
              if (keys === 'all') return;
              const [key] = keys as Set<Key>;
              onChoose(key === undefined ? null : String(key));
            }}
            items={entries.map((e) => ({ id: e.key, e }))}
            dependencies={[lifted, [...dark].join()]}
          >
            {({ id, e }) => {
              const model = e.object
                ? modelName(e.object)
                : words.t(e.track ? 'production.track.kind' : 'production.objects.marker');
              return (
                <ListBoxItem
                  id={id}
                  className="pr-object"
                  textValue={e.name}
                  data-lifted={lifted === id || undefined}
                >
                  <span className="pr-object-name">{e.name}</span>
                  {model && <span className="pr-object-model">{model}</span>}
                  {e.object && dark.has(e.object.id) && (
                    <span className="pr-object-dark">{words.t('production.light.dark')}</span>
                  )}
                </ListBoxItem>
              );
            }}
          </ListBox>
        </div>
      )}
      {entry?.track && (
        <>
          <TrackPanel
            key={entry.key}
            studio={studio}
            scene={scene}
            track={entry.track}
            point={trackChoice.point}
            note={trackChoice.note}
            view={() => poseStage?.viewTransform() ?? camera!}
            onPoint={(point) => trackChoice.onPoint(entry.name, point)}
            onNote={trackChoice.onNote}
            onRenamed={(name) => {
              setRefusal(null);
              onChoose(`${TRACK_KEY}${name}`);
            }}
            onAnnounce={onAnnounce}
          />
          {!readOnly && removeButton(entry)}
        </>
      )}
      {entry && !entry.track && (
        <div
          className="pr-object-fields"
          role="group"
          tabIndex={-1}
          aria-label={words.t('production.objects.fieldsOf', { name: entry.name })}
        >
          {entry.object && isBillboard(entry.object) && pictures && (
            <BillboardPictures
              key={`${entry.key}-pictures`}
              studio={studio}
              scene={scene}
              object={entry.object}
              tools={pictures}
              onAnnounce={onAnnounce}
            />
          )}
          {entry.object && isPicturedShape(entry.object) && pictures && (
            <PictureOnShape
              key={`${entry.key}-picture`}
              studio={studio}
              scene={scene}
              object={entry.object}
              tools={pictures}
              onAnnounce={onAnnounce}
            />
          )}
          {fields(entry).map((field) => (
            <NumberBox
              key={`${entry.key}-${field}`}
              label={words.t(`production.objects.${field}`)}
              value={fieldOf(entry.transform, field)}
              limits={FIELD_LIMITS[field]}
              isDisabled={readOnly}
              onChange={(value) =>
                studio.commit(
                  words.t(STEP_WORD[field], { name: entry.name }),
                  placed(entry, withField(entry.transform, field, value)),
                  `object:${scene}:${entry.key}:${field}`,
                )
              }
              onDone={() => studio.seal()}
            />
          ))}
          {entry.object && (
            <ShapeSides
              key={`${entry.key}-sides`}
              studio={studio}
              scene={scene}
              object={entry.object}
            />
          )}
          {entry.object?.class === 'Text' && (
            <TextWords
              key={`${entry.key}-words`}
              studio={studio}
              scene={scene}
              object={entry.object}
              onAnnounce={onAnnounce}
            />
          )}
          {entry.object && isBillboard(entry.object) && (
            <BillboardLook
              key={`${entry.key}-look`}
              studio={studio}
              scene={scene}
              object={entry.object}
            />
          )}
          {entry.object && !isBillboard(entry.object) && paintable(entry.object) && (
            <ColourSelect
              key={`${entry.key}-colour`}
              label={words.t('production.light.colour')}
              colours={paintsFor(entry.object.paint)}
              chosen={entry.object.paint ?? OWN_COLOURS}
              hint={
                isPerson(entry.object)
                  ? words.t('production.objects.colourPerson', { name: entry.name })
                  : isPicturedShape(entry.object)
                    ? words.t('billboard.shapeColourHelp')
                    : undefined
              }
              isDisabled={readOnly}
              onChoose={(id) => entry.object && paint(entry.object, id)}
            />
          )}
          {!readOnly &&
            onAnother &&
            entry.object &&
            !isBillboard(entry.object) &&
            canChangeModel(entry.object) && (
              <div className="pr-object-another">
                <Button
                  variant="quiet"
                  icon="category"
                  aria-label={words.t('production.another.buttonNamed', { name: entry.name })}
                  onPress={() => {
                    setRefusal(null);
                    onAnother(entry.name);
                  }}
                >
                  {words.t('production.another.button')}
                </Button>
              </div>
            )}
          {!readOnly && !entry.object && (
            <MarkerButtons
              studio={studio}
              scene={scene}
              name={entry.name}
              transform={entry.transform}
              onRenamed={(name) => {
                setRefusal(null);
                onChoose(`${MARKER_KEY}${name}`);
              }}
              onAnnounce={onAnnounce}
            />
          )}
          {!readOnly && removeButton(entry)}
        </div>
      )}
      {entry?.object && light && (
        <LightPanel
          key={entry.key}
          studio={studio}
          scene={scene}
          object={entry.object}
          item={light}
        />
      )}
      {entry?.object && poseJoints(entry.object).length > 0 && (
        <PosePanel
          key={entry.key}
          studio={studio}
          scene={scene}
          object={entry.object}
          joints={poseJoints(entry.object)}
          stage={poseStage}
          shown={poseShown}
          onAnnounce={onAnnounce}
        />
      )}
      {refusal && (
        <NeutralNote>
          <span role="status">{refusalWords(refusal.refusal, refusal.name)}</span>
          {refusal.refusal.code === 'objectInUse' && refusal.refusal.uses[0] && onReveal && (
            <>
              {' '}
              <Button
                variant="secondary"
                icon="extension"
                onPress={() => {
                  if (refusal.refusal.code === 'objectInUse' && refusal.refusal.uses[0])
                    onReveal(refusal.refusal.uses[0]);
                }}
              >
                {words.t('production.check.block')}
              </Button>
            </>
          )}
        </NeutralNote>
      )}
    </section>
  );
}
