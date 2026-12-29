/**
 * What the saved mark "made with AI" says, the same in Blocks, Tiles and the list of scene
 * variables (spec 14, section 3j). What's seen is "AI" in a small badge, and `AI_PENCIL` after it
 * once somebody has changed the block.
 */
import type { AstNode } from '@storystage/ast';
import { word } from './words.ts';

export interface AiWords {
  /** What's heard, and the badge's tooltip: "Made with AI, then changed". */
  readonly words: string;
  /** Whether the pencil is drawn. */
  readonly pencil: boolean;
}

/** The mark on `node`, or null when it hasn't got one. */
export function aiWords(node: AstNode): AiWords | null {
  const mark = 'ai' in node ? node.ai : undefined;
  if (mark === undefined) return null;
  const pencil = mark === 'changed';
  return { words: word(pencil ? 'words.aiChanged' : 'words.aiMade'), pencil };
}
