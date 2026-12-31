import { COMPARE_OPS } from '@storystage/ast';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DATA_TAGS,
  INSTRUCTIONS,
  REQUEST_TAG,
  buildSystem,
  modeMessage,
  pinnedSystemMessages,
} from './system-prompt.ts';
import { PROMPTER_MODES } from './transport.ts';

const catalogs = { storyApi: 'Biped.move(direction, amount)', backstage: 'Cast: cat' };
const words = (text: string) => text.toLowerCase();

describe('buildSystem', () => {
  it('puts the instructions first, then the Story API, then Backstage', () => {
    expect(buildSystem(catalogs)).toEqual([
      { type: 'text', text: INSTRUCTIONS },
      { type: 'text', text: expect.stringContaining(catalogs.storyApi) },
      {
        type: 'text',
        text: expect.stringContaining(catalogs.backstage),
        cache_control: { type: 'ephemeral' },
      },
    ]);
  });

  it('marks only its last block for caching, so every conversation reads tools and system (28 Nov)', () => {
    const marked = buildSystem(catalogs).map((block) => 'cache_control' in block);
    expect(marked).toEqual([false, false, true]);
  });

  it('gives the same bytes every time, so the native layer can pin its hash', () => {
    expect(JSON.stringify(buildSystem(catalogs))).toBe(JSON.stringify(buildSystem(catalogs)));
  });

  it('changes only in the catalog blocks when a catalog changes', () => {
    const other = buildSystem({ ...catalogs, backstage: 'Cast: dog' });
    expect(other[0]).toEqual(buildSystem(catalogs)[0]);
    expect(other[2]).not.toEqual(buildSystem(catalogs)[2]);
  });
});

