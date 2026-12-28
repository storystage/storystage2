/**
 * The small pencil beside "AI" on a block somebody has changed since the Prompter made it (spec 14,
 * section 3j). One drawing for Blocks, Tiles and the list of scene variables: a single path, so it
 * takes the colour of the text beside it. It's only to read, so it isn't the app's Edit icon: this
 * one is solid, and has a line under its point.
 *
 * Whoever draws it hides it from screen readers, as `aiWords` says what it means. Under about 14 px
 * the gap before its end closes up.
 */
export const AI_PENCIL = {
  viewBox: '0 0 16 16',
  path: 'M11.4 1.2L14.8 4.6L13.4 5.9L10.1 2.6ZM9.2 3.4L12.6 6.8L8 11.3L3.5 12.5L4.7 8ZM8.4 12.9L15 12.9L15 14.5L6.8 14.5Z',
} as const;
