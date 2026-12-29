/**
 * Settings › Class set-up (`07-ux.md` sections 9.4 and 9.6, Direction A screen 11): Pupils and
 * folders, Class models, Collect and Hand back, the Prompter's use today, the study and the bin. For the teacher, on the trust of
 * the name page (PS1); reached from the studio's header, or from the name page's corner.
 */
import type { ImportWorker } from '@storystage/backstage-import/worker-client';
import {
  BinChangedError,
  type BinnedProduction,
  type BinnedPupil,
  type BinnedStoredModel,
  type HostInterface,
  type ProductionInfo,
  type PupilId,
  type UnreadProduction,
  type UsageToday,
} from '@storystage/host';
import { collectClass, handBackClass, type HandBackReport } from '@storystage/production';
import { Button, Dialog, Icon, NeutralNote } from '@storystage/ui';
import { StudyStore, type SessionSummary } from '@storystage/study';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sinceWords } from '../lesson/LessonPages.tsx';
import { useStorageKept } from '../lesson/useStorageKept.ts';
import { words } from '../strings.ts';
import { ClassModelsCard, classModel, type ClassModel } from './ClassModels.tsx';
import { DeviceFilmsCard } from './DeviceFilms.tsx';
import { startImportWorker } from './importWorker.ts';
import { PupilsCard, type OpenNow, type PupilFilms } from './Pupils.tsx';
import {
  emptyBinWords,
  lookForFilms,
  notCollectedWords,
  unopenedRow,
  type Unopened,
} from './unopened.ts';
import { StudyCard, studyOn } from '../study/StudyCard.tsx';

const DEVICE = 'device';

const newestFirst = <T extends { savedAt: string }>(list: readonly T[]) =>
  [...list].sort((a, b) => b.savedAt.localeCompare(a.savedAt));