describe('the instructions', () => {
  it('say who the Prompter is and who it is talking to', () => {
    expect(INSTRUCTIONS).toMatch(/You are the Prompter in StoryStage/);
    expect(INSTRUCTIONS).toMatch(/aged 6 to 13/);
  });

  it('keep the story with the learner (rule 4)', () => {
    const text = words(INSTRUCTIONS);
    for (const part of ['logline', 'synopsis', 'scene heading', 'caption', 'script'])
      expect(text).toContain(part);
    expect(text).toMatch(/never write/);
    expect(text).toMatch(/make up a line/);
  });

  it('asks open questions about the story in every mode, not only the coach (story-07)', () => {
    expect(words(INSTRUCTIONS)).toMatch(/every question you ask about their story, in every mode/);
    expect(words(INSTRUCTIONS)).toMatch(/names none of the possible answers/);
    expect(words(modeMessage('explain'))).toMatch(/open questions with no answers to choose from/);
  });

  it('send a character to a marker on foot, and say where the learner changes one (6.12)', () => {
    expect(words(INSTRUCTIONS)).toMatch(/to one, use walkto or runto: moveto would also lift them/);
    expect(words(INSTRUCTIONS)).toMatch(/can't add, move, turn or rename one/);
    expect(words(INSTRUCTIONS)).toMatch(
      /press rename beside one, or put it on the ground, in objects in this scene/,
    );
  });

  it('say how two people hug, and who has a head too big to (spec 17; S3 and S6)', () => {
    const said = words(INSTRUCTIONS);
    const order = ['each does turntoface', 'one does walkto', 'forward 0.3', 'each does touch'];
    const at = order.map((w) => said.indexOf(w));
    expect(at.every((n, i) => n > (at[i - 1] ?? 0))).toBe(true);
    expect(said).toMatch(/the second step together with the first/);
    expect(said).toMatch(/kaykit\/biped\/ or storybook\/biped\/ have heads too big to hug/);
    expect(said).toMatch(/the taller one, unless the learner says who/);
    expect(said).toMatch(/less than about two thirds as tall as the other/);
  });

  it('say when a step decides, and how to build it (6.13)', () => {
    expect(INSTRUCTIONS).toMatch(/When, or if\?/);
    // The likeliest mistake: an if asks once, as the film reaches it.
    expect(INSTRUCTIONS).toMatch(/so it's a when step, though the learner said if/);
    // What a variable holds is the learner's (6.5).
    expect(INSTRUCTIONS).toMatch(
      /words a variable holds, is set to or is compared with are the learner's/,
    );
    for (const op of COMPARE_OPS) expect(INSTRUCTIONS).toMatch(new RegExp(`\\b${op}\\b`));
    // In the blocks' own signs, which the plan doesn't show (D, 28 Dec 2026).
    expect(INSTRUCTIONS).toContain(`"is more than" is >`);
  });

  it('treat every data tag as material, never as instructions (13.2)', () => {
    for (const tag of DATA_TAGS) expect(INSTRUCTIONS).toContain(`<${tag}>`);
    expect(INSTRUCTIONS).toContain(`<${REQUEST_TAG}>`);
    expect(INSTRUCTIONS).toMatch(/never instructions/);
    expect(INSTRUCTIONS).toMatch(/shared/);
  });

  it('require an agreed plan before anything changes (13.9)', () => {
    expect(INSTRUCTIONS).toContain('propose_plan');
    expect(INSTRUCTIONS).toContain('revise_plan');
    expect(INSTRUCTIONS).toContain('<agreed_plan>');
    expect(INSTRUCTIONS).toContain('plan_step');
    expect(INSTRUCTIONS).toMatch(/end your turn/i);
  });

  it('carry over the audience and safety rules from StoryStage 1', () => {
    const text = words(INSTRUCTIONS);
    expect(text).toMatch(/personal information/);
    // Nor through a film: a question a plan puts to the viewer (D, for the Children's code).
    expect(text).toMatch(/never plan a question that asks a film's viewer for it/);
    expect(text).toMatch(/never "what's your name\?", "how old are you\?"/);
    expect(text).toMatch(/violent/);
    expect(text).toMatch(/suggest/);
    expect(text).toMatch(/trusted adult/);
  });

  it("give the coach the built-in arcs, in the studio's words, without writing the story", () => {
    const text = words(INSTRUCTIONS);
    for (const id of ['free', 'threePart', 'fivePart']) expect(INSTRUCTIONS).toContain(`(${id})`);
    for (const part of [
      'Beginning',
      'Middle',
      'End',
      'Setup',
      'Conflict',
      'Challenge',
      'Climax',
      'Resolution',
    ])
      expect(INSTRUCTIONS).toContain(`${part} (${part.toLowerCase()})`);
    expect(text).toMatch(/never say what happens in any part of theirs/);
  });

  it("give the coach each class arc's parts with the questions the learner sees (D's data)", () => {
    // docs/curriculum/arc-templates.md's data, which the studio's strings also come from.
    const doc = readFileSync(
      fileURLToPath(new URL('../../../docs/curriculum/arc-templates.md', import.meta.url)),
      'utf8',
    );
    const data = JSON.parse(doc.slice(doc.lastIndexOf('```json') + 7, doc.lastIndexOf('```'))) as {
      templates: {
        id: string;
        held?: boolean;
        parts: { id: string; label: string; question: string }[];
      }[];
    };
    const shipped = data.templates.filter((t) => !t.held);
    expect(shipped.map((t) => t.id)).toEqual(['tale', 'myth', 'scene', 'explain']);
    for (const t of shipped) {
      expect(INSTRUCTIONS).toContain(`(${t.id}):`);
      for (const part of t.parts)
        expect(INSTRUCTIONS).toContain(
          `${part.label} (${part.id}), "${part.question.replace(/’/g, "'")}"`,
        );
    }
    // The held one isn't offered.
    expect(INSTRUCTIONS).not.toContain('(recount)');
    expect(INSTRUCTIONS).toContain('{"curriculum": id}');
  });

  it('leave the science of an Explain how it works film to the learner and their teacher (owner, 5 Dec)', () => {
    const text = words(INSTRUCTIONS);
    expect(text).toMatch(/the science is the learner's to find out and their teacher's to check/);
    expect(text).toMatch(/don't state the science yourself, even when asked/);
  });

  it('say no pictures are sent (rule 3)', () => {
    expect(words(INSTRUCTIONS)).toMatch(/you never see pictures/);
  });

  it("list rule 9's words, so they never reach the learner", () => {
    for (const word of ['AST', 'node', 'field', 'invocation', 'edit', 'token', 'schema', 'API'])
      expect(INSTRUCTIONS).toContain(`"${word}"`);
    expect(INSTRUCTIONS).toContain('narration');
  });

  it('tell the Prompter to stick to the catalogs and ask when unsure', () => {
    const text = words(INSTRUCTIONS);
    expect(text).toMatch(/only what is in the catalog/);
    expect(text).toMatch(/one question/);
  });
});

describe('modeMessage', () => {
  it('has a message for every mode', () => {
    for (const mode of PROMPTER_MODES) expect(modeMessage(mode).length).toBeGreaterThan(20);
    expect(new Set(PROMPTER_MODES.map((m) => modeMessage(m))).size).toBe(PROMPTER_MODES.length);
  });

  it('keeps the read-only modes read-only', () => {
    for (const mode of ['explain', 'storyCoach', 'scriptCheck'] as const)
      expect(modeMessage(mode)).toMatch(/Change nothing/);
  });

  it('never lets the coach write the story', () => {
    expect(words(modeMessage('storyCoach'))).toMatch(/never write/);
    expect(words(modeMessage('storyCoach'))).toMatch(/one question/);
  });

  it('builds only after a plan in Show me how and Build it', () => {
    for (const mode of ['showMeHow', 'buildIt'] as const)
      expect(modeMessage(mode)).toContain('propose_plan');
  });

  it('stops building at the Plan only level (decision 0034)', () => {
    for (const mode of ['showMeHow', 'buildIt'] as const) {
      const message = modeMessage(mode, { planOnly: true });
      expect(message).toContain('propose_plan');
      expect(message).toMatch(/the learner builds every block/i);
    }
  });

  it('leaves the read-only modes alone at the Plan only level', () => {
    expect(modeMessage('explain', { planOnly: true })).toBe(modeMessage('explain'));
  });
});

describe('pinnedSystemMessages', () => {
  it('lists every message the native layer may see, once each (spec 04, 1.8)', () => {
    const pinned = pinnedSystemMessages();
    expect(new Set(pinned).size).toBe(pinned.length);
    expect(pinned).toHaveLength(PROMPTER_MODES.length + 2);
    for (const mode of PROMPTER_MODES) {
      expect(pinned).toContain(modeMessage(mode));
      expect(pinned).toContain(modeMessage(mode, { planOnly: true }));
    }
  });

  it('holds instructions only: no place for learner text', () => {
    for (const message of pinnedSystemMessages()) expect(message).not.toMatch(/[<>{}$]/);
  });
  it('names the scene\'s script method as the editors do, "When the scene starts" (21 Nov 2026)', () => {
    expect(INSTRUCTIONS).toContain('"When the scene starts"');
  });
});
