/**
 * A boundary round each whole stage (#1385, 7.20): a fault while one is drawn takes that stage's
 * place, not the studio's. The tabs, Learn, Settings, saving and Undo go on. React writes the
 * fault to the console, where Report a problem's log hears it.
 */
import { Button, NeutralNote, messages, type Mode } from '@storystage/ui';
import { Component, type ReactNode } from 'react';
import { words } from '../strings.ts';

/** Where the film can be carried on while a stage can't be shown. */
const INSTEAD: Readonly<Record<Mode, Mode>> = {
  storyboard: 'production',
  production: 'storyboard',
  screening: 'storyboard',
};

export interface StageGuardProps {
  readonly mode: Mode;
  readonly children: ReactNode;
}

interface State {
  readonly failed: boolean;
  /** Try again was pressed since the stage was opened: once more, and it's worth a report. */
  readonly tried: boolean;
}

export class StageGuard extends Component<StageGuardProps, State> {
  override state: State = { failed: false, tried: false };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  override componentDidUpdate(_: StageGuardProps, before: State) {
    // Try again takes its own button away: focus goes to the stage's tab, not to nowhere.
    if (before.failed && !this.state.failed && document.activeElement === document.body)
      document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }

  override render() {
    const { failed, tried } = this.state;
    if (!failed) return this.props.children;
    const { mode } = this.props;
    return (
      <div className="studio-cant-show">
        <NeutralNote>
          <span role="alert">
            {words.t('shell.cantShow', {
              stage: messages.t(`mode.${mode}`),
              other: messages.t(`mode.${INSTEAD[mode]}`),
            })}
            {tried && ` ${words.t('shell.cantShow.report')}`}
          </span>
        </NeutralNote>
        <Button variant="secondary" onPress={() => this.setState({ failed: false, tried: true })}>
          {words.t('shell.cantShow.tryAgain')}
        </Button>
      </div>
    );
  }
}