export function ClassSetup({
  host,
  open = { pupil: null, film: null },
  startWorker = startImportWorker,
}: {
  host: HostInterface;
  open?: OpenNow;
  /** A fresh import worker; tests pass their own. */
  startWorker?: () => ImportWorker;
}) {
  const { classes } = host;
  // Every change bumps the version, and the page reads the class again.
  const [version, setVersion] = useState(0);
  const [pupils, setPupils] = useState<readonly PupilFilms[] | null>(null);
  const [bin, setBin] = useState<readonly BinnedProduction[]>([]);
  const [unopenedInBin, setUnopenedInBin] = useState<Unopened>([]);
  const [removed, setRemoved] = useState<readonly BinnedPupil[]>([]);
  const [deviceFilms, setDeviceFilms] = useState<readonly ProductionInfo[]>([]);
  const [unopenedOnDevice, setUnopenedOnDevice] = useState<Unopened>([]);
  const [models, setModels] = useState<readonly ClassModel[]>([]);
  const [binnedModels, setBinnedModels] = useState<readonly BinnedStoredModel[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const storageKept = useStorageKept(host);
  // The study's own store, beside the pupils' folders (spec 14 sections 6.2, 6.7 and 6.8).
  const study = useMemo(() => new StudyStore(classes.study()), [classes]);
  const on = studyOn(host.policy);
  const [takingPart, setTakingPart] = useState<ReadonlySet<string>>(new Set());
  const [sessions, setSessions] = useState<readonly SessionSummary[]>([]);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const list = await classes.pupils();
      const withFilms = await Promise.all(
        list.map(async (pupil) => {
          const folder = await classes.folder(pupil.id);
          const { films, unopened } = await lookForFilms(
            () => folder.unread(),
            () => folder.list(),
          );
          return { pupil, films: newestFirst(films), unopened };
        }),
      );
      const { films: binned, unopened: notOpened } = await lookForFilms(
        () => classes.unreadInBin(),
        () => classes.bin(),
      );
      const binnedPupils = await classes.binnedPupils();
      const { films: device, unopened: deviceUnopened } = await lookForFilms(
        () => classes.unreadDeviceFilms(),
        () => classes.deviceFilms(),
      );
      const stored = await classes.backstage().list();
      const storedBin = await classes.backstage().bin();
      // Only the class's pupils: a tick for anyone else is dropped (6.2).
      const ticks = await study.takingPart(list.map((p) => p.id));
      const kept = await study.sessions();
      if (gone) return;
      setTakingPart(ticks);
      setSessions(kept);
      setModels(stored.map(classModel).sort((a, b) => a.name.localeCompare(b.name, 'en-GB')));
      setBinnedModels([...storedBin].sort((a, b) => b.binnedAt.localeCompare(a.binnedAt)));
      setDeviceFilms(newestFirst(device));
      setUnopenedOnDevice(deviceUnopened);
      setPupils(withFilms.sort((a, b) => a.pupil.name.localeCompare(b.pupil.name, 'en-GB')));
      setBin([...binned].sort((a, b) => b.binnedAt.localeCompare(a.binnedAt)));
      setUnopenedInBin(notOpened);
      setRemoved(binnedPupils);
    })().catch(() => {
      if (!gone) setProblem(words.t('lesson.folderProblem'));
    });
    return () => {
      gone = true;
    };
  }, [classes, study, version]);

  const act = useCallback(async (work: () => Promise<unknown>) => {
    setProblem(null);
    try {
      await work();
      return true;
    } catch {
      setProblem(words.t('settings.problem'));
      return false;
    } finally {
      setVersion((v) => v + 1);
    }
  }, []);

  return (
    <div className="st-page">
      <div className="st-page-head">
        <h2 className="st-page-title">{words.t('settings.classSetup')}</h2>
        {pupils && (
          <span className="st-page-sub">
            {pupils.length > 0
              ? words.plural('settings.pupilCount', pupils.length)
              : words.t('settings.noClass')}
          </span>
        )}
      </div>
      {storageKept === false && <NeutralNote>{words.t('save.mayClear')}</NeutralNote>}
      {problem && (
        <p role="alert" className="st-problem">
          {problem}
        </p>
      )}
      <p role="status" className="st-status">
        {said}
      </p>
      {pupils && (
        <div className="st-grid">
          <div className="st-column">
            <PupilsCard
              classes={classes}
              pupils={pupils}
              open={open}
              act={act}
              {...(on
                ? {
                    study: {
                      takingPart,
                      onTick: (id: string, tick: boolean) =>
                        void act(() => study.setTakingPart(id as PupilId, tick)),
                    },
                  }
                : {})}
            />
            <ClassModelsCard
              classes={classes}
              picker={host.picker}
              models={models}
              taken={[...models.map((m) => m.id), ...binnedModels.map((m) => m.id)]}
              pupils={pupils}
              startWorker={startWorker}
              act={act}
              onSaid={setSaid}
              importing={host.policy.backstage.import}
            />
          </div>
          <div className="st-column">
            {pupils.length > 0 && deviceFilms.length + (unopenedOnDevice?.length ?? 0) > 0 && (
              <DeviceFilmsCard
                films={deviceFilms}
                unopened={unopenedOnDevice ?? []}
                pupils={pupils}
                deviceOpen={open.pupil === DEVICE}
                classes={classes}
                act={act}
                onMoved={setSaid}
              />
            )}
            <CollectCard
              host={host}
              hasPupils={pupils.length > 0}
              onChanged={() => setVersion((v) => v + 1)}
            />
            {host.prompterUsage && (
              <UsageCard usage={host.prompterUsage} pupils={pupils} version={version} />
            )}
            {(on || sessions.length > 0) && (
              <StudyCard
                store={study}
                picker={host.picker}
                sessions={sessions}
                onSaid={setSaid}
                act={act}
              />
            )}
            <BinCard
              bin={bin}
              unopened={unopenedInBin}
              removed={removed}
              models={binnedModels}
              pupils={pupils}
              classes={classes}
              act={act}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function CollectCard({
  host,
  hasPupils,
  onChanged,
}: {
  host: HostInterface;
  hasPupils: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [report, setReport] = useState<HandBackReport | null>(null);

  const collect = async () => {
    setBusy(true);
    setReport(null);
    const outcome = await collectClass(host.classes, host.picker);
    setBusy(false);
    if (outcome.ok) {
      const left = notCollectedWords(outcome.unopened, outcome.unchecked);
      return setSaid(
        `${words.plural('settings.collect.done', outcome.count)}${left ? ` ${left}` : ''}`,
      );
    }
    if (outcome.code === 'cancelled') return setSaid(null);
    setSaid(
      outcome.code === 'invalid'
        ? words.t('settings.collect.clash')
        : outcome.code === 'full'
          ? words.t('settings.collect.full')
          : words.t('settings.collect.failed'),
    );
  };

  const handBack = async () => {
    setBusy(true);
    setReport(null);
    const outcome = await handBackClass(host.classes, host.picker);
    setBusy(false);
    if ('ok' in outcome) {
      setSaid(outcome.code === 'cancelled' ? null : words.t('settings.handBack.failed'));
      return;
    }
    setSaid(words.plural('settings.handBack.done', outcome.written));
    setReport(outcome);
    onChanged();
  };

  return (
    <section className="st-card" aria-labelledby="st-collect-title">
      <h3 id="st-collect-title" className="st-card-title">
        {words.t('settings.collect')}
      </h3>
      <p className="st-note">{words.t('settings.collect.help')}</p>
      <div className="st-actions">
        <Button
          variant="secondary"
          icon="download"
          isDisabled={busy || !hasPupils}
          onPress={() => void collect()}
        >
          {words.t('settings.collect.button')}
        </Button>
        <Button
          variant="secondary"
          icon="upload"
          isDisabled={busy || !hasPupils}
          onPress={() => void handBack()}
        >
          {words.t('settings.handBack.button')}
        </Button>
      </div>
      <p role="status" className="st-status">
        {said}
      </p>
      {report && report.skipped.length > 0 && (
        <>
          <h4 className="st-subtitle">{words.t('settings.handBack.skipped')}</h4>
          <ul className="st-skipped">
            {report.skipped.map((s) => (
              <li key={`${s.folder}/${s.file}`}>
                <span className="st-row-name">
                  {s.folder} / {s.file}
                </span>
                <span className="st-note">{s.reason}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function UsageCard({
  usage,
  pupils,
  version,
}: {
  usage: NonNullable<HostInterface['prompterUsage']>;
  pupils: readonly PupilFilms[];
  version: number;
}) {
  const [today, setToday] = useState<UsageToday | null>(null);
  useEffect(() => {
    let gone = false;
    usage.today().then(
      (t) => !gone && setToday(t),
      () => !gone && setToday(null),
    );
    return () => {
      gone = true;
    };
  }, [usage, version]);
  if (!today) return null;
  const nameOf = (id: string | null) =>
    id === null
      ? words.t('settings.usage.device')
      : (pupils.find((p) => p.pupil.id === id)?.pupil.name ?? words.t('settings.usage.gone'));
  const amount = (used: number) =>
    today.dailyCap === null
      ? String(used)
      : words.t('settings.usage.of', { used, cap: today.dailyCap });
  return (
    <section className="st-card" aria-labelledby="st-usage-title">
      <h3 id="st-usage-title" className="st-card-title">
        {words.t('settings.usage')}
      </h3>
      <p className="st-note">{words.t('settings.usage.help')}</p>
      {today.entries.length === 0 ? (
        <p className="st-note">{words.t('settings.usage.none')}</p>
      ) : (
        <table className="st-usage">
          <thead>
            <tr>
              <th scope="col">{words.t('settings.usage.pupil')}</th>
              <th scope="col">{words.t('settings.usage.requests')}</th>
            </tr>
          </thead>
          <tbody>
            {[...today.entries]
              .sort((a, b) => b.used - a.used)
              .map((e) => (
                <tr key={e.pupil ?? DEVICE}>
                  <td>{nameOf(e.pupil)}</td>
                  <td>{amount(e.used)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function BinCard({
  bin,
  unopened,
  removed,
  models,
  pupils,
  classes,
  act,
}: {
  bin: readonly BinnedProduction[];
  /** The films in the bin that StoryStage can't open (issue 1496). */
  unopened: Unopened;
  /** Pupils removed from the class, newest first, who can be put back with their films. */
  removed: readonly BinnedPupil[];
  /** Class models moved to the bin (the class Backstage's own bin). */
  models: readonly BinnedStoredModel[];
  pupils: readonly PupilFilms[];
  classes: HostInterface['classes'];
  act: (work: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [emptying, setEmptying] = useState(false);
  // What the Empty box was opened with, from a fresh look at the bin; `null` if it couldn't look.
  const [asked, setAsked] = useState<{
    films: number;
    unopened: readonly UnreadProduction[];
    foundMore: boolean;
  } | null>(null);
  const inClass = (id: string) => id === DEVICE || pupils.some((p) => p.pupil.id === id);
  const whose = (id: string) => {
    if (id === DEVICE) return words.t('settings.bin.device');
    const pupil = pupils.find((p) => p.pupil.id === id)?.pupil;
    if (pupil) return words.t('settings.bin.whose', { name: pupil.name });
    const gone = removed.find((r) => r.pupil.id === id)?.pupil;
    return gone
      ? words.t('settings.bin.whoseRemoved', { name: gone.name })
      : words.t('settings.bin.gone');
  };
  const anyGone = [...bin, ...(unopened ?? [])].some((b) => !inClass(b.pupil));
  // Putting a pupil back brings their films back with them: one step, as removing was.
  const restorePupil = (id: string) =>
    act(async () => {
      await classes.restorePupil(id);
      for (const b of bin) if (b.pupil === id) await classes.restore(id, b.key);
    });
  const openBox = async (foundMore: boolean) => {
    const found = await lookForFilms(
      () => classes.unreadInBin(),
      () => classes.bin(),
    ).catch(() => null);
    setAsked(
      found?.unopened ? { films: found.films.length, unopened: found.unopened, foundMore } : null,
    );
    setEmptying(true);
  };
  // Through `act`, so the list behind the box is read again too.
  const ask = () => act(() => openBox(false));
  const empty = (shown: readonly UnreadProduction[]) =>
    act(async () => {
      try {
        await classes.emptyBin(shown);
      } catch (error) {
        // It found a film the box didn't mention, and deleted nothing: show the box again.
        if (error instanceof BinChangedError) return openBox(true);
        throw error;
      }
      await classes.backstage().emptyBin();
    });
  const emptyWords = asked
    ? [
        ...(asked.foundMore ? [words.t('settings.bin.foundMore')] : []),
        ...emptyBinWords({
          films: asked.films,
          unopened: asked.unopened,
          pupils: removed.length,
          models: models.length,
        }),
      ]
    : [words.t('settings.bin.emptyUnchecked')];
  const nothingListed =
    bin.length === 0 && !unopened?.length && removed.length === 0 && models.length === 0;
  return (
    <section className="st-card" aria-labelledby="st-bin-title">
      <h3 id="st-bin-title" className="st-card-title">
        {words.t('settings.bin')}
      </h3>
      <p className="st-note">
        {/* No class list: the learner reaches the bin too (My films' Move to the bin, #1105). */}
        {words.t(
          pupils.length === 0 && removed.length === 0
            ? 'settings.bin.helpDevice'
            : 'settings.bin.help',
        )}
      </p>
      {unopened === null && <p className="st-note">{words.t('settings.bin.unchecked')}</p>}
      {nothingListed ? (
        unopened && <p className="st-note">{words.t('settings.bin.empty')}</p>
      ) : (
        <>
          {removed.length > 0 && (
            <>
              <h4 className="st-subtitle">{words.t('settings.bin.pupils')}</h4>
              <ul className="st-films">
                {removed.map((r) => {
                  const films = [...bin, ...(unopened ?? [])].filter(
                    (b) => b.pupil === r.pupil.id,
                  ).length;
                  return (
                    <li key={r.pupil.id} className="st-film st-binned">
                      <Icon name="person_remove" />
                      <span className="st-binned-text">
                        <span className="st-row-name">{r.pupil.name}</span>
                        <span className="st-row-count">
                          {unopened && `${words.plural('settings.filmCount', films)} · `}
                          {words.t('settings.bin.removedWhen', { when: sinceWords(r.binnedAt) })}
                        </span>
                      </span>
                      <Button
                        variant="quiet"
                        icon="restore_from_trash"
                        aria-label={words.t('settings.bin.restoreNamed', { name: r.pupil.name })}
                        onPress={() => void restorePupil(r.pupil.id)}
                      >
                        {words.t('settings.bin.restore')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
              <h4 className="st-subtitle">{words.t('settings.pupilFilms')}</h4>
            </>
          )}
          <ul className="st-films">
            {bin.map((b) => (
              <li key={`${b.pupil}/${b.key}`} className="st-film st-binned">
                <span className="st-binned-text">
                  <span className="st-row-name">{b.name}</span>
                  <span className="st-row-count">
                    {whose(b.pupil)} ·{' '}
                    {words.t('settings.bin.when', { when: sinceWords(b.binnedAt) })}
                  </span>
                </span>
                <Button
                  variant="quiet"
                  icon="restore_from_trash"
                  isDisabled={!inClass(b.pupil)}
                  aria-label={words.t('settings.bin.restoreNamed', { name: b.name })}
                  onPress={() => void act(() => classes.restore(b.pupil, b.key))}
                >
                  {words.t('settings.bin.restore')}
                </Button>
              </li>
            ))}
            {unopened?.map((film) => (
              <li key={`${film.pupil}/${film.key}`} className="st-film st-binned">
                <span className="st-binned-text">
                  <span className="st-row-name">{unopenedRow(film.state)}</span>
                  <span className="st-row-count">{whose(film.pupil)}</span>
                </span>
                <Button
                  variant="quiet"
                  icon="restore_from_trash"
                  isDisabled={!inClass(film.pupil)}
                  aria-label={words.t('settings.bin.restoreNamed', {
                    name: unopenedRow(film.state),
                  })}
                  onPress={() => void act(() => classes.restore(film.pupil, film.key))}
                >
                  {words.t('settings.bin.restore')}
                </Button>
              </li>
            ))}
          </ul>
          {anyGone && <NeutralNote>{words.t('settings.bin.goneNote')}</NeutralNote>}
          {bin.length === 0 && unopened?.length === 0 && removed.length > 0 && (
            <p className="st-note">{words.t('settings.noFilms')}</p>
          )}
          {models.length > 0 && (
            <>
              <h4 className="st-subtitle">{words.t('models.title')}</h4>
              <ul className="st-films">
                {models.map((m) => {
                  const name = classModel(m).name;
                  return (
                    <li key={m.id} className="st-film st-binned">
                      <Icon name="view_in_ar" />
                      <span className="st-binned-text">
                        <span className="st-row-name">{name}</span>
                        <span className="st-row-count">
                          {words.t('settings.bin.when', { when: sinceWords(m.binnedAt) })}
                        </span>
                      </span>
                      <Button
                        variant="quiet"
                        icon="restore_from_trash"
                        aria-label={words.t('settings.bin.restoreNamed', { name })}
                        onPress={() => void act(() => classes.backstage().restore(m.id))}
                      >
                        {words.t('settings.bin.restore')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <Button variant="secondary" icon="delete" onPress={() => void ask()}>
            {words.t('settings.bin.emptyBin')}
          </Button>
        </>
      )}
      <Dialog
        isOpen={emptying}
        onOpenChange={setEmptying}
        title={words.t('settings.bin.emptyTitle')}
        icon="delete"
      >
        {emptyWords.map((paragraph) => (
          <p key={paragraph} className="st-dialog-text">
            {paragraph}
          </p>
        ))}
        <div className="st-actions">
          {asked ? (
            <Button
              variant="stop"
              icon="delete"
              onPress={() => {
                setEmptying(false);
                void empty(asked.unopened);
              }}
            >
              {words.t('settings.bin.emptyBin')}
            </Button>
          ) : (
            <Button
              variant="secondary"
              onPress={() => {
                setEmptying(false);
                void ask();
              }}
            >
              {words.t('lesson.tryAgain')}
            </Button>
          )}
          <Button variant="secondary" onPress={() => setEmptying(false)}>
            {words.t('settings.cancel')}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
