import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { actual, blocks, fill, forecastSummary, roundHalfEven, sectionOf } from './render.ts';
import {
  criticalPath,
  forecast,
  readPlan,
  schedule,
  simulateCap,
  simulateRoster,
  weeksTo,
} from './schedule.ts';

const real = readFileSync(new URL('../schedule.yaml', import.meta.url), 'utf8');

/** A small plan: A then B and C together, then the release candidate and the pilot. */
const small = (extra = '') => `
week0: 2026-10-19
as_of: 2026-10-19
later_lanes: [Later]
lane_caps: [1, 2]
recommended_lanes: 2
bases:
  guess: A guess.
items:
  - { id: A, label: A, lane: L, who: C, weeks: 1, basis: guess, after: [] }
  - { id: B, label: B, lane: L, who: C, weeks: 2, basis: guess, after: [A] }
  - { id: C, label: C, lane: L, who: C, weeks: 1, basis: guess, after: [A] }
  - { id: RC, label: Release candidate, lane: L, who: '—', weeks: 0, basis: guess, after: [B, C] }
  - { id: WP19, label: Pilot, lane: L, who: U, weeks: 1, basis: guess, after: [RC] }
${extra}
sessions:
  S1: { brief: S1.md, area: All of it, first_release: [A, B, C], later: [] }
`;

const plan = (text: string) => {
  const { plan, errors } = readPlan(text);
  expect(errors).toEqual([]);
  return plan!;
};

describe('the real schedule', () => {
  const s = schedule(plan(real));

  it('gives the workplan dates: release candidate week 18.5, pilot ends week 24.5, trails done week 42.5', () => {
    expect(s.rc).toBe(18.5);
    expect(s.pilotEnd).toBe(24.5);
    // WP25 (M14), in the AR and trails lane, ends the whole plan (13 Dec 2026). It moved from
    // week 37.5 on 27 Dec 2026, as the releases now follow each other (0105).
    expect(s.end).toBe(42.5);
  });

  it('has the critical path in workplan section 5a', () => {
    expect(criticalPath(s)).toEqual(
      expect.arrayContaining(['WP0', 'WP1', 'WP5a', 'WP4b', 'WP7', 'WP10b', 'WP13c', 'WP18b']),
    );
  });

  // The numbers themselves change with every estimate; `pnpm schedule:check` keeps section 5a's
  // table in step with them. These are the rules that always hold.
  it('reaches the shortest schedule with the recommended lanes, and never sooner with fewer', () => {
    expect(simulateCap(s, s.plan.recommendedLanes)).toMatchObject({
      rc: s.rc,
      pilotEnd: s.pilotEnd,
    });
    const caps = s.plan.laneCaps.map((cap) => simulateCap(s, cap).rc);
    for (let i = 1; i < caps.length; i++) expect(caps[i]).toBeGreaterThanOrEqual(caps[i - 1]!);
  });

  it('puts every item except the milestones under a section 6 heading', () => {
    const orphans = [...s.items.keys()].filter((id) => !sectionOf(id));
    expect(orphans).toEqual([
      'UPDATE1',
      'RC',
      'LAUNCH',
      'APPS',
      'M13',
      'M14',
      'BUBBLES',
      'GAMES',
      'R11',
      'R12',
    ]);
  });
});

describe('readPlan', () => {
  it('reads a good plan', () => {
    expect(plan(small()).items.map((it) => it.id)).toEqual(['A', 'B', 'C', 'RC', 'WP19']);
  });

  it.each([
    ['an unknown dependency', small().replace('after: [A] }', 'after: [Z] }'), 'B waits for Z'],
    ['a loop', small().replace('after: [] }', 'after: [C] }'), 'A loop of dependencies'],
    ['a repeated id', small().replace('id: C,', 'id: B,'), 'B is listed twice'],
    [
      'an unknown basis',
      small().replace('basis: guess, after: []', 'basis: hope, after: []'),
      'basis "hope"',
    ],
    [
      'a misspelt field',
      small().replace(
        'weeks: 1, basis: guess, after: [] }',
        'weeks: 1, basis: guess, after: [], strated: 2026-10-20 }',
      ),
      'unknown field "strated"',
    ],
    [
      'finishing before starting',
      small().replace('after: [] }', 'after: [], started: 2026-10-21, finished: 2026-10-20 }'),
      'finished before it started',
    ],
    [
      'an item in two sessions',
      small().replace(
        'later: [] }',
        'later: [] }\n  S2: { brief: S2.md, area: Again, first_release: [A], later: [] }',
      ),
      'A is in both S1 and S2',
    ],
    ['no pilot', small().replace('id: WP19', 'id: WP20'), 'The item WP19 is missing'],
  ])('reports %s', (_, text, message) => {
    const { plan, errors } = readPlan(text);
    expect(plan).toBeUndefined();
    expect(errors.join('\n')).toContain(message);
  });

  it('reports YAML that does not parse', () => {
    expect(readPlan('items: [').errors[0]).toContain('not valid YAML');
  });
});

