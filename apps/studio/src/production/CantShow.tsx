/**
 * A part of the code its editor can't draw (issue #1385): Blockly refuses a value that doesn't fit
 * its place, as some films from Alice hold. Before this, the whole studio went white. Only the
 * code area says so now, in D's words; the stage, the storyboard, saving and Undo go on, and the
 * film isn't changed.
 */
import { Button, NeutralNote } from '@storystage/ui';
import { Component, useLayoutEffect, useRef, type ReactNode } from 'react';
import { words } from '../strings.ts';

/** What an editor that couldn't draw throws, as its panel draws: whether focus was in it. */
export class EditorBroken extends Error {
  readonly hadFocus: boolean;
  constructor(cause: unknown, hadFocus: boolean) {
    super('The code editor could not draw this method.', { cause });
    this.name = 'EditorBroken';
    this.hadFocus = hadFocus;
  }
}

export interface CodeGuardProps {
  /** Another value tries again: the program, so an Undo that puts it right shows the editor. */
  readonly again: unknown;
  readonly fallback: (hadFocus: boolean) => ReactNode;
  readonly children: ReactNode;
}

/** Shows `fallback` in place of an editor, or the text, that throws. */
export class CodeGuard extends Component<CodeGuardProps, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('unknown') };
  }

  override componentDidUpdate(before: CodeGuardProps) {
    if (this.state.error !== null && before.again !== this.props.again)
      this.setState({ error: null });
  }

  override render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return this.props.fallback(error instanceof EditorBroken && error.hadFocus);
  }
}

export interface CantShowProps {
  /**
   * What can't show the code, and so what's offered: Blocks with Tiles to go to; Blocks alone,
   * with Show as text off or on; or anything else.
   */
  readonly what: 'blocks' | 'blocksOnly' | 'blocksWithText' | 'here';
  /** There's other code to go to, so the words say it can still be changed. */
  readonly others: boolean;
  /** The film came from Alice, so opening the world again puts it right. */
  readonly alice: boolean;
  /** Focus was in the editor, or on its button, so the message takes it. */
  readonly takeFocus: boolean;
  readonly onSeeInTiles: () => void;
  /** Told the words as they show, for a screen reader. */
  readonly onShown: (said: string) => void;
}

export function CantShow({ what, others, alice, takeFocus, onSeeInTiles, onShown }: CantShowProps) {
  const box = useRef<HTMLDivElement>(null);
  const said = [
    words.t(what === 'here' ? 'production.cantShow.here' : 'production.cantShow.blocks'),
    ...(others ? [words.t('production.cantShow.rest')] : []),
    words.t('production.cantShow.safe'),
    ...(what === 'blocks' ? [words.t('production.cantShow.inTiles')] : []),
    ...(what === 'blocksOnly' ? [words.t('production.cantShow.asText')] : []),
    ...(what === 'here'
      ? [words.t(others ? 'production.cantShow.goOnToo' : 'production.cantShow.goOn')]
      : []),
    ...(alice ? [words.t('production.cantShow.alice')] : []),
  ].join(' ');
  useLayoutEffect(() => {
    // Only a focus that's lost: the learner may be somewhere else by now.
    if (takeFocus && document.activeElement === document.body) box.current?.focus();
    onShown(said);
    // As it appears only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={box} className="pr-cant-show" tabIndex={-1}>
      <NeutralNote>{said}</NeutralNote>
      {what === 'blocks' && (
        <Button variant="secondary" onPress={onSeeInTiles}>
          {words.t('production.cantShow.seeInTiles')}
        </Button>
      )}
    </div>
  );
}
