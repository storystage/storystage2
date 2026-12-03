import { validateRules } from '@storystage/ast';
import { openProduction, saveProduction } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { buildStarter } from './build.ts';
import { STARTERS } from './starters.ts';

describe.each(STARTERS.map((s) => [s.id, s] as const))('%s', (_, spec) => {
  const film = buildStarter(spec);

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

  it('has a scene for each of its scenes, with its frames linked to blocks', () => {
    expect(film.scenes).toHaveLength(spec.scenes.length);
    for (const frame of film.frames) expect(frame.links.length, frame.id).toBeGreaterThan(0);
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
