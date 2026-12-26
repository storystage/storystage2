/**
 * A boundary round each whole stage (#1385, 7.20): a fault while one is drawn takes that stage's
 * place, not the studio's (words by D). The tabs, Learn, Settings and saving go on. Undo belongs
 * to each stage, so the message brings its own, and the last change is a likely cause.
 */
import { logProblem } from '@storystage/diagnostics';
import { Button, NeutralNote, messages, type Mode } from '@storystage/ui';
import { Component, type ReactNode } from 'react';
import { words } from '../strings.ts';

/** Where the film can be carried on while a stage can't be shown. */
export const INSTEAD: Readonly<Record<Mode, Mode>> = {
  storyboard: 'production',
  production: 'storyboard',
  screening: 'storyboard',
};

/** Drawn for this long without a fault, a stage is well again: one can come just after drawing. */
const WELL_AFTER_MS = 5000;

export interface StageGuardProps {
  readonly mode: Mode;
  /** Faults since this stage was last well. */
  readonly faults: number;
  /** The stage it sends people to can't be shown either. */
  readonly insteadFailed: boolean;
  /** Another value tries again: the film, so an Undo that puts it right shows the stage. */
  readonly again: unknown;
  /**
   * Changes undone from here and not yet redone, which didn't help: the message says how to get
   * them back. 0 with all of them back, and `null` where Undo hasn't been tried on this film.
   */
  readonly undone: number | null;
  /** Undo and Redo, while the stage's own aren't there. */
  readonly history?: ReactNode;
  readonly onFault: (mode: Mode) => void;
  readonly onWell: (mode: Mode) => void;
  /** Opens Report a problem, in Settings. */
  readonly onReport: () => void;
  readonly children: ReactNode;
}

export class StageGuard extends Component<StageGuardProps, { readonly failed: boolean }> {
  override state = { failed: false };
  private well: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onFault(this.props.mode);
  }

  override componentDidMount() {
    this.watch();
  }

  override componentDidUpdate(before: StageGuardProps, was: { readonly failed: boolean }) {
    const { failed } = this.state;
    if (failed && was.failed && before.again !== this.props.again) this.tryAgain();
    if (failed !== was.failed) this.watch();
    // The message's own button had the focus, and is gone: it goes to the stage's tab, not nowhere.
    if (was.failed && !failed && document.activeElement === document.body)
      document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }

  override componentWillUnmount() {
    clearTimeout(this.well);
  }

  private watch() {
    clearTimeout(this.well);
    if (!this.state.failed)
      this.well = setTimeout(() => {
        if (this.props.faults > 0) this.props.onWell(this.props.mode);
      }, WELL_AFTER_MS);
  }

  private readonly tryAgain = () => this.setState({ failed: false });

  override render() {
    if (!this.state.failed) return this.props.children;
    const { mode, faults, insteadFailed, undone, history, onReport } = this.props;
    const stage = messages.t(`mode.${mode}`);
    const still = faults > 1;
    return (
      <div className="studio-cant-show">
        <NeutralNote>
          <span role="alert">
            {still
              ? words.t(
                  undone === null
                    ? 'shell.cantShow.still'
                    : undone > 0
                      ? 'shell.cantShow.undone'
                      : 'shell.cantShow.redone',
                  { stage },
                )
              : insteadFailed
                ? words.t('shell.cantShow.only', { stage })
                : words.t('shell.cantShow', {
                    stage,
                    other: messages.t(`mode.${INSTEAD[mode]}`),
                  })}
          </span>
        </NeutralNote>
        <div className="studio-cant-show-actions">
          <Button variant="secondary" onPress={this.tryAgain}>
            {words.t('shell.cantShow.tryAgain')}
          </Button>
          {history}
          {still && (
            <Button variant="secondary" onPress={onReport}>
              {words.t('problem.title')}
            </Button>
          )}
        </div>
      </div>
    );
  }
}

/**
 * Keeps a fault a boundary caught for Report a problem: which stage it was, with the fault's kind
 * and place. Never its own words, which may quote a learner's film.
 */
export function logFault(error: unknown, info: { errorBoundary?: unknown }): void {
  const at = info.errorBoundary;
  const mode = at instanceof StageGuard ? at.props.mode : null;
  if (mode === 'storyboard') logProblem('The Storyboard could not be drawn.', error);
  else if (mode === 'production') logProblem('The Production stage could not be drawn.', error);
  else if (mode === 'screening') logProblem('The Screening room could not be drawn.', error);
  else logProblem('A part of the studio could not be drawn.', error);
}
