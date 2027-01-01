/**
 * What only a billboard has in Objects in this scene (the owner, 30 Dec 2026): a picture for its
 * front and one for its back, how see-through it is, and a colour for each side. The film keeps a
 * picture that's drawn afresh, never the file it came from or that file's name (S4's
 * `importPicture`). Each change is one undo step.
 */
import { pictureSize } from '@storystage/backstage';
import {
  FILM_PICTURE_LIMITS,
  importPicture,
  PICTURE_ACCEPT,
  PICTURE_REFUSALS,
  redrawPicture,
  withObject,
  withPicture,
  withPictureChanged,
  type BillboardSide,
  type FilmPicture,
  type RedrawnPicture,
  type SceneId,
} from '@storystage/production';
import { takesPicture, type SceneObjectSetup } from '@storystage/story-api';
import { Button, NeutralNote, RadioCards } from '@storystage/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { acceptFor } from '../fileInputs.ts';
import type { FilmPictures } from '../picture/filmPictures.ts';
import { PictureDialog } from '../picture/PictureDialog.tsx';
import { PictureThumb } from '../picture/PictureThumb.tsx';
import { smallPicture } from '../picture/smallPicture.ts';
import { useSettingsFrom } from '../settings/settingsFrom.ts';
import { choiceOf, licenceWord } from '../sound/SoundLicence.tsx';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { ColourSelect, isNamedColour, namedColours, type ColourChoice } from './ColourSelect.tsx';
import { NumberBox } from './NumberBox.tsx';

/** What the panel needs for a billboard's pictures. */
export interface PictureTools {
  /** The open film's pictures. */
  readonly files: FilmPictures;
  /** False where the school, or this device's settings, switched adding off (`pictures.add`). */
  readonly canAdd: boolean;
  /** Draws a picked one afresh. A test gives its own. */
  readonly redraw?: (bytes: Uint8Array) => Promise<RedrawnPicture>;
}

/** A picture is on one side of a billboard, or all round a shape. */
const placeOf = (o: SceneObjectSetup, side: BillboardSide) => (isBillboard(o) ? side : 'shape');

/** Whether an object is a simple shape, which can have one picture (the owner, 31 Dec 2026). */
export const isShape = (o: SceneObjectSetup): boolean =>
  !isBillboard(o) && takesPicture(o, 'front');

/** Whether an object is a billboard that can show pictures: a board, not a model. */
export const isBillboard = (o: SceneObjectSetup): boolean =>
  o.class === 'Billboard' && typeof o.model !== 'string';

interface Props {
  readonly studio: Studio;
  readonly scene: SceneId;
  readonly object: SceneObjectSetup;
}

/** The owner's two, 31 Dec 2026: every shape starts with the first. */
const LIGHTS = [
  { value: 'file', label: words.t('billboard.light.file') },
  { value: 'scene', label: words.t('billboard.light.scene') },
] as const;
const SIDES = ['front', 'back'] as const;
const SHOWN = { front: 'frontPicture', back: 'backPicture' } as const;

/** A billboard's pictures, one on each side, or a shape's own. */
export function ObjectPictures({
  tools,
  onAnnounce,
  ...props
}: Props & { tools: PictureTools; onAnnounce: (words: string) => void }) {
  const from = useSettingsFrom();
  const bestSize = useId();
  return (
    <div className="bp-pictures">
      {(isBillboard(props.object) ? SIDES : SIDES.slice(0, 1)).map((side) => (
        <OneSide
          key={side}
          side={side}
          tools={tools}
          onAnnounce={onAnnounce}
          bestSize={bestSize}
          {...props}
        />
      ))}
      {props.studio.readOnly === null &&
        (tools.canAdd ? (
          <>
            <p id={bestSize} className="bp-note">
              {words.t('billboard.bestSize')}
            </p>
            <p className="bp-note">{words.t('billboard.people')}</p>
          </>
        ) : (
          <NeutralNote>
            {words.t(from === 'school' ? 'billboard.addOff' : 'billboard.addOffHere')}
          </NeutralNote>
        ))}
    </div>
  );
}

