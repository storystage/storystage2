/**
 * New film (`07-ux.md` section 9.3; WP16e, decision 0081): a blank film, or one of the story
 * starters bundled with the app, each a card with its picture, title, ages and what it's about.
 * A starter opens as a copy in the learner's films; while it opens the cards wait, and one that
 * can't be opened says so here, with nothing changed.
 */
import { Dialog, Icon } from '@storystage/ui';
import { GridList, GridListItem, type Key } from 'react-aria-components';
import { words } from '../strings.ts';
import { pictureOf, type Starter } from './starters.ts';

const BLANK = 'blank';

export function NewFilm({
  starters,
  opening,
  problem,
  onBlank,
  onStarter,
  onClose,
}: {
  starters: readonly Starter[];
  /** The starter being opened, while it opens. */
  opening: Starter | null;
  /** Why the last one chosen couldn't be opened. */
  problem: string | null;
  onBlank: () => void;
  onStarter: (starter: Starter) => void;
  onClose: () => void;
}) {
  const choose = (key: Key) => {
    if (opening) return;
    if (key === BLANK) return onBlank();
    const starter = starters.find((s) => s.id === key);
    if (starter) onStarter(starter);
  };
  return (
    <Dialog
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={words.t('starters.title')}
      icon="add"
      width={920}
    >
      <div className="ls-starters">
        <p className="ls-starters-note">{words.t('starters.note')}</p>
        <GridList
          className="ls-starter-list"
          aria-label={words.t('starters.title')}
          layout="grid"
          // Focus starts on the first card, so the arrows and Enter choose at once.
          autoFocus="first"
          onAction={choose}
          aria-busy={opening ? true : undefined}
        >
          <GridListItem id={BLANK} textValue={words.t('starters.blank')} className="ls-starter">
            <span className="ls-starter-picture ls-starter-blank" aria-hidden="true">
              <Icon name="add" size={40} />
            </span>
            <span className="ls-starter-title">{words.t('starters.blank')}</span>
            <span className="ls-starter-logline">{words.t('starters.blankNote')}</span>
          </GridListItem>
          {starters.map((s) => (
            <GridListItem key={s.id} id={s.id} textValue={s.title} className="ls-starter">
              <img className="ls-starter-picture" src={pictureOf(s)} alt="" />
              <span className="ls-starter-title">{s.title}</span>
              <span className="ls-starter-ages">
                {words.t('starters.ages', { from: s.ages[0], to: s.ages[1] })}
              </span>
              <span className="ls-starter-logline">{s.logline}</span>
            </GridListItem>
          ))}
        </GridList>
        <p className="ls-starters-status" role={problem ? 'alert' : 'status'}>
          {problem ?? (opening ? words.t('starters.opening', { title: opening.title }) : '')}
        </p>
      </div>
    </Dialog>
  );
}
