import type { BackstageItem } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { cardsOf } from './looks.ts';

const item = (displayName: string, more: Partial<BackstageItem> = {}) =>
  ({
    id: `test/Prop/${displayName.toLowerCase().replace(/\W+/g, '-')}`,
    section: 'cast',
    displayName,
    themes: [],
    licence: 'CC0-1.0',
    ...more,
  }) as unknown as BackstageItem;
const alice = (displayName: string, key: string, variant: string, more = {}) =>
  item(displayName, { licence: 'permission', alice: { key, variant }, ...more } as never);

const OWL = item('Owl');
const BLUE = alice('Dragon, blue', 'Quadruped/Dragon', 'DEFAULT_BLUE');
const TUTU = alice('Dragon, tutu blue', 'Quadruped/Dragon', 'TUTU_BLUE');
const NORSE = alice('Loki, norse', 'Biped/Loki', 'NORSE');
const LOKI = alice('Loki, plain', 'Biped/Loki', 'DEFAULT');
const PANDA = alice('Panda', 'Biped/Panda', 'DEFAULT');
const ALL = [BLUE, OWL, TUTU, NORSE, LOKI, PANDA];
const short = (cards: ReturnType<typeof cardsOf>) =>
  cards.map((c) => [c.name, c.item.displayName, c.looks.map((l) => l.name)]);

describe('a card for each model (0096)', () => {
  it('shows an Alice model once, with its looks, by its usual one', () => {
    expect(short(cardsOf(ALL, () => true))).toEqual([
      ['Dragon', 'Dragon, blue', ['blue', 'tutu blue']],
      ['Owl', 'Owl', []],
      // The plain one Alice calls its default, though it isn't first.
      ['Loki', 'Loki, plain', ['norse', 'plain']],
      ['Panda', 'Panda', []],
    ]);
  });

  it('shows the look that was searched for, by its whole name, with every look still inside', () => {
    expect(short(cardsOf(ALL, (i) => i.displayName.includes('tutu')))).toEqual([
      ['Dragon, tutu blue', 'Dragon, tutu blue', ['blue', 'tutu blue']],
    ]);
    expect(cardsOf(ALL, (i) => i === TUTU)[0]!.model).toBe('Dragon');
  });

  it('keeps the look in the name where another card in the section has the plain name', () => {
    const chicken = item('Chicken');
    const plain = alice('Chicken, plain', 'Flyer/Chicken', 'DEFAULT');
    const mean = alice('Chicken, mean chicken', 'Flyer/Chicken', 'MEAN');
    const all = [chicken, plain, mean, { ...item('dragon'), section: 'props' }, BLUE, TUTU];
    const cards = cardsOf(all as BackstageItem[], (i) => i.section === 'cast');
    expect(cards.map((c) => [c.name, c.model])).toEqual([
      ['Chicken', 'Chicken'],
      ['Chicken, plain', 'Chicken'],
      ['Dragon', 'Dragon'],
    ]);
    // The same name whatever is searched for, though the other card isn't among those found.
    expect(cardsOf(all as BackstageItem[], (i) => i === plain)[0]!.name).toBe('Chicken, plain');
  });

  it('keeps apart the same model in two sections, and a model that isn’t Carnegie Mellon’s', () => {
    const prop = { ...TUTU, section: 'props' } as BackstageItem;
    const mine = { ...item('Dragon, mine'), alice: { key: 'Quadruped/Dragon', variant: 'X' } };
    expect(short(cardsOf([BLUE, prop, mine as BackstageItem], () => true))).toEqual([
      ['Dragon, blue', 'Dragon, blue', []],
      ['Dragon, tutu blue', 'Dragon, tutu blue', []],
      ['Dragon, mine', 'Dragon, mine', []],
    ]);
  });
});
