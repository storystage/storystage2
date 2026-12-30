/**
 * The start of a lesson (`07-ux.md` section 9.1): the name page, the pupil's films, and what shows
 * when a film can't be opened. Full-screen pages before the studio, inside the shell's amber frame.
 */
import type {
  BackupInfo,
  ProductionInfo,
  Pupil,
  PupilId,
  UnreadProduction,
} from '@storystage/host';
import { Button, Icon, TextField } from '@storystage/ui';
import { useState, type ReactNode } from 'react';
import { GridList, GridListItem, type Key } from 'react-aria-components';
import { unopenedRow, type Unopened } from '../settings/unopened.ts';
import { words } from '../strings.ts';

const ago = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });

/** "10 minutes ago", "yesterday": how long since `iso`, in the largest unit that fits. */
export function sinceWords(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 24 * 3600],
    ['month', 30 * 24 * 3600],
    ['week', 7 * 24 * 3600],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of units)
    if (Math.abs(seconds) >= size) return ago.format(Math.round(seconds / size), unit);
  return ago.format(0, 'minute');
}

/** "Who's making films today?": every pupil's name as a large button, with a search. */
export function NamePage({
  pupils,
  problem = null,
  onChoose,
  onSettings,
}: {
  pupils: readonly Pupil[];
  /** Why the last name chosen couldn't be opened. */
  problem?: string | null;
  onChoose: (pupil: PupilId) => void;
  /** The teacher's way to Settings, in the page's corner (the owner's choice, 8 Nov). */
  onSettings?: () => void;
}) {
  const [search, setSearch] = useState('');
  const sorted = [...pupils].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  const wanted = search.trim().toLocaleLowerCase('en-GB');
  const shown = wanted
    ? sorted.filter((p) => p.name.toLocaleLowerCase('en-GB').includes(wanted))
    : sorted;
  return (
    <main className="ls-page" aria-labelledby="ls-title">
      {onSettings && (
        <div className="ls-corner">
          <Button variant="quiet" icon="settings" onPress={onSettings}>
            {words.t('lesson.settings')}
          </Button>
        </div>
      )}
      <h1 id="ls-title" className="ls-title">
        {words.t('lesson.whoToday')}
      </h1>
      {problem && (
        <p role="alert" className="ls-problem">
          {problem}
        </p>
      )}
      <div className="ls-search">
        <TextField
          label={words.t('lesson.searchNames')}
          hideLabel
          placeholder={words.t('lesson.searchNames')}
          value={search}
          onChange={setSearch}
        />
      </div>
      {shown.length > 0 ? (
        <GridList
          className="ls-names"
          aria-label={words.t('lesson.names')}
          layout="grid"
          items={shown}
          onAction={(key: Key) => onChoose(String(key))}
        >
          {(p) => (
            <GridListItem id={p.id} textValue={p.name} className="ls-name">
              <Icon name="person" />
              <span>{p.name}</span>
            </GridListItem>
          )}
        </GridList>
      ) : (
        <p className="ls-note">{words.t('lesson.noMatch')}</p>
      )}
      <p className="ls-note">{words.t('lesson.notOnList')}</p>
    </main>
  );
}

const NEW = 'new';

