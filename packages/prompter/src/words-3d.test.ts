/** 3D text in a plan (spec 04, section 2.6): its words change with `setValue`, and are the learner's. */
import { describe, expect, it } from 'vitest';
import {
  ProductionSession,
  addObject,
  exampleProduction,
  sceneId,
  type Production,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import type { JsonObject } from './transport.ts';

const s2 = sceneId('s2');

/** The example with a sign in its second scene, as an Alice world's 3D text comes in. */
function withSign(): Production {
  const film = exampleProduction();
  const { transform } = film.scenes.find((s) => s.id === s2)!.setup.objects[0]!;
  const added = addObject(
    film,
    s2,
    { name: 'sign', class: 'Text', model: { standIn: 'Sign' }, transform },
    'Add sign',
  );
  if (!added.ok) throw new Error(added.refusal.code);
  return added.step.production;
}

const says = (text: string): PlanStep => ({
  words: 'The sign changes.',
  kind: 'do',
  actor: 'sign',
  action: 'setValue',
  target: '',
  details: [{ name: 'text', value: text }],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
});

describe('3D text', () => {
  const session = new ProductionSession<string>(withSign(), { check: (p) => checkProgram(p) });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => s2,
    backstageClass: () => null,
  });
  runner.begin('Make the sign say Beware of the fox');
  const propose = (text: string) =>
    runner.run('propose_plan' as never, { steps: [says(text)] } as unknown as JsonObject);

  it('says the learner’s words in a plan', () => {
    expect(propose('Beware of the fox')).toMatchObject({ ok: true });
  });

  it('never says words of Claude’s own', () => {
    const result = propose('Turn back now');
    expect(result.ok ? '' : result.message).toContain(
      'come from the script or the learner’s own words',
    );
  });
});
