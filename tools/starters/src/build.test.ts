import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { indexProgram, isMarkable, validateRules } from '@storystage/ast';
import { hasInteractiveBlocks, openProduction, saveProduction } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { buildStarter, readingTime, turned } from './build.ts';
import { LISTS } from './lists.ts';
import { STARTERS } from './starters.ts';
import { spaceshipTrials } from './starters/spaceship-trials.ts';

/** Every film the builder makes, with its list: the story starters and the class films. */
const FILMS = LISTS.flatMap((list) => list.specs.map((spec) => [spec.id, spec, list] as const));

describe('the lists', () => {
  it('name each film once, so it is built into one folder and exported from it', () => {
    const ids = FILMS.map(([id]) => id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});

describe('linear or interactive (decision 0097)', () => {
  it('is interactive for the seven films with a click or a key, and linear for the rest', () => {
    const films = FILMS.map(([id, spec]) => ({ id, film: buildStarter(spec) }));
    expect(films).toHaveLength(18);
    const of = (kind: string) => films.filter(({ film }) => film.manifest.filmKind === kind);
    expect(of('interactive').map(({ id }) => id)).toEqual([
      'balloon-or-boat',
      'who-took-the-apple',
      'missing-observatory-lens',
      'spaceship-trials',
      'answer-back-demo',
      'the-gate-local-count',
      'the-gate',
    ]);
    for (const { id, film } of of('interactive'))
      expect(hasInteractiveBlocks(film.program), id).toBe(true);
    expect(of('linear')).toHaveLength(11);
  });

  it('refuses a linear film with a block that waits for its viewer', () => {
    const [, gate] = FILMS.find(([id]) => id === 'the-gate')!;
    expect(() => buildStarter({ ...gate, filmKind: 'linear' })).toThrow(
      'the-gate waits for its viewer, so its filmKind must be interactive.',
    );
  });
});

describe.each(FILMS)('%s', (_, spec, list) => {
  const film = buildStarter(spec);

  it('is the file in its list’s folder: pnpm starters:build was run after its spec changed', () => {
    const file = new Uint8Array(readFileSync(join(list.out, `${spec.id}.storystage`)));
    expect(file).toEqual(saveProduction(film));
  });

  it('saves to the same bytes every time', () => {
    expect(saveProduction(buildStarter(spec))).toEqual(saveProduction(film));
  });

  it('opens as it was saved', () => {
    const opened = openProduction(saveProduction(film));
    expect(opened.status).toBe('ok');
  });

  it("passes the Story API's check of its code, as the editors check a learner's", () => {
    expect(checkProgram(film.program)).toEqual([]);
    expect(validateRules(film.program)).toEqual([]);
  });

  it('says AI made each of its blocks, but not the scenes’ own script methods', () => {
    const own = new Set<string>(film.scenes.map((x) => x.method));
    const unmarked: string[] = [];
    let marked = 0;
    for (const { node } of indexProgram(film.program).values()) {
      if (!isMarkable(node)) continue;
      if (node.ai === 'made') marked++;
      else unmarked.push(node.id);
    }
    expect(unmarked.sort()).toEqual([...own].sort());
    if (spec.code !== 'none') expect(marked).toBeGreaterThan(0);
  });

  it('has a scene for each of its scenes, each frame linked to a block if it’s finished', () => {
    expect(film.scenes).toHaveLength(spec.scenes.length);
    for (const frame of film.frames)
      if (spec.code === 'none') expect(frame.links, frame.id).toEqual([]);
      else expect(frame.links.length, frame.id).toBeGreaterThan(0);
  });

  it.runIf(spec.code === 'none')('has no scene code, only its classes’ procedures', () => {
    const methods = new Set(film.scenes.map((s) => s.method));
    const scenes = film.program.types.filter((t) => t.methods.some((m) => methods.has(m.id)));
    expect(scenes).toHaveLength(film.scenes.length);
    for (const type of scenes) {
      expect(type.listeners, type.name).toEqual([]);
      for (const method of type.methods) expect(method.body, type.name).toEqual([]);
    }
  });

  it('writes its words with curly apostrophes, as the studio and the website do', () => {
    const words = JSON.stringify([
      film.manifest.title,
      film.storyboard.logline,
      film.storyboard.synopsis,
      film.script,
      film.frames.map((f) => f.caption),
      film.program,
    ]);
    // JSON escapes nothing here: a straight apostrophe in any text value would show as '.
    expect(words).not.toContain("'");
  });

  it('pins each line to a frame of its own scene', () => {
    for (const line of film.script.filter((l) => l.pinnedFrame))
      expect(film.frames.find((f) => f.id === line.pinnedFrame)?.scene).toBe(line.scene);
  });
});

describe('turned', () => {
  /** Where a rotation takes a direction, rounded to whole hundredths. */
  const where = (q: ReturnType<typeof turned>, [x, y, z]: readonly [number, number, number]) => {
    // v + 2w(q × v) + 2(q × (q × v)), with q's vector part.
    const c1 = [q.y * z - q.z * y, q.z * x - q.x * z, q.x * y - q.y * x];
    const c2 = [
      q.y * c1[2]! - q.z * c1[1]!,
      q.z * c1[0]! - q.x * c1[2]!,
      q.x * c1[1]! - q.y * c1[0]!,
    ];
    return [x, y, z].map((n, i) => Math.round((n + 2 * q.w * c1[i]! + 2 * c2[i]!) * 100) / 100 + 0);
  };

  it('turns about the vertical, as before tilt was added', () => {
    expect(turned()).toEqual({ x: 0, y: 0, z: 0, w: 1 });
    expect(where(turned(180), [0, 0, 1])).toEqual([0, 0, -1]);
    expect(where(turned(90), [0, 0, 1])).toEqual([1, 0, 0]);
  });

  it('stands up a flat thing, so its face is to a level camera, before its turn', () => {
    // A flat thing's thin side is up; tilted, it faces along z, and its turn then takes it round.
    expect(where(turned(0, 90), [0, 1, 0])).toEqual([0, 0, 1]);
    expect(where(turned(180, 90), [0, 1, 0])).toEqual([0, 0, -1]);
    expect(where(turned(90, 90), [0, 1, 0])).toEqual([1, 0, 0]);
  });
});

describe('a scene’s own procedures', () => {
  it('are refused when one calls another listed after it', () => {
    const scenes = spaceshipTrials.scenes.map((s) =>
      s.name === 'signal' ? { ...s, procedures: [...s.procedures!].reverse() } : s,
    );
    expect(() => buildStarter({ ...spaceshipTrials, scenes })).toThrow(
      /has no procedure showSignal of its own/,
    );
  });
});

describe('readingTime', () => {
  it('gives a line 2 s, and half a second for each word over four', () => {
    expect(readingTime('Hooray for Granny!')).toBe(2);
    expect(readingTime('A key! Whose key is this?')).toBe(3);
    expect(readingTime('I’ve lost my key! I can’t get home.')).toBe(4);
  });

  it('is how long each written line lasts in the starters, said, spoken or thought', () => {
    type Node = { kind?: string; callee?: { name?: string }; args?: Node; details?: Node };
    const calls = (n: unknown, out: Node[] = []): Node[] => {
      if (n && typeof n === 'object') {
        const node = n as Node;
        if (node.kind === 'call' && ['say', 'speakLine', 'think'].includes(node.callee?.name ?? ''))
          out.push(node);
        for (const v of Object.values(n)) calls(v, out);
      }
      return out;
    };
    const written = STARTERS.flatMap((spec) => calls(buildStarter(spec).program)).filter(
      (c) => (c.args as Record<string, { kind: string }>).text!.kind === 'text',
    );
    expect(written.length).toBeGreaterThan(40);
    for (const c of written) {
      const spoken = (c as Node).callee?.name === 'speakLine';
      const { text } = c.args as Record<string, { value: string }>;
      const { duration } = c.details as Record<string, { value: number } | undefined>;
      const longer = (duration?.value ?? 0) - readingTime(text!.value);
      // A spoken line has half a second more where its voice would be hurried.
      expect(spoken ? [0, 0.5] : [0], text!.value).toContain(longer);
    }
  });
});