describe('schedule', () => {
  const s = schedule(plan(small()));

  it('starts each item when what it waits for has finished', () => {
    expect(s.items.get('B')).toMatchObject({ es: 1, ef: 3, slack: 0 });
    expect(s.items.get('C')).toMatchObject({ es: 1, ef: 2, slack: 1 });
    expect(s.rc).toBe(3);
    expect(s.pilotEnd).toBe(4);
  });

  it('runs B and C one after the other when only one lane is allowed, B first (less slack)', () => {
    expect(simulateCap(s, 1)).toMatchObject({ rc: 4, pilotEnd: 5 });
    expect(simulateCap(s, 2)).toMatchObject({ rc: 3, pilotEnd: 4 });
  });

  it('runs a session’s items one at a time, in its order', () => {
    const { start } = simulateRoster(s);
    expect([start.get('A'), start.get('B'), start.get('C')]).toEqual([0, 1, 3]);
  });
});

describe('forecast', () => {
  /** Two weeks in: A finished in its first week, B started in week 1, C not started. */
  const dated = (b = 'started: 2026-10-26') =>
    plan(
      small()
        .replace('as_of: 2026-10-19', 'as_of: 2026-11-02')
        .replace('after: [] }', 'after: [], started: 2026-10-19, finished: 2026-10-25 }')
        .replace(
          'weeks: 2, basis: guess, after: [A] }',
          `weeks: 2, basis: guess, after: [A], ${b} }`,
        ),
    );

  it('counts weeks from week 0 to the nearest half week', () => {
    const p = dated();
    expect(weeksTo(p, '2026-10-19')).toBe(0);
    expect(weeksTo(p, '2026-10-25', true)).toBe(1);
    expect(weeksTo(p, '2026-11-08')).toBe(3);
  });

  it('keeps actual dates, runs started items for their estimate, and starts the rest from as_of', () => {
    const f = forecast(dated());
    expect(f.asOf).toBe(2);
    expect(f.items.get('A')).toEqual({ es: 0, ef: 1, state: 'finished' });
    expect(f.items.get('B')).toEqual({ es: 1, ef: 3, state: 'started' });
    // C could have started after A, in week 1, but nothing starts before as_of.
    expect(f.items.get('C')).toEqual({ es: 2, ef: 3, state: 'not started' });
    expect(f).toMatchObject({ rc: 3, pilotEnd: 4, critical: ['B', 'RC', 'WP19'] });
  });

  it('ends an overdue item half a week after as_of', () => {
    expect(forecast(dated('started: 2026-10-19')).items.get('B')).toEqual({
      es: 0,
      ef: 2.5,
      state: 'started',
    });
  });

  it('matches the plan when nothing has happened yet', () => {
    const f = forecast(plan(small()));
    const s = schedule(plan(small()));
    expect([f.rc, f.pilotEnd]).toEqual([s.rc, s.pilotEnd]);
  });

  it('says whether an item with a due date is forecast to be done by then, and what sets it', () => {
    const f = forecast(
      plan(
        small(
          "  - { id: GO, label: Launch, lane: L, who: '—', weeks: 0, basis: guess, after: [RC], due: 2026-11-08 }",
        )
          .replace('as_of: 2026-10-19', 'as_of: 2026-11-02')
          .replace('after: [] }', 'after: [], started: 2026-10-19, finished: 2026-10-25 }')
          .replace(
            'weeks: 2, basis: guess, after: [A] }',
            'weeks: 2, basis: guess, after: [A], started: 2026-10-26 }',
          ),
      ),
    );
    // RC follows B, which runs to week 3; the launch is due by the end of 8 Nov, week 3.
    expect(f.due).toEqual([{ id: 'GO', due: 3, done: 3, chain: ['B', 'RC', 'GO'] }]);
  });

  it('says when an item with a due date was done, once it has finished', () => {
    const text = forecastSummary(
      schedule(
        plan(
          small(
            "  - { id: GO, label: Launch, lane: L, who: '—', weeks: 0, basis: guess, after: [RC], due: 2026-11-08, started: 2026-11-07, finished: 2026-11-07 }",
          ).replace('as_of: 2026-10-19', 'as_of: 2026-11-09'),
        ),
      ),
    );
    expect(text).toContain('- **Launch:** done 7 Nov 2026, due 8 Nov 2026: on time.');
  });

  it('refuses a due date that is not a date', () => {
    expect(
      readPlan(
        small(
          "  - { id: GO, label: Launch, lane: L, who: '—', weeks: 0, basis: guess, after: [RC], due: soon }",
        ),
      ).errors,
    ).toContain('items[5] (GO): due should be a date, YYYY-MM-DD.');
  });

  it('needs as_of', () => {
    expect(readPlan(small().replace('as_of: 2026-10-19\n', '')).errors).toContain(
      'as_of should be a date, YYYY-MM-DD.',
    );
  });
});

