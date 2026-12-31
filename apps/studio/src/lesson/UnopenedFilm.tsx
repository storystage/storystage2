/**
 * A film StoryStage can't open, from My films (issue 1496, step 2; `07-ux.md` section 9.1): why,
 * and for a damaged one its versions, newest first. The learner chooses one, looks at it, and may
 * keep it as a new film, which puts the damaged one in the bin (`KeepVersion`). Nothing is saved or
 * moved until then.
 */
import {
  UNREAD_ORIGINAL,
  type PupilFolder,
  type UnreadProduction,
  type UnreadVersion,
} from '@storystage/host';
import { openUnreadVersion } from '@storystage/production';
import { Button } from '@storystage/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { words } from '../strings.ts';
import { askWho } from './askWho.ts';
import { KeepVersion, type OpenedVersion } from './keepVersion.ts';
import { sinceWords } from './LessonPages.tsx';

/** The film's original has no date: nothing says when it was saved. */
type Choice = UnreadVersion | { readonly id: typeof UNREAD_ORIGINAL; readonly savedAt: null };

type Step =
  | { readonly kind: 'choose' }
  /**
   * It can't be read just now, so an older version isn't the first answer: another program may have
   * it. A bad patch on the disk says the same, for good, so from the second try there's a way on.
   */
  | { readonly kind: 'notNow'; readonly choice: Choice; readonly tries: number }
  | {
      readonly kind: 'look';
      readonly choice: Choice;
      /** `null` for one from a newer StoryStage, which can only be looked at. */
      readonly version: OpenedVersion | null;
      readonly title: string;
      readonly logline: string;
      readonly scenes: readonly string[];
    };

const exactly = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short' });

/** A page's heading, with the focus as its step begins, so it's read and Tab goes on from it. */
function Heading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1 id="ls-title" className="ls-title" tabIndex={-1} ref={heading}>
      {children}
    </h1>
  );
}

