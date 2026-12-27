import type { ProblemLog } from '@storystage/diagnostics';
import {
  logProblem,
  problemReport,
  startProblemLog,
  stopProblemLog,
} from '@storystage/diagnostics';
import { BROWSER_POLICY, browserHost, type HostInterface } from '@storystage/host';
import { memoryClassFolders, memoryStore } from '@storystage/host/testing';
import { checkManifestShape, exampleProduction, readJson } from '@storystage/production';
import { CreditsPanel, NO_CREDITS } from '@storystage/screening';
import { StudyStore } from '@storystage/study';
import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStudio, type Studio } from '../studio.ts';
import { useStudy, type Study } from '../study/useStudy.ts';

// WP11.8, spec 08 section 7a: the names and headings learners write in a film's credits stay in
// the film. They're never in the study log (spec 14 section 6.6) or the problem report (WP18.5).
// None of these is a pupil's name in the class list, which the report takes out by itself.

const NAME = 'Quillfeather';
const SECOND = 'Zebedee';
const HEADING = 'Puppets by';
const TYPED = [NAME, SECOND, HEADING];

const environment = {
  userAgent: 'Test',
  language: 'en-GB',
  screen: { width: 1, height: 1, scale: 1 },
  crossOriginIsolated: true,
  webgl2: true,
  webgpu: false,
  encoder: true,
};
/** The report a teacher would send now, with all that's been logged. */
const reportOf = (log: ProblemLog) =>
  problemReport({
    when: '2026-12-24T12:00:00.000Z',
    version: '1.0.0',
    browserVersion: '0.1.3',
    environment,
    policy: BROWSER_POLICY,
    selftest: null,
    problems: log.lines(),
    names: [],
  });

let latest: { studio: Studio; study: Study } | null = null;

/** The credits as the Screening tab wires them, with the study session the App keeps. */
function Harness({
  host,
  folder,
}: {
  host: HostInterface;
  folder: Parameters<typeof useStudy>[0]['folder'];
}) {
  const studio = useStudio(exampleProduction());
  const study = useStudy({ host, folder, hasClass: true, inStudio: true, studio });
  useEffect(() => {
    latest = { studio, study };
  });
  const { production } = studio;
  return (
    <ThemeRoot>
      <CreditsPanel
        credits={production.manifest.ownCredits ?? NO_CREDITS}
        mandatory={{ kind: 'working' }}
        onChange={(credits, { label, key }) =>
          studio.commit(
            label,
            { ...production, manifest: { ...production.manifest, ownCredits: credits } },
            key,
          )
        }
        onDone={() => studio.seal()}
      />
    </ThemeRoot>
  );
}

let log: ProblemLog;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  log = startProblemLog();
});
afterEach(() => {
  stopProblemLog();
  vi.restoreAllMocks();
  latest = null;
});

describe('names in a film’s credits stay in the film (WP11.8)', () => {
  it('keeps them out of the study log and the problem report', async () => {
    const store = memoryStore();
    const classes = memoryClassFolders(undefined, undefined, store);
    const pupil = await classes.addPupil('Ava');
    await new StudyStore(classes.study()).setTakingPart(pupil.id, true);
    const host: HostInterface = {
      ...browserHost,
      version: '1.0.0',
      classes,
      policy: { ...browserHost.policy, trusted: true, study: { enabled: true } },
    };
    render(<Harness host={host} folder={await classes.open(pupil.id)} />);
    await waitFor(() => expect(latest?.study.session).toBeTruthy());
    // Steps are logged only in a task.
    act(() => void latest!.study.session!.openTask('T1', 'blocks', false));

    await userEvent.click(
      screen.getByRole('button', { name: 'Add a heading above StoryStage’s credits' }),
    );
    await userEvent.keyboard(HEADING);
    await userEvent.tab();
    await userEvent.keyboard(`${NAME}{Enter}${SECOND}`);
    await userEvent.tab();
    act(() => latest!.studio.undo());
    act(() => latest!.studio.redo());
    act(() => latest!.study.settle());
    // They are in the film, so there was something to keep out.
    expect(latest!.studio.production.manifest.ownCredits?.above).toEqual([
      { heading: HEADING, names: [NAME, SECOND] },
    ]);

    const session = latest!.study.session!;
    await session.flush();
    const events = (await new StudyStore(classes.study()).readSession(session.code))!.events;
    // The study did log the work: the heading added, its words, the names, the undo and redo.
    expect(events.map((e) => e.kind)).toEqual([
      'session',
      'task',
      'edit',
      'edit',
      'edit',
      'undo',
      'redo',
    ]);
    const kept = [...store.files.values()].map((b) => new TextDecoder().decode(b)).join('\n');
    expect(kept).toContain('"undo"');
    for (const typed of TYPED) expect(kept).not.toContain(typed);

    logProblem('A problem from the test.', new Error('told'));
    const report = reportOf(log);
    expect(report).toContain('A problem from the test. (Error at ');
    for (const typed of TYPED) expect(report).not.toContain(typed);
  });

  it.each([
    ['cut short', `{"ownCredits":{"above":[{"heading":"${HEADING}","names":["${NAME}`],
    [
      'with a comma too many',
      `{"ownCredits":{"above":[{"heading":"${HEADING}","names":["${NAME}",,"${SECOND}"]}]}}`,
    ],
  ])('says a film is damaged without quoting its credits: %s', (_how, text) => {
    // A browser's own message can quote the file around the fault.
    const read = readJson(new TextEncoder().encode(text));
    expect(read.ok).toBe(false);
    logProblem('The film could not be opened.', read);
    const report = reportOf(log);
    expect(report).toContain('The film could not be opened.');
    for (const typed of TYPED) expect(report).not.toContain(typed);
  });

  it('says a film’s credits are the wrong shape without quoting them', () => {
    const { manifest } = exampleProduction();
    const wrong = [
      { above: NAME, below: [] },
      { above: [{ heading: HEADING, names: NAME }], below: [] },
      { above: [{ heading: HEADING.repeat(40), names: [NAME.repeat(40)] }], below: [] },
      { above: [{ heading: HEADING, names: [NAME], by: SECOND }], below: [] },
      {
        above: [],
        below: Array.from({ length: 500 }, () => ({ heading: HEADING, names: [NAME] })),
      },
      { names: [NAME] },
    ];
    for (const credits of wrong) {
      const problems = checkManifestShape({ ...manifest, ownCredits: credits });
      expect(problems).not.toEqual([]);
      logProblem('Not a film.', problems);
    }
    const report = reportOf(log);
    expect(report).toContain('Not a film.');
    for (const typed of TYPED) expect(report).not.toContain(typed);
  });
});
