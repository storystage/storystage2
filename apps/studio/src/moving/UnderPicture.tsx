import type { AskedQuestion } from '@storystage/playback';
import { QuestionBox, type QuestionAnswer } from '@storystage/ui';
import type { ReactNode } from 'react';

export interface UnderPictureProps {
  /** Move things' strip or its room, or nothing in a film with nothing to move. */
  readonly moves: ReactNode;
  /** What the film is asking now. */
  readonly question: AskedQuestion | null | undefined;
  readonly onAnswer: (id: number, answer: QuestionAnswer) => void;
}

/**
 * The row under the picture, in Rehearse and the Screening room. A question takes the place of Move
 * things while it's asked, as the film waits for nothing else. The strip is only hidden, so it comes
 * back as it was, open or closed, and the question gives the focus back to it.
 */
export function UnderPicture({ moves, question, onAnswer }: UnderPictureProps) {
  return (
    <>
      {moves && <div hidden={!!question}>{moves}</div>}
      {question && (
        <QuestionBox
          key={question.id}
          {...question}
          onAnswer={(answer) => onAnswer(question.id, answer)}
        />
      )}
    </>
  );
}
