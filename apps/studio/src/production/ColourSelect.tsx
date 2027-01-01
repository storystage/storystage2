/**
 * A list of colours with their swatches: a light's own colour (`LightPanel`) and the paint an
 * object starts with (`ObjectsPanel`). The Story API's colours come last, after what the caller
 * puts first: the item's own, and a colour that isn't one of them, as an Alice world can have.
 * After them all, "Type a colour code…" opens a box for any colour's code (the owner, 1 Jan 2027).
 */
import { COLOR_BYTES, colorName, colourFromCode, isMixedColour } from '@storystage/story-api';
import { mixedColourWords, word as storyWord } from '@storystage/story-api/editing';
import { Button, Icon, TextField, useThemeStyle } from '@storystage/ui';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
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
import { words } from '../strings.ts';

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

/** A colour that has no name, as the list shows it: "mixed blue (#3A7BD5)". */
export const unnamedColour = (colour: string): ColourChoice => ({
  id: colour,
  name: isMixedColour(colour)
    ? words.t('production.colour.mixed', {
        name: mixedColourWords(colour),
        code: colour.toUpperCase(),
      })
    : words.t('production.light.otherColour'),
});

/** A `#rrggbb` in words: "red", or "mixed blue". */
function nameOf(colour: string): string {
  const name = colorName(colour);
  return name ? storyWord(`value.Color.${name}`) : mixedColourWords(colour);
}

/** The last thing on the list: it opens the box, and is never what something has. */
const OTHER = 'other-colour';

/** A colour's code, for the box to start with. Nothing for a model's own colours. */
function codeOf(colour: string): string {
  if (isMixedColour(colour)) return colour.toUpperCase();
  if (!isNamedColour(colour)) return '';
  const two = (byte: number) => byte.toString(16).padStart(2, '0');
  return `#${COLOR_BYTES[colour].map(two).join('')}`.toUpperCase();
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
  const [typing, setTyping] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const done = () => {
    setTyping(false);
    button.current?.focus();
  };
  const choices = [
    ...colours,
    { id: OTHER, name: words.t('production.colour.other'), swatch: false },
  ];
  const list = (
    <Select
      className="pr-picker"
      selectedKey={chosen}
      isDisabled={isDisabled}
      onSelectionChange={(key) => {
        setTyping(key === OTHER);
        if (key !== null && key !== chosen && key !== OTHER) onChoose(String(key));
      }}
    >
      <Label className="pr-picker-label">{label}</Label>
      <AriaButton ref={button} className="pr-picker-button">
        <SelectValue className="pr-colour" />
        <Icon name="arrow_drop_down" />
      </AriaButton>
      {hint && (
        <Text slot="description" className="pr-colour-hint">
          {hint}
        </Text>
      )}
      <Popover className="ss-root sb-popover" style={themeStyle}>
        <ListBox className="sb-menu" items={choices}>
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
  return (
    <>
      {list}
      {typing && !isDisabled && (
        <ColourCode
          label={label}
          start={codeOf(chosen)}
          onUse={(colour) => {
            done();
            if (colour !== chosen) onChoose(colour);
          }}
          onCancel={done}
        />
      )}
    </>
  );
}

/**
 * The box for a colour's code, under the list it was opened from. Nothing changes until it's used,
 * so it's one step to undo; Esc or Cancel leaves the colour as it was.
 */
function ColourCode({
  label,
  start,
  onUse,
  onCancel,
}: {
  /** The list's own label, as a billboard has two. */
  label: string;
  start: string;
  /** A colour's name where it has one, so the list shows it as chosen, or its `#rrggbb`. */
  onUse: (colour: string) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState(start);
  const [wrong, setWrong] = useState(false);
  const helpId = useId();
  const colour = colourFromCode(typed);
  // Its name, for a screen reader, in place of the patch. Three characters may be half of six.
  const seen = colour !== null && typed.trim().length >= 6 ? nameOf(colour) : '';
  const use = () => {
    if (colour === null) setWrong(true);
    else onUse(colorName(colour) ?? colour);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    // The box's own: the object stays chosen.
    e.preventDefault();
    e.stopPropagation();
    onCancel();
  };
  return (
    <form
      className="pr-colour-code"
      aria-label={label}
      noValidate
      onKeyDown={onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        use();
      }}
    >
      <span className="ss-field-label" aria-hidden>
        {words.t('production.colour.code')}
      </span>
      <div className="pr-colour-code-row">
        <TextField
          label={words.t('production.colour.code')}
          hideLabel
          aria-describedby={helpId}
          isInvalid={wrong}
          validationBehavior="aria"
          autoFocus
          autoComplete="off"
          spellCheck="false"
          value={typed}
          onChange={(text) => {
            setTyped(text);
            setWrong(false);
          }}
        />
        <span
          className="pr-colour-code-seen"
          {...(colour === null ? { 'data-own': true } : { style: { background: colour } })}
          aria-hidden
        />
      </div>
      <p id={helpId} className="pr-colour-hint" data-wrong={wrong || undefined}>
        {words.t(wrong ? 'production.colour.wrong' : 'production.colour.help')}
      </p>
      <p role="status" className="ss-visually-hidden">
        {seen}
      </p>
      {/* Said as it's refused: focus may be on the button. */}
      <p role="alert" className="ss-visually-hidden">
        {wrong && words.t('production.colour.wrong')}
      </p>
      <div className="pr-colour-code-actions">
        <Button type="submit" variant="strong">
          {words.t('production.colour.use')}
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          {words.t('production.cancel')}
        </Button>
      </div>
    </form>
  );
}