/** The pupil's films, newest first, with New film first and any that can't be opened last. */
export function FilmList({
  pupilName,
  films,
  unopened,
  onNew,
  onOpen,
  onUnopened,
  onSwitch,
  onBin,
  children,
}: {
  /** `null` for the device's own folder. */
  pupilName: string | null;
  films: readonly ProductionInfo[];
  /** The films here that StoryStage can't open; `null` if that couldn't be checked. */
  unopened: Unopened;
  onNew: () => void;
  onOpen: (key: string) => void;
  onUnopened: (film: UnreadProduction) => void;
  /** Back to the name page; absent without a class list. */
  onSwitch?: () => void;
  /**
   * Moves a film to the bin: only in the device's own folder, with no class list (the owner's
   * choice of 8 Dec). In a class only the teacher bins films (PS1). It comes back from Settings.
   */
  onBin?: (key: string) => Promise<void>;
  /** Last on the page: the update's row, in the apps. */
  children?: ReactNode;
}) {
  const [said, setSaid] = useState('');
  const bin = async (film: Pick<ProductionInfo, 'key' | 'name'>) => {
    if (!onBin) return;
    try {
      await onBin(film.key);
      setSaid(words.t('lesson.binned', { name: film.name }));
    } catch {
      setSaid(words.t('lesson.binProblem', { name: film.name }));
    }
  };
  const newest = [...films].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const items = [
    { key: NEW, name: words.t('lesson.newFilm'), savedAt: '', icon: 'add' as const },
    ...newest.map((f) => ({ ...f, icon: 'movie' as const })),
    ...(unopened ?? []).map((f) => ({
      key: f.key,
      name: unopenedRow(f.state),
      savedAt: '',
      icon: 'error' as const,
      unopened: f,
    })),
  ];
  const open = (key: Key) => {
    const film = unopened?.find((f) => f.key === key);
    if (key === NEW) onNew();
    else if (film) onUnopened(film);
    else onOpen(String(key));
  };
  return (
    <main className="ls-page" aria-labelledby="ls-title">
      <h1 id="ls-title" className="ls-title">
        {pupilName ? words.t('lesson.filmsOf', { name: pupilName }) : words.t('lesson.films')}
      </h1>
      <GridList
        className="ls-films"
        aria-label={words.t('lesson.films')}
        layout="grid"
        items={items.map((f) => ({ id: f.key, ...f }))}
        onAction={open}
      >
        {(f) => (
          <GridListItem
            id={f.id}
            textValue={f.name}
            className="ls-film"
            data-new={f.id === NEW || undefined}
            data-unopened={'unopened' in f || undefined}
          >
            <Icon name={f.icon} />
            <span className="ls-film-name">{f.name}</span>
            {f.savedAt && (
              <span className="ls-film-when">
                {words.t('lesson.savedWhen', { when: sinceWords(f.savedAt) })}
              </span>
            )}
            {onBin && f.id !== NEW && (!('unopened' in f) || f.unopened.state === 'damaged') && (
              <Button
                variant="quiet"
                icon="delete"
                aria-label={words.t('lesson.toBinNamed', { name: f.name })}
                onPress={() => void bin(f)}
              >
                {words.t('lesson.toBin')}
              </Button>
            )}
          </GridListItem>
        )}
      </GridList>
      {unopened === null && <p className="ls-note">{words.t('lesson.unopened.unchecked')}</p>}
      <p role="status" className="ls-said">
        {said}
      </p>
      {onSwitch && (
        <Button variant="quiet" icon="arrow_back" onPress={onSwitch}>
          {words.t('film.switchPupil')}
        </Button>
      )}
      {children}
    </main>
  );
}

/** The class list or the films' folder couldn't be read: why, and Try again. */
export function FolderProblem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <main className="ls-page" aria-labelledby="ls-title">
      <h1 id="ls-title" className="ls-title">
        {words.t('lesson.films')}
      </h1>
      <p role="alert" className="ls-problem">
        {message}
      </p>
      <Button variant="secondary" icon="history" onPress={onRetry}>
        {words.t('lesson.tryAgain')}
      </Button>
    </main>
  );
}

/** A film that couldn't be opened: why, in S4's words, and its earlier versions to open instead. */
export function OpenProblem({
  message,
  backups,
  onOpenBackup,
  onBack,
}: {
  message: string;
  /** `null` for a film whose earlier versions can't be opened either. */
  backups: readonly BackupInfo[] | null;
  onOpenBackup: (index: number) => void;
  onBack: () => void;
}) {
  return (
    <main className="ls-page" aria-labelledby="ls-title">
      <h1 id="ls-title" className="ls-title">
        {words.t('lesson.cantOpen')}
      </h1>
      <p role="alert" className="ls-problem">
        {message}
      </p>
      {backups && <h2 className="ls-subtitle">{words.t('lesson.earlier')}</h2>}
      {backups && backups.length > 0 ? (
        <ul className="ls-backups">
          {backups.map((b) => (
            <li key={b.index}>
              <Button variant="secondary" icon="history" onPress={() => onOpenBackup(b.index)}>
                {words.t('lesson.openEarlier', { when: sinceWords(b.savedAt) })}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        backups && <p className="ls-note">{words.t('lesson.noEarlier')}</p>
      )}
      <Button variant="quiet" icon="arrow_back" onPress={onBack}>
        {words.t('lesson.backToFilms')}
      </Button>
    </main>
  );
}
