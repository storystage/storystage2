import { isMarkable, markAll, walkProgram, type AstNode } from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import { describe, expect, it } from 'vitest';
import { aiWords } from './index.ts';

// Spec 14, section 3j, point 3: the words D agreed on 26 Dec 2026.
describe('the words of the mark "made with AI"', () => {
  const nodes = (program = markAll(sampleProgram())) => {
    const all: AstNode[] = [];
    walkProgram(program, (n) => void all.push(n));
    return all;
  };

  it('says it on every node that can have the mark, and on nothing else', () => {
    const marked = nodes().filter((n) => aiWords(n) !== null);
    expect(marked.length).toBeGreaterThan(5);
    expect(marked).toEqual(nodes().filter(isMarkable));
    for (const n of marked) expect(aiWords(n)).toEqual({ words: 'Made with AI', pencil: false });
  });

  it('says so once it has been changed, with the pencil', () => {
    const node = nodes().find(isMarkable)!;
    expect(aiWords({ ...node, ai: 'changed' } as AstNode)).toEqual({
      words: 'Made with AI, then changed',
      pencil: true,
    });
  });

  it('says nothing where AI made nothing', () => {
    expect(nodes(sampleProgram()).map(aiWords).filter(Boolean)).toEqual([]);
  });
});
