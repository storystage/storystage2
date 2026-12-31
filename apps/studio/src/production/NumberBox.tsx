/**
 * A number in the set-up: an object's place, turn and size, a light's values, a joint's turns. It
 * shows the number as it is and keeps the one that's typed, within its limits. The arrow keys go
 * to the next step either way: from 0.23 of a turn, up is 0.25.
 *
 * React Aria's box, told the step, would round to it what it shows and what's typed: 0.23 showed
 * as 0.25, and 0.3 typed there did nothing. So it isn't told, and the keys that step are ours.
 */
import { useContext, type KeyboardEvent, type ReactNode } from 'react';
import {
  Input,
  Label,
  NumberField,
  NumberFieldStateContext,
  useLocale,
} from 'react-aria-components';

/** What the box shows: thousandths. */
const FORMAT = { maximumFractionDigits: 3 };
/** For a percentage, from 0 to 100: "50%". */
const PERCENT = { ...FORMAT, style: 'unit', unit: 'percent' } as const;
const asShown = (value: number) => Math.round(value * 1000) / 1000 + 0;

/** The first multiple of `step` past `value`, up (1) or down (-1). */
export function nextStep(value: number, step: number, way: 1 | -1): number {
  // Within a millionth of a step counts as on it.
  const at = Math.floor((way * value) / step + 1e-6) + 1;
  return Math.round(way * at * step * 1e6) / 1e6 + 0;
}

interface Range {
  min: number;
  max: number;
  step: number;
}

/** The keys that step a number box, before React Aria's own, which go by whole numbers. */
function StepKeys({
  min,
  max,
  step,
  format,
  children,
}: Range & { format: Intl.NumberFormatOptions; children: ReactNode }) {
  const state = useContext(NumberFieldStateContext);
  const { locale } = useLocale();
  const onKeyDownCapture = (k: KeyboardEvent) => {
    if (!state || k.ctrlKey || k.metaKey || k.shiftKey || k.altKey || k.nativeEvent.isComposing)
      return;
    // What's typed so far; an empty box starts from its lowest or highest, as React Aria's does.
    const go = (way: 1 | -1) =>
      Number.isNaN(state.numberValue)
        ? way > 0
          ? min
          : max
        : nextStep(state.numberValue, step, way);
    const keys: Partial<Record<string, () => number>> = {
      ArrowUp: () => go(1),
      PageUp: () => go(1),
      ArrowDown: () => go(-1),
      PageDown: () => go(-1),
      Home: () => min,
      End: () => max,
    };
    const to = keys[k.key]?.();
    if (to === undefined) return;
    k.preventDefault();
    k.stopPropagation();
    const value = Math.min(max, Math.max(min, to));
    state.setNumberValue(value);
    // Said too for when that's the number it already has: what was typed over it goes.
    state.setInputValue(new Intl.NumberFormat(locale, format).format(value));
  };
  return (
    <div className="pr-number-keys" onKeyDownCapture={onKeyDownCapture}>
      {children}
    </div>
  );
}

export function NumberBox({
  label,
  value,
  limits,
  percent = false,
  isDisabled,
  onChange,
  onDone,
}: {
  label: string;
  value: number;
  /** How far it goes, widened to take in the value it has, and its step. */
  limits: Range;
  /** Shown with a percent sign. */
  percent?: boolean;
  isDisabled: boolean;
  onChange: (value: number) => void;
  /** Focus has left the box. */
  onDone: () => void;
}) {
  // As shown, so leaving the box untouched changes nothing that's finer than it shows.
  const now = asShown(value);
  const format = percent ? PERCENT : FORMAT;
  const min = Math.min(limits.min, now);
  const max = Math.max(limits.max, now);
  return (
    <NumberField
      className="pr-number"
      value={now}
      minValue={min}
      maxValue={max}
      isDisabled={isDisabled}
      // A scroll of the panel past the box would change it, and by whole numbers.
      isWheelDisabled
      formatOptions={format}
      onChange={(next) => {
        if (Number.isFinite(next) && next !== now) onChange(next);
      }}
      onBlur={onDone}
    >
      <Label className="pr-number-label">{label}</Label>
      <StepKeys min={min} max={max} step={limits.step} format={format}>
        <Input className="ss-input pr-number-input" />
      </StepKeys>
    </NumberField>
  );
}
