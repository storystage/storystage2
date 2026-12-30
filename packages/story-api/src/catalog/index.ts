/** WP4.2: the Story API metadata. `palette.json` and the tools stay out of the app. */
export * from './axes.ts';
export * from './catalog.ts';
export * from './details.ts';
export * from './dropped.ts';
export * from './entries.ts';
export * from './events.ts';
export * from './interactive.ts';
export * from './markers.ts';
export { BODY_MOVES, moveClip, type BodyMove } from './moves.ts';
export * from './open-spec.ts';
export * from './shown.ts';
export * from './types.ts';
export { default as STORY_WORDS } from '../strings/en-GB.json' with { type: 'json' };
