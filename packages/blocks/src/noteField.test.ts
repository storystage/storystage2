import { describe, expect, it } from 'vitest';
import { linesOf } from './noteField.ts';

/** Every letter 10 wide. */
const widthOf = (words: string) => [...words].length * 10;

describe('a note’s lines (14-editors 3i.5)', () => {
  it('breaks at spaces, no wider than the room, with every word there', () => {
    const note = 'The fox walks towards the rabbit and stops just in front of it.';
    const lines = linesOf(note, 200, widthOf);
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) expect(widthOf(line.trimEnd())).toBeLessThanOrEqual(200);
    expect(lines.join('')).toBe(note);
  });

  it('keeps a short note on one line, and an empty one', () => {
    expect(linesOf('Hello', 200, widthOf)).toEqual(['Hello']);
    expect(linesOf('', 200, widthOf)).toEqual(['']);
  });

  it('breaks a word wider than a line, so nothing is cut', () => {
    const lines = linesOf(`a ${'b'.repeat(45)} c`, 200, widthOf);
    for (const line of lines) expect(widthOf(line.trimEnd())).toBeLessThanOrEqual(200);
    expect(lines.join('')).toBe(`a ${'b'.repeat(45)} c`);
  });

  it('measures a very long word only a few times a line', () => {
    let asked = 0;
    const lines = linesOf('x'.repeat(3000), 200, (words) => {
      asked += 1;
      return widthOf(words);
    });
    expect(lines).toHaveLength(150);
    expect(asked).toBeLessThan(150 * 16);
  });

  it('keeps the note’s own line breaks', () => {
    expect(linesOf('one\n\ntwo', 200, widthOf)).toEqual(['one', '', 'two']);
  });
});
