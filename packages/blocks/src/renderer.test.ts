import { COLOR_TOKENS } from '@storystage/ui/tokens';
import { CATEGORIES } from '@storystage/story-api/editing';
import { describe, expect, it } from 'vitest';
import { blockTypes } from './definitions.ts';
import { BY_CATEGORY, FAMILIES, familyOf } from './renderer.ts';
import { LISTENER, METHOD, USER_CALL, nodeType, storyStatementType } from './shapes.ts';

describe('the Alice-like look (14-editors 3i.5)', () => {
  it('gives every block a family, screen 02’s for moves, speech and camera', () => {
    for (const type of blockTypes()) expect(FAMILIES).toContain(familyOf(type));
    expect(familyOf(storyStatementType('move'))).toBe('move');
    expect(familyOf(storyStatementType('say'))).toBe('speech');
    expect(familyOf(storyStatementType('frameShot'))).toBe('camera');
    expect(familyOf(nodeType('doTogether'))).toBe('control');
    // Conditionals and loops in different colours (Blockly's block design guide).
    expect(familyOf(nodeType('if'))).toBe('control');
    for (const loop of ['count', 'while', 'forEach', 'eachTogether'])
      expect(familyOf(nodeType(loop))).toBe('loop');
    expect(familyOf(nodeType('number'))).toBe('value');
    expect(familyOf(METHOD)).toBe('method');
    expect(familyOf(LISTENER)).toBe('method');
    expect(familyOf(USER_CALL)).toBe('yours');
  });

  it('gives every group of actions in the palette a family, so a new one isn’t blue unnoticed', () => {
    // With no family a block gets the moves' blue, whatever it does (S6's #1206).
    const groups = CATEGORIES.filter((c) => c.tab === 'actions' && c.blocks.length > 0);
    expect(groups.map((c) => c.key).filter((key) => !(key in BY_CATEGORY))).toEqual([]);
  });

  it('has a colour and a colour for its words in the tokens, for each coloured family', () => {
    const tokens = COLOR_TOKENS as readonly string[];
    for (const f of FAMILIES.filter((f) => !['control', 'method', 'value'].includes(f))) {
      expect(tokens).toContain(`block-${f}`);
      expect(tokens).toContain(`on-block-${f}`);
    }
  });
});