function OneSide({
  studio,
  scene,
  object,
  side,
  tools,
  onAnnounce,
  bestSize,
}: Props & {
  side: BillboardSide;
  tools: PictureTools;
  onAnnounce: (words: string) => void;
  /** The id of the line that says how big a picture is best. */
  bestSize: string;
}) {
  const titleId = useId();
  const smallId = useId();
  const group = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<{
    readonly picture: FilmPicture;
    readonly bytes: Uint8Array;
    readonly smaller: boolean;
  } | null>(null);
  const [sourcing, setSourcing] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  // The film as the last change left it, and whether this panel is still here, for a picture that
  // was read while the learner did something else.
  const latest = useRef({ studio, tools });
  useEffect(() => {
    latest.current = { studio, tools };
  });
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const name = object.id;
  const readOnly = studio.readOnly !== null;
  const id = object[SHOWN[side]];
  const picture = studio.production.manifest.pictures?.find((c) => c.id === id) ?? null;
  const at = placeOf(object, side);
  const { canAdd } = tools;
  const said = (key: 'add' | 'change') => words.t(`billboard.${key}.${at}`, { name });

  const place = (next: FilmPicture, bytes: Uint8Array) => {
    setAsking(null);
    const now = latest.current;
    if (!now.tools.canAdd || now.studio.readOnly !== null) return;
    now.tools.files.add(next, bytes);
    const changed = withPicture(now.studio.production, scene, name, side, next);
    if ('code' in changed) return setProblem(words.t('production.objects.notDone'));
    const step = words.t(picture ? 'billboard.step.change' : 'billboard.step.add', { name });
    now.studio.commit(step, changed);
    onAnnounce(words.t(`billboard.done.${at}`, { name }));
  };

  const pick = async (file: File) => {
    setProblem(null);
    setReading(true);
    const film = tools.files.film;
    let longest = 0;
    const read = async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const size = pictureSize(bytes);
      if (size) longest = Math.max(size.width, size.height);
      return bytes;
    };
    const result = await importPicture(
      latest.current.studio.production,
      { size: file.size, read },
      tools.redraw ?? redrawPicture,
    ).catch(() => ({ ok: false, message: PICTURE_REFUSALS.wontOpen }) as const);
    if (!here.current) return;
    setReading(false);
    // Another film with the same scene and billboard was opened meanwhile (S8).
    if (tools.files.film !== film) return;
    if (!result.ok) return setProblem(result.message);
    // The film shows it already, so where it's from has been answered.
    if (result.there) return place(result.picture, result.bytes);
    setAsking({ ...result, smaller: longest > FILM_PICTURE_LIMITS.side });
  };

  const remove = () => {
    const changed = withPicture(studio.production, scene, name, side, null);
    if ('code' in changed) return;
    studio.commit(words.t('billboard.step.remove', { name }), changed);
    onAnnounce(words.t(`billboard.removed.${at}`, { name }));
    setProblem(null);
    // Its own button goes with the picture.
    const add = group.current?.querySelector<HTMLElement>('.bp-choose button');
    (add ?? group.current)?.focus();
  };

  const change = (step: string, next: (c: FilmPicture) => FilmPicture, mergeKey?: string) => {
    if (picture)
      studio.commit(step, withPictureChanged(studio.production, picture.id, next), mergeKey);
  };
  /** How bright a shape's picture is. A billboard's is always as bright as its file. */
  const light = (chosen: 'file' | 'scene') => {
    const next = withObject(studio.production, scene, name, {
      pictureLight: chosen === 'scene' ? 'scene' : null,
    });
    if (!('code' in next)) studio.commit(words.t('billboard.step.light', { name }), next);
  };
  /** With nothing typed, it's called what a new one is. */
  const labelOf = (text: string) => text.trim() || words.t('billboard.label');
  // What's typed, while it's what the film has: a space at its end isn't kept.
  const label =
    picture && typed !== null && labelOf(typed) === picture.label ? typed : (picture?.label ?? '');

  const small = picture && canAdd && !readOnly ? smallPicture(picture) : null;
  return (
    <div ref={group} className="bp-side" role="group" aria-labelledby={titleId} tabIndex={-1}>
      <span id={titleId} className="pr-picker-label">
        {words.t(`billboard.${at}`)}
      </span>
      <div className="bp-row">
        {picture && <PictureThumb picture={picture} bytes={tools.files.bytes(picture)} />}
        {picture === null && (readOnly || !canAdd) && (
          <p className="bp-note">{words.t('billboard.none')}</p>
        )}
        <div className="bp-buttons">
          {!readOnly && canAdd && (
            <span className="bp-choose">
              <Button
                variant="quiet"
                {...(picture ? {} : { icon: 'add' as const })}
                aria-label={said(picture ? 'change' : 'add')}
                aria-describedby={small ? `${smallId} ${bestSize}` : bestSize}
                onPress={() => {
                  // Not disabled while one's read: that would lose the keyboard's place.
                  if (!reading) input.current?.click();
                }}
              >
                {words.t(picture ? 'billboard.change' : 'billboard.add')}
              </Button>
              <input
                ref={input}
                type="file"
                hidden
                accept={acceptFor(PICTURE_ACCEPT)}
                aria-hidden="true"
                tabIndex={-1}
                data-testid={`picture-${side}`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // So the same file can be picked again.
                  e.target.value = '';
                  if (file) void pick(file);
                }}
              />
            </span>
          )}
          {!readOnly && picture && (
            <Button
              variant="quiet"
              aria-label={words.t(`billboard.remove.${at}`, { name })}
              onPress={remove}
            >
              {words.t('billboard.remove')}
            </Button>
          )}
        </div>
      </div>
      {reading && (
        <p className="bp-note" role="status">
          {words.t('billboard.reading')}
        </p>
      )}
      {problem && (
        <p className="bp-note" role="alert">
          {problem}
        </p>
      )}
      {small && (
        <div id={smallId}>
          <NeutralNote>{small}</NeutralNote>
        </div>
      )}
      {picture && (
        <>
          <div
            onBlur={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setTyped(null);
              studio.seal();
            }}
          >
            <SpokenField
              field={`picture-${scene}-${name}-${side}`}
              label={words.t('billboard.what')}
              description={words.t('billboard.whatHelp')}
              value={label}
              maxLength={FILM_PICTURE_LIMITS.label}
              isDisabled={readOnly}
              onChange={(text) => {
                setTyped(text);
                change(
                  words.t('billboard.step.what', { name }),
                  (c) => ({ ...c, label: labelOf(text) }),
                  `picture:${picture.id}:label`,
                );
              }}
            />
          </div>
          <div className="bp-row">
            <span className="bp-note">{licenceWords(picture)}</span>
            {!readOnly && (
              <Button
                variant="quiet"
                icon="edit_note"
                aria-label={words.t(`billboard.licence.edit.${at}`, { name })}
                onPress={() => setSourcing(true)}
              >
                {words.t('sound.licence.edit')}
              </Button>
            )}
          </div>
          {at === 'shape' && !readOnly && (
            <RadioCards
              label={<span className="pr-picker-label">{words.t('billboard.light')}</span>}
              options={LIGHTS}
              value={object.pictureLight ?? 'file'}
              onChange={light}
              description={words.t('billboard.light.help')}
            />
          )}
        </>
      )}
      {asking && (
        <PictureDialog
          title={words.t('billboard.licence.heading')}
          picture={asking.picture}
          bytes={asking.bytes}
          smaller={asking.smaller}
          adding
          onSave={(next) => place(next, asking.bytes)}
          onCancel={() => setAsking(null)}
        />
      )}
      {sourcing && picture && (
        <PictureDialog
          title={words.t('billboard.licence.heading')}
          picture={picture}
          bytes={tools.files.bytes(picture)}
          adding={false}
          onSave={(next) => {
            const step = words.t('billboard.step.licence', { name });
            change(step, () => next);
            onAnnounce(step);
            setSourcing(false);
          }}
          onCancel={() => setSourcing(false)}
        />
      )}
    </div>
  );
}