describe('rendering', () => {
  it('rounds halves to even, like the original Python', () => {
    expect([10.5, 31.5, 24.5, 3.2].map(roundHalfEven)).toEqual([10, 32, 24, 3]);
  });

  it('shows what actually happened', () => {
    const base = schedule(plan(small())).items.get('A')!;
    expect(actual(base)).toBe('');
    expect(actual({ ...base, started: '2026-10-21' })).toBe('started 21 Oct');
    expect(actual({ ...base, started: '2026-10-20', finished: '2026-10-21' })).toBe(
      '0.3 (20–21 Oct)',
    );
    expect(actual({ ...base, started: '2026-10-28', finished: '2026-11-03' })).toBe(
      '1 (28 Oct–3 Nov)',
    );
  });

  it('maps item ids to section 6 headings', () => {
    expect(['WP11a', 'WP1.1', 'WP1g', 'WP0s', 'WP10', 'RC'].map(sectionOf)).toEqual([
      '11',
      '1',
      '1',
      '0',
      '10',
      undefined,
    ]);
  });

  it('cites each section’s items and what they wait for', () => {
    const s = schedule(plan(real));
    expect(blocks(s)['docs/WORKPLAN.md']!.wp11).toBe(
      '\n**Schedule items** (`tools/plan/schedule.yaml`): WP11a after WP1; WP11b after WP8, WP11a, WP12b; WP11c after WP10b, WP11b; WP11s after WP3c, WP8; WP11m after WP11s, WP11b, WP6; WP11d after WP11b, WP8; WP11e after WP11b, WP8; WP11f after WP11b, WP15w; WP11g after WP11f, UPDATE1; WP11h after WP4e, UPDATE1; WP11o after UPDATE1; WP11p after GAMES.\n',
    );
  });
});

describe('fill', () => {
  const doc = 'Intro\n<!-- schedule:a -->\nold\n<!-- /schedule:a -->\nEnd\n';

  it('replaces what is between the markers, and nothing else', () => {
    expect(fill(doc, { a: '\nnew\n' })).toEqual({
      text: 'Intro\n<!-- schedule:a -->\nnew\n<!-- /schedule:a -->\nEnd\n',
      errors: [],
    });
  });

  it('reports a missing block, a repeated one and an unknown one', () => {
    expect(fill(doc, { b: '' }).errors).toEqual([
      'an unknown block "a"',
      'the block "b" should appear once, as <!-- schedule:b --> … <!-- /schedule:b -->',
    ]);
    expect(fill(doc + doc, { a: '' }).errors).toHaveLength(1);
  });
});
