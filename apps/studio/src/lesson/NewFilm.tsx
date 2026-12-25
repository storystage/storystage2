/**
 * New film (`07-ux.md` section 9.3; WP16e, decision 0081): a blank film, linear or interactive
 * (WP10f, decision 0103), or one of the story starters bundled with the app, each a card with its
 * picture, title, ages and what it's about. An interactive starter says so in words.
 * A starter opens as a copy in the learner's films; while it opens the cards wait, and one that
 * can't be opened says so here, with nothing changed.
 */
import type { FilmKind } from '@storystage/production';
import { Dialog, Icon } from '@storystage/ui';
import { GridList, GridListItem, type Key } from 'react-aria-components';
import { words } from '../strings.ts';
import { pictureOf, type Starter } from './starters.ts';

/** The blank films, first in the list. No starter's id has a colon. */
const BLANKS = [
  { kind: 'linear', id: 'blank:linear', icon: 'add' },
  { kind: 'interactive', id: 'blank:interactive', icon: 'touch_app' },
] as const;

/** What a screen reader calls a starter's card: its title, and that it's interactive if it is. */
const nameOf = ({ title, filmKind }: Starter) =>
  filmKind === 'interactive'
    ? words.t('starters.name.interactive', { title, kind: words.t('filmKind.interactive') })
    : title;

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
  onBlank: (kind: FilmKind) => void;
  onStarter: (starter: Starter) => void;
  onClose: () => void;
}) {
  const choose = (key: Key) => {
    if (opening) return;
    const blank = BLANKS.find((b) => b.id === key);
    if (blank) return onBlank(blank.kind);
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
          {BLANKS.map(({ kind, id, icon }) => (
            <GridListItem
              key={id}
              id={id}
              textValue={words.t(`starters.${kind}`)}
              className="ls-starter"
            >
              <span className="ls-starter-picture ls-starter-blank" aria-hidden="true">
                <Icon name={icon} size={40} />
              </span>
              <span className="ls-starter-title">{words.t(`starters.${kind}`)}</span>
              <span className="ls-starter-logline">{words.t(`starters.${kind}.note`)}</span>
            </GridListItem>
          ))}
          {starters.map((s) => (
            <GridListItem key={s.id} id={s.id} textValue={nameOf(s)} className="ls-starter">
              <img className="ls-starter-picture" src={pictureOf(s)} alt="" />
              <span className="ls-starter-title">{s.title}</span>
              <span className="ls-starter-ages">
                {words.t('starters.ages', { from: s.ages[0], to: s.ages[1] })}
                {s.filmKind === 'interactive' && (
                  <span className="ls-starter-kind">{words.t('filmKind.interactive')}</span>
                )}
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