function licenceWords(picture: FilmPicture): string {
  const choice = choiceOf(picture.licence);
  return choice ? licenceWord(choice) : picture.licence;
}

/** No colour of a side's own: white for the front, and the front's for the back. */
const NONE = 'none';
const coloursFor = (own: string, now: string | undefined): readonly ColourChoice[] => [
  { id: NONE, name: own, swatch: false },
  ...(now === undefined || isNamedColour(now)
    ? []
    : [{ id: now, name: words.t('production.light.otherColour') }]),
  ...namedColours(),
];

/** How see-through a billboard is, and its two colours. */
export function BillboardLook({ studio, scene, object }: Props) {
  const name = object.id;
  const isDisabled = studio.readOnly !== null;
  const set = (step: string, change: Parameters<typeof withObject>[3], mergeKey?: string) => {
    const next = withObject(studio.production, scene, name, change);
    if (!('code' in next)) studio.commit(step, next, mergeKey);
  };
  const colour = words.t('production.light.colourStep', { name });
  return (
    <>
      <NumberBox
        label={words.t('billboard.opacity')}
        percent
        value={(object.opacity ?? 1) * 100}
        limits={{ min: 0, max: 100, step: 10 }}
        isDisabled={isDisabled}
        onChange={(value) =>
          set(
            words.t('billboard.step.opacity', { name }),
            { opacity: value / 100 },
            `object:${scene}:${name}:opacity`,
          )
        }
        onDone={() => studio.seal()}
      />
      <ColourSelect
        label={words.t('billboard.frontColour')}
        colours={coloursFor(words.t('production.objects.ownColours'), object.paint)}
        chosen={object.paint ?? NONE}
        isDisabled={isDisabled}
        onChoose={(id) => set(colour, { paint: id === NONE ? null : id })}
      />
      <ColourSelect
        label={words.t('billboard.backColour')}
        colours={coloursFor(words.t('billboard.asFront'), object.backPaint)}
        chosen={object.backPaint ?? NONE}
        hint={words.t('billboard.colourHelp')}
        isDisabled={isDisabled}
        onChoose={(id) => set(colour, { backPaint: id === NONE ? null : id })}
      />
    </>
  );
}
