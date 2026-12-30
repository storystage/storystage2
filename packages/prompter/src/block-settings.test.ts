/** What a block's settings can be in a plan (spec 04, section 6.3): its limits, and its sound. */
import { describe, expect, it } from 'vitest';
import type { Program } from '@storystage/ast';
import { ProductionSession, exampleProduction, sceneId } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';

type Details = Readonly<Record<string, string>>;
const step = (action: string, d: Details, s: Partial<PlanStep> = {}): PlanStep => ({
  words: 'A step.',
  kind: 'do',
  actor: 'penguin',
  action,
  target: '',
  details: Object.entries(d).map(([name, value]) => ({ name, value })),
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
  ...s,
});

/** The example film with one imported sound, and `playing` in a block in its second scene. */
function film(playing?: string) {
  const p = exampleProduction();
  const sound = {
    id: 'sn1',
    file: 'sn1.mp3',
    label: 'Doorbell',
    length: 2,
    bytes: 100,
    trim: { start: 0, end: 2 },
    licence: 'own',
    credit: '',
  } as unknown as NonNullable<(typeof p.manifest)['sounds']>[number];
  const play = {
    id: 'plays1',
    kind: 'call',
    target: { id: 'plays2', kind: 'this' },
    callee: { kind: 'story', name: 'playAudio' },
    args: { audioSource: { id: 'plays3', kind: 'text', value: playing } },
    details: {},
  } as unknown as Program['types'][number]['methods'][number]['body'][number];
  const types = p.program.types.map((t) =>
    t.name === 'Scene2' && playing !== undefined
      ? {
          ...t,
          methods: t.methods.map((m, i) => (i === 0 ? { ...m, body: [...m.body, play] } : m)),
        }
      : t,
  );
  return {
    ...p,
    program: { ...p.program, types },
    manifest: { ...p.manifest, sounds: [sound] },
  };
}

function check(steps: PlanStep[], playing?: string) {
  const session = new ProductionSession<string>(film(playing), { check: (p) => checkProgram(p) });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  return runner.checkSteps(steps, null).map((p) => p.message);
}

describe('a block’s settings in a plan', () => {
  it.each([
    ['setOpacity', { opacity: '7' }, /can’t be 7\. That needs a number from 0 to 1\.$/],
    ['setOpacity', { opacity: '-0.1' }, /That needs a number from 0 to 1\.$/],
    ['resize', { factor: '0' }, /can’t be 0\. That needs a number above 0\.$/],
    ['delay', { duration: '-3' }, /That needs 0 or more\.$/],
    ['move', { direction: 'up', amount: '1', duration: '-3' }, /That needs 0 or more\.$/],
  ])('refuses %s %o, as the editors do', (action, d, why) => {
    expect(check([step(action, d as unknown as Details)])).toEqual([expect.stringMatching(why)]);
  });

  it('takes the ends of a limit, and a variable, whose value nobody knows yet', () => {
    const fade = step(
      'variable',
      { type: 'Number', value: '1' },
      { kind: 'variable', actor: 'this', action: 'fade' },
    );
    const see = (opacity: string) => step('setOpacity', { opacity });
    expect(
      check([fade, see('0'), see('1'), see('{fade}'), step('delay', { duration: '0' })]),
    ).toEqual([]);
  });
});

describe('a sound in a plan', () => {
  const play = (audioSource: string) => step('playAudio', { audioSource });
  it('is one the film has, or a shelf sound its code already plays', () => {
    expect(check([play('sn1')])).toEqual([]);
    expect(check([play('kenney/Effect/door-creak')], 'kenney/Effect/door-creak')).toEqual([]);
  });

  it('is never made up', () => {
    for (const name of ['boom', 'sn2', 'kenney/Effect/door-creak'])
      expect(check([play(name)])).toEqual([
        `This film has no sound called ${name}. To use another, choose it in a “play” block in the code.`,
      ]);
    // One the film has lost, though a block still names it.
    expect(check([play('sn2')], 'sn2')).toHaveLength(1);
  });
});
