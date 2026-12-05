import type { ArcTemplate } from '@storystage/production';

/** An arc template: its id in the file and its parts, in order (`07-ux.md` section 6.3, WP10.2). */
export interface ArcTemplateDef {
  readonly template: ArcTemplate;
  readonly parts: readonly string[];
}

/**
 * The arcs every copy of StoryStage has: any story's three, then the four from class the owner
 * chose on 25 Oct (WP16.6, `docs/curriculum/arc-templates.md`; recount is held). A class arc is
 * `{ curriculum: '<id>' }` in the file. Parts are kept by id, and their words and questions are
 * in the strings file, so a film made in English opens in Welsh with Welsh words (0040).
 */
export const ARC_TEMPLATES: readonly ArcTemplateDef[] = [
  { template: 'free', parts: [] },
  { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  { template: 'fivePart', parts: ['setup', 'conflict', 'challenge', 'climax', 'resolution'] },
  {
    template: { curriculum: 'tale' },
    parts: ['onceUponATime', 'problem', 'tries', 'itWorks', 'happyEnding'],
  },
  { template: { curriculum: 'myth' }, parts: ['call', 'journey', 'trial', 'return'] },
  { template: { curriculum: 'scene' }, parts: ['entrance', 'clash', 'turningPoint', 'exit'] },
  {
    template: { curriculum: 'explain' },
    parts: ['question', 'whatWeSee', 'whyItHappens', 'soWhat'],
  },
];

/** The built-in arcs' ids, which have their own words in the strings file. */
export const BUILT_IN_ARCS = ['free', 'threePart', 'fivePart'] as const;
export type BuiltInArc = (typeof BUILT_IN_ARCS)[number];

export const isBuiltIn = (template: ArcTemplate): template is BuiltInArc =>
  typeof template === 'string';

/** The same template, whichever form it's written in. */
export const sameTemplate = (a: ArcTemplate, b: ArcTemplate): boolean =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.curriculum === b.curriculum;

/** A template's key in the Arc menu: a built-in's id, or `curriculum:<id>`, so ids never meet. */
export const arcKey = (template: ArcTemplate): string =>
  typeof template === 'string' ? template : `curriculum:${template.curriculum}`;