export function UnopenedFilm({
  folder,
  film,
  atHome,
  inBrowser,
  onKept,
  onBack,
}: {
  folder: PupilFolder;
  film: UnreadProduction;
  /** There's no class list, so there may be no teacher to ask. */
  atHome: boolean;
  /** The browser version, where reloading the page is how to update. */
  inBrowser: boolean;
  /** The version is a new film: open it. `message` is for its first note. */
  onKept: (version: OpenedVersion, keeping: KeepVersion, message: string) => void;
  /** Back to My films, which looks in the folder again. */
  onBack: () => void;
}) {
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  /** The versions that turned out to be broken too. */
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<'opening' | 'saving' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notBinned, setNotBinned] = useState(false);
  const keeping = useRef<KeepVersion | null>(null);
  const choices: readonly Choice[] = [
    ...film.versions,
    ...(film.original ? [{ id: UNREAD_ORIGINAL, savedAt: null } as const] : []),
  ];
  const left = choices.filter((c) => !broken.has(c.id));

  const open = async (choice: Choice) => {
    if (busy) return;
    setBusy('opening');
    setProblem(null);
    const opened = await openUnreadVersion(folder, film.key, choice.id);
    setBusy(null);
    if (opened.status === 'unavailable')
      return setStep({
        kind: 'notNow',
        choice,
        tries: step.kind === 'notNow' ? step.tries + 1 : 1,
      });
    if (opened.status === 'broken') {
      setBroken(new Set([...broken, choice.id]));
      setStep({ kind: 'choose' });
      return setProblem(words.t('lesson.unopened.versionToo'));
    }
    const { manifest, storyboard, scenes } = opened.production;
    const version =
      opened.status === 'readOnly' ? null : { ...opened, status: opened.status as 'ok' };
    keeping.current = version && new KeepVersion(folder, film, version);
    setStep({
      kind: 'look',
      choice,
      version,
      title: manifest.title.trim() || words.t('storyboard.untitled'),
      logline: storyboard.logline.trim(),
      scenes: manifest.runningOrder
        .filter(({ scene }) => scenes.some((s) => s.id === scene))
        .map(
          ({ scene }) =>
            storyboard.cards.find((c) => c.id === scene)?.heading.trim() ||
            words.t('storyboard.scene.noHeading'),
        ),
    });
  };

  const kept = (version: OpenedVersion, key: 'kept' | 'keptNotBinned') =>
    onKept(version, keeping.current!, words.t(`lesson.unopened.${key}`));

  const keep = async (version: OpenedVersion) => {
    if (busy) return;
    setBusy('saving');
    setProblem(null);
    const outcome = await keeping.current!.keep();
    setBusy(null);
    if (outcome.kind === 'done') return kept(version, 'kept');
    setNotBinned(outcome.kind === 'notBinned');
    setProblem(
      outcome.kind === 'notBinned'
        ? words.t('lesson.unopened.notBinned')
        : askWho(outcome.message ?? words.t('lesson.unopened.full'), atHome, inBrowser),
    );
  };

  const says = (text: string | null) => (
    <p role="alert" className="ls-problem">
      {text}
    </p>
  );
  const back = (
    <Button variant="quiet" icon="arrow_back" isDisabled={busy !== null} onPress={onBack}>
      {words.t('lesson.backToFilms')}
    </Button>
  );
  const another = (
    <Button
      variant="secondary"
      icon="history"
      isDisabled={busy !== null}
      onPress={() => {
        setProblem(null);
        setStep({ kind: 'choose' });
      }}
    >
      {words.t('lesson.unopened.another')}
    </Button>
  );
  const page = (key: string, children: ReactNode) => (
    <main key={key} className="ls-page" aria-labelledby="ls-title">
      {children}
    </main>
  );

  if (step.kind === 'look') {
    const { choice, version } = step;
    return page(
      'look',
      <>
        <Heading>{step.title}</Heading>
        <p className="ls-note">
          {choice.savedAt === null
            ? words.t('lesson.unopened.isOriginal')
            : words.t('lesson.unopened.savedOn', {
                date: exactly.format(new Date(choice.savedAt)),
                when: sinceWords(choice.savedAt),
              })}
        </p>
        {step.logline && <p className="ls-problem">{step.logline}</p>}
        {step.scenes.length > 0 && (
          <>
            <h2 className="ls-subtitle">{words.t('lesson.unopened.scenes')}</h2>
            <ol className="ls-scenes">
              {step.scenes.map((heading, i) => (
                <li key={i}>{heading}</li>
              ))}
            </ol>
          </>
        )}
        <p className="ls-problem">
          {words.t(
            version
              ? 'lesson.unopened.willKeep'
              : inBrowser
                ? 'lesson.unopened.cantKeepInBrowser'
                : atHome
                  ? 'lesson.unopened.cantKeep'
                  : 'lesson.unopened.cantKeepInClass',
          )}
        </p>
        {says(problem)}
        <p role="status" className="ls-said">
          {busy === 'saving' && words.t('save.saving')}
        </p>
        <div className="ls-actions">
          {version && (
            <Button
              variant="primary"
              icon="check"
              isDisabled={busy !== null}
              onPress={() => void keep(version)}
            >
              {words.t(problem ? 'lesson.tryAgain' : 'lesson.unopened.keep')}
            </Button>
          )}
          {notBinned && version ? (
            <Button
              variant="secondary"
              isDisabled={busy !== null}
              onPress={() => kept(version, 'keptNotBinned')}
            >
              {words.t('lesson.unopened.openNew')}
            </Button>
          ) : left.length > 1 ? (
            another
          ) : null}
        </div>
        {back}
      </>,
    );
  }

  const heldNow = film.state === 'held' || step.kind === 'notNow';
  return page(
    step.kind === 'notNow' ? `notNow${step.tries}` : step.kind,
    <>
      <Heading>{words.t('lesson.unopened.title')}</Heading>
      {heldNow || film.state === 'newer' ? (
        <p className="ls-problem">
          {words.t(
            heldNow
              ? 'lesson.unopened.held'
              : inBrowser
                ? 'lesson.unopened.newerInBrowser'
                : atHome
                  ? 'lesson.unopened.newer'
                  : 'lesson.unopened.newerInClass',
          )}
        </p>
      ) : (
        <>
          <p className="ls-problem">
            {left.length > 0
              ? words.t('lesson.unopened.choose')
              : askWho(
                  words.t(
                    choices.length === 0
                      ? 'lesson.unopened.noVersions'
                      : 'lesson.unopened.noneOpen',
                  ),
                  atHome,
                )}
            {left.length === 0 && atHome && ` ${words.t('lesson.unopened.email')}`}
          </p>
          {left.length > 0 && says(problem)}
          {left.length > 0 && (
            <>
              <h2 className="ls-subtitle">{words.t('lesson.unopened.versions')}</h2>
              <ul className="ls-backups">
                {left.map((c) => (
                  <li key={c.id}>
                    <Button
                      variant="secondary"
                      icon="history"
                      isDisabled={busy !== null}
                      onPress={() => void open(c)}
                    >
                      {c.savedAt === null
                        ? words.t('lesson.unopened.openOriginal')
                        : words.t('lesson.unopened.look', { when: sinceWords(c.savedAt) })}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {step.kind === 'notNow' && (
        <div className="ls-actions">
          <Button
            variant="secondary"
            icon="history"
            isDisabled={busy !== null}
            onPress={() => void open(step.choice)}
          >
            {words.t('lesson.tryAgain')}
          </Button>
          {step.tries > 1 && left.length > 1 && another}
        </div>
      )}
      <p role="status" className="ls-said">
        {busy === 'opening' && words.t('lesson.opening')}
      </p>
      {back}
    </>,
  );
}
