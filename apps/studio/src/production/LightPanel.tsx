/**
 * A placed light's own values (spec 21 section 5): its colour, brightness and reach and, for a
 * spotlight, its cone. They start as its Backstage item's, and only what differs is kept. Each
 * change is one undo step, a run of typing in a box counting as one.
 */
import { withObject, type SceneId } from '@storystage/production';
import type { LightChange, LightLook, SceneObjectSetup } from '@storystage/story-api';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { ColourSelect, isNamedColour, namedColours, type ColourChoice } from './ColourSelect.tsx';
import { LIGHT_LIMITS, changedLight, lightShown, type LightNumber } from './lights.ts';
import { NumberBox } from './NumberBox.tsx';

const STEP_WORD = {
  colour: 'production.light.colourStep',
  brightness: 'production.light.brightnessStep',
  reach: 'production.light.reachStep',
  coneDegrees: 'production.light.coneDegreesStep',
} as const;

/** The Story API's colours, after the light's own and any other the film has given it. */
function coloursFor(item: LightLook, now: string): readonly ColourChoice[] {
  const other = (id: string, name: string) => (isNamedColour(id) ? [] : [{ id, name }]);
  return [
    ...other(item.colour, words.t('production.light.ownColour')),
    ...(now === item.colour ? [] : other(now, words.t('production.light.otherColour'))),
    ...namedColours(),
  ];
}

export function LightPanel({
  studio,
  scene,
  object,
  item,
}: {
  studio: Studio;
  scene: SceneId;
  object: SceneObjectSetup;
  /** The light's own values in Backstage. */
  item: LightLook;
}) {
  const readOnly = studio.readOnly !== null;
  const name = object.id as string;
  const shown = lightShown(item, object.light);
  const change = (field: keyof typeof STEP_WORD, value: LightChange) => {
    const next = withObject(studio.production, scene, name, {
      light: changedLight(item, object.light, value),
    });
    if ('code' in next) return;
    studio.commit(
      words.t(STEP_WORD[field], { name }),
      next,
      field === 'colour' ? undefined : `light:${scene}:${name}:${field}`,
    );
  };
  const boxes: readonly LightNumber[] =
    item.kind === 'spot' ? ['brightness', 'reach', 'coneDegrees'] : ['brightness', 'reach'];

  return (
    <div
      className="pr-light"
      role="group"
      aria-label={words.t('production.light.valuesOf', { name })}
    >
      <ColourSelect
        label={words.t('production.light.colour')}
        colours={coloursFor(item, shown.colour)}
        chosen={shown.colour}
        isDisabled={readOnly}
        onChoose={(colour) => change('colour', { colour })}
      />
      {boxes.map((field) => (
        <NumberBox
          key={`${name}-${field}`}
          label={words.t(`production.light.${field}`)}
          value={shown[field]}
          limits={LIGHT_LIMITS[field]}
          isDisabled={readOnly}
          onChange={(value) => change(field, { [field]: value })}
          onDone={() => studio.seal()}
        />
      ))}
    </div>
  );
}
