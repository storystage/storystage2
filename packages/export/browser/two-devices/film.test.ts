import { indexProgram, validateRules } from '@storystage/ast';
import { ENTRIES, enumValues } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { effectsFilm, filmItems } from './film.ts';

const film = effectsFilm();
const nodes = [...indexProgram(film.program).values()].map((n) => n.node);

describe('the film with every effect', () => {
  it('is code a learner could make', () => {
    expect(checkProgram(film.program)).toEqual([]);
    expect(validateRules(film.program)).toEqual([]);
  });

  it('has every effect, weather and colour look there is', () => {
    for (const type of ['ParticleEffect', 'Weather', 'ColorLook'] as const) {
      const used = new Set(
        nodes.flatMap((n) => (n.kind === 'enum' && n.type === type ? [n.value] : [])),
      );
      expect([...used].sort(), type).toEqual([...enumValues(type)].sort());
    }
  });

  it('has every block WP26 added', () => {
    const used = new Set(
      nodes.flatMap((n) => (n.kind === 'call' && n.callee.kind === 'story' ? [n.callee.name] : [])),
    );
    const added = ENTRIES.filter((e) => e.kind === 'procedure' && e.task?.startsWith('26.'));
    expect(added.length).toBeGreaterThan(9);
    expect(added.map((e) => e.name).filter((name) => !used.has(name))).toEqual([]);
  });

  it('has three lights, things that glow, and shadows, each of which has no block', () => {
    const items = filmItems(film);
    expect(items.filter((id) => id.startsWith('storystage/Light/'))).toHaveLength(3);
    expect(items).toContain('polypizza/Prop/dragonflame');
    expect(items).toContain('solar-system/Prop/sun');
    for (const { setup } of film.scenes) expect(setup.shadows ?? true).toBe(true);
  });

  it('lists its backdrops’ files with its models', () => {
    expect(filmItems(film)).toEqual(
      expect.arrayContaining(['storystage/Ground/grass', 'storystage/Sky/night']),
    );
  });
});
