import { describe, expect, it } from 'vitest';
import { classModelId } from '../../../packages/backstage-import/src/import.ts';
import type { StoryClass } from '@storystage/story-api';
import type { FinishedModel } from './finish.ts';
import { planTestPacks, testPackFile } from './test-packs.ts';

const model = (key: string, variant: string, over: Partial<FinishedModel> = {}): FinishedModel => {
  const [folder, name] = key.split('/') as [string, string];
  return {
    key,
    variant,
    file: `${folder}/${name}/${name}_${variant}.glb`,
    storyClass: folder === 'Biped' ? 'Biped' : folder === 'Prop' ? 'Prop' : 'Quadruped',
    section: folder === 'Prop' ? 'props or set' : 'cast',
    triangles: 100,
    textureMaxPx: 256,
    skeleton: 'none',
    missingJoints: [],
    problem: null,
    ...over,
  };
};
const idFor = (cls: string, name: string, taken: ReadonlySet<string>) =>
  classModelId(cls as StoryClass, name, taken);
const plan = (models: readonly FinishedModel[]) => planTestPacks(models, idFor);
const everyEntry = (models: readonly FinishedModel[]) => plan(models).flatMap((p) => p.entries);

describe('planTestPacks', () => {
  it('names each item for its Alice model and variant, so an Alice world finds it', () => {
    const entries = everyEntry([
      model('Biped/Alice', 'CARNEGIE_MELLON'),
      model('Biped/Alice', 'WONDERLAND'),
      model('Prop/MangoTree', 'DEFAULT'),
    ]);
    expect(entries.map((e) => [e.id, e.name, e.alice])).toEqual([
      [
        'class/Biped/alice-carnegie-mellon',
        'Alice, carnegie mellon',
        { key: 'Biped/Alice', variant: 'CARNEGIE_MELLON' },
      ],
      [
        'class/Biped/alice-wonderland',
        'Alice, wonderland',
        { key: 'Biped/Alice', variant: 'WONDERLAND' },
      ],
      ['class/Prop/mango-tree', 'Mango tree', { key: 'Prop/MangoTree', variant: 'DEFAULT' }],
    ]);
  });

  it('calls a model’s DEFAULT variant plain only where the model has others', () => {
    const names = everyEntry([
      model('Quadruped/Cat', 'DEFAULT'),
      model('Quadruped/Cat', 'DEFAULT_GREY'),
    ]).map((e) => e.name);
    expect(names).toEqual(['Cat, plain', 'Cat, grey']);
  });

  it('gives each item the id the import gives it, every id before it taken', () => {
    const ids = everyEntry([model('Biped/Pirate', 'A_1'), model('Biped/Pirate', 'A1')]).map(
      (e) => e.id,
    );
    expect(ids).toEqual(['class/Biped/pirate-a-1', 'class/Biped/pirate-a-1-2']);
  });

  it('leaves out what wasn’t converted, and puts every converted variant in one pack', () => {
    const packs = plan([
      model('Biped/Alice', 'DEFAULT'),
      model('Biped/Ogre', 'SIMS2', { file: null, problem: 'Sims 2' }),
      model('Prop/Spear', 'DEFAULT'),
      model('Prop/Bush', 'DEFAULT'),
      model('Prop/Chair', 'DEFAULT'),
      model('Prop/Treasure', 'DEFAULT'),
    ]);
    const where = Object.fromEntries(
      packs.flatMap((p) => p.entries.map((e) => [e.alice.key, p.slug])),
    );
    expect(where).toEqual({
      'Biped/Alice': '01-bipeds',
      'Prop/Chair': '05-props-1',
      'Prop/Treasure': '05-props-1',
      'Prop/Bush': '06-set-1',
      'Prop/Spear': 'held-back-weapons',
    });
  });

  it('splits props into packs of 120', () => {
    const many = Array.from({ length: 121 }, (_, i) => model(`Prop/Thing${i}`, 'DEFAULT'));
    const sizes = plan(many)
      .filter((p) => p.entries.length)
      .map((p) => [p.slug, p.entries.length]);
    expect(sizes).toEqual([
      ['05-props-1', 120],
      ['06-props-2', 1],
    ]);
  });

  it('refuses the same Alice model and variant twice', () => {
    expect(() => plan([model('Biped/Alice', 'DEFAULT'), model('Biped/Alice', 'DEFAULT')])).toThrow(
      'Biped/Alice/DEFAULT is converted twice.',
    );
  });

  it('says on each pack’s file that it needs CMU’s permission', () => {
    expect(testPackFile('01-bipeds')).toBe(
      'Alice 3 TEST ONLY - needs CMU permission - 01-bipeds.storystage-models',
    );
  });
});
