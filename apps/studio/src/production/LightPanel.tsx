/**
 * A placed light's own values (spec 21 section 5): its colour, brightness and reach and, for a
 * spotlight, its cone. They start as its Backstage item's, and only what differs is kept. Each
 * change is one undo step, a run of typing in a box counting as one.
 */
import { withObject, type SceneId } from '@storystage/production';
import {
  COLOR_BYTES,
  type LightChange,
  type LightLook,
  type SceneObjectSetup,
} from '@storystage/story-api';
import { word as storyWord } from '@storystage/story-api/editing';
import { Icon, useThemeStyle } from '@storystage/ui';
import {
  Button as AriaButton,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  NumberField,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import { LIGHT_LIMITS, changedLight, lightShown, type LightNumber } from './lights.ts';

const STEP_WORD = {
  colour: 'production.light.colourStep',
  brightness: 'production.light.brightnessStep',
  reach: 'production.light.reachStep',
  coneDegrees: 'production.light.coneDegreesStep',
} as const;

const NAMES = Object.keys(COLOR_BYTES) as (keyof typeof COLOR_BYTES)[];
const isNamed = (colour: string): colour is keyof typeof COLOR_BYTES =>
  Object.hasOwn(COLOR_BYTES, colour);
const css = (colour: string) =>
  isNamed(colour) ? `rgb(${COLOR_BYTES[colour].join(' ')})` : colour;

/** The Story API's colours, after the light's own and any other the film has given it. */
function coloursFor(item: LightLook, now: string): { id: string; name: string }[] {
  const other = (id: string, name: string) => (isNamed(id) ? [] : [{ id, name }]);
  return [
    ...other(item.colour, words.t('production.light.ownColour')),
    ...(now === item.colour ? [] : other(now, words.t('production.light.otherColour'))),
    ...NAMES.map((c) => ({ id: c, name: storyWord(`value.Color.${c}`) })),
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
  const themeStyle = useThemeStyle();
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
      <Select
        className="pr-picker"
        selectedKey={shown.colour}
        isDisabled={readOnly}
        onSelectionChange={(key) => {
          if (key !== null && key !== shown.colour) change('colour', { colour: String(key) });
        }}
      >
        <Label className="pr-picker-label">{words.t('production.light.colour')}</Label>
        <AriaButton className="pr-picker-button">
          <SelectValue className="pr-light-colour" />
          <Icon name="arrow_drop_down" />
        </AriaButton>
        <Popover className="ss-root sb-popover" style={themeStyle}>
          <ListBox className="sb-menu" items={coloursFor(item, shown.colour)}>
            {(c) => (
              <ListBoxItem id={c.id} className="sb-menu-item pr-light-colour" textValue={c.name}>
                <span className="pr-light-swatch" style={{ background: css(c.id) }} aria-hidden />
                {c.name}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </Select>
      {boxes.map((field) => {
        // Widened to take in the value it has, as an object's boxes are (`limitsOf`).
        const { min, max, step } = LIGHT_LIMITS[field];
        const now = shown[field];
        return (
          <NumberField
            key={`${name}-${field}`}
            className="pr-number"
            value={now}
            minValue={Math.min(min, now)}
            maxValue={Math.max(max, now)}
            step={step}
            isDisabled={readOnly}
            formatOptions={{ maximumFractionDigits: 3 }}
            onChange={(value) => {
              if (Number.isFinite(value)) change(field, { [field]: value });
            }}
            onBlur={() => studio.seal()}
          >
            <Label className="pr-number-label">{words.t(`production.light.${field}`)}</Label>
            <Input className="ss-input pr-number-input" />
          </NumberField>
        );
      })}
    </div>
  );
}
