/** A frame's planned length, a stepper of whole seconds: in the Storyboard and the Production stage. */
import type { Frame, Production } from '@storystage/production';
import { Icon } from '@storystage/ui';
import { Button as AriaButton, Group, Input, Label, NumberField } from 'react-aria-components';
import { words } from '../strings.ts';
import { FRAME_LENGTH, setLength } from './frames.ts';
import './storyboard.css';

export function FrameLength({
  production: p,
  frame,
  number,
  label,
  isDisabled = false,
  onChange,
  onLeave,
}: {
  readonly production: Production;
  readonly frame: Frame;
  /** "2.3" */
  readonly number: string;
  readonly label: string;
  readonly isDisabled?: boolean;
  onChange(label: string, next: Production, key?: string): void;
  onLeave(): void;
}) {
  return (
    <NumberField
      className="sb-length"
      value={frame.lengthSeconds}
      minValue={FRAME_LENGTH.min}
      maxValue={FRAME_LENGTH.max}
      step={1}
      isDisabled={isDisabled}
      onChange={(seconds) => {
        if (Number.isNaN(seconds)) return;
        onChange(
          words.t('step.length', { number, seconds }),
          setLength(p, frame.id, seconds),
          `length:${frame.id}`,
        );
      }}
      onBlur={onLeave}
    >
      <Label className="sb-length-label">{label}</Label>
      <Group className="sb-length-group">
        <AriaButton
          slot="decrement"
          className="ss-button"
          data-variant="secondary"
          aria-label={words.t('storyboard.length.less')}
        >
          <Icon name="remove" />
        </AriaButton>
        <Input className="sb-length-input" />
        <span className="sb-length-unit" aria-hidden="true">
          s
        </span>
        <AriaButton
          slot="increment"
          className="ss-button"
          data-variant="secondary"
          aria-label={words.t('storyboard.length.more')}
        >
          <Icon name="add" />
        </AriaButton>
      </Group>
    </NumberField>
  );
}
