/**
 * A list of colours with their swatches: a light's own colour (`LightPanel`) and the paint an
 * object starts with (`ObjectsPanel`). The Story API's colours come last, after what the caller
 * puts first: the item's own, and a colour that isn't one of them, as an Alice world can have.
 */
import { COLOR_BYTES } from '@storystage/story-api';
import { word as storyWord } from '@storystage/story-api/editing';
import { Icon, useThemeStyle } from '@storystage/ui';
import {
  Button as AriaButton,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
  Text,
} from 'react-aria-components';

const NAMES = Object.keys(COLOR_BYTES) as (keyof typeof COLOR_BYTES)[];

/** Whether it's one of the Story API's colours, rather than a `#rrggbb`. */
export const isNamedColour = (colour: string): colour is keyof typeof COLOR_BYTES =>
  Object.hasOwn(COLOR_BYTES, colour);

const css = (colour: string) =>
  isNamedColour(colour) ? `rgb(${COLOR_BYTES[colour].join(' ')})` : colour;

export interface ColourChoice {
  readonly id: string;
  readonly name: string;
  /** False for one with no single colour to show: a model's own. */
  readonly swatch?: boolean;
}

/** Every colour the Story API names. */
export const namedColours = (): readonly ColourChoice[] =>
  NAMES.map((c) => ({ id: c, name: storyWord(`value.Color.${c}`) }));

export function ColourSelect({
  label,
  colours,
  chosen,
  hint,
  isDisabled,
  onChoose,
}: {
  label: string;
  colours: readonly ColourChoice[];
  chosen: string;
  /** What a choice does, where it may surprise: under the list, and read out with it. */
  hint?: string | undefined;
  isDisabled: boolean;
  /** A different one was chosen. */
  onChoose: (id: string) => void;
}) {
  const themeStyle = useThemeStyle();
  return (
    <Select
      className="pr-picker"
      selectedKey={chosen}
      isDisabled={isDisabled}
      onSelectionChange={(key) => {
        if (key !== null && key !== chosen) onChoose(String(key));
      }}
    >
      <Label className="pr-picker-label">{label}</Label>
      <AriaButton className="pr-picker-button">
        <SelectValue className="pr-colour" />
        <Icon name="arrow_drop_down" />
      </AriaButton>
      {hint && (
        <Text slot="description" className="pr-colour-hint">
          {hint}
        </Text>
      )}
      <Popover className="ss-root sb-popover" style={themeStyle}>
        <ListBox className="sb-menu" items={colours}>
          {(c) => (
            <ListBoxItem id={c.id} className="sb-menu-item pr-colour" textValue={c.name}>
              <span
                className="pr-colour-swatch"
                {...(c.swatch === false
                  ? { 'data-own': true }
                  : { style: { background: css(c.id) } })}
                aria-hidden
              />
              {c.name}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </Select>
  );
}
