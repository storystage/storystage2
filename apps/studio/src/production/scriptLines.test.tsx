import { exampleProduction, type Production } from '@storystage/production';
import type { PaletteLine } from '@storystage/story-api/editing';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';

// "From the script": the open scene's dialogue lines, in script order, given to the code editor's
// palette as ready-made speak lines (spec 06, 4.1; the owner's choices of 2 Dec 2026).

const given = vi.hoisted(() => ({ lines: [] as (readonly PaletteLine[])[] }));

// Blockly can't draw in a test DOM: a stand-in Blocks editor that keeps the lines it's given.
vi.mock('@storystage/blocks', () => ({
  createBlocksEditor: () => ({
    id: 'blocks',
    displayName: 'Blocks',
    mount: (element: HTMLElement) => {
      element.textContent = 'blocks';
    },
    unmount: () => ({ method: null, selection: [], focus: null }),
    openMethod: () => {},
    setPalette: () => {},
    foldPalette: () => {},
    setScriptLines: (lines: readonly PaletteLine[]) => given.lines.push(lines),
    highlight: () => {},
    focus: () => {},
    selection: () => [],
    command: () => false,
  }),
}));

async function open(start: Production) {
  const user = userEvent.setup();
  render(<App start={start} />);
  await user.click(screen.getByRole('tab', { name: /Production stage/ }));
  return user;
}

describe('From the script', () => {
  it('gives the palette the scene’s dialogue lines in script order, not its action lines', async () => {
    const p = exampleProduction();
    const [first] = p.storyboard.cards;
    // A second line for PIP in scene 1, before the one it has, so script order is seen.
    const script = [
      {
        id: 'l0' as (typeof p.script)[number]['id'],
        scene: first!.id,
        kind: 'dialogue' as const,
        character: 'PIP',
        text: 'Hello, ice.',
        pinnedFrame: null,
      },
      ...p.script,
    ];
    given.lines.length = 0;
    await open({ ...p, script });
    await waitFor(() =>
      expect(given.lines.at(-1)).toEqual([
        { id: 'l0', speaker: 'PIP', words: 'Hello, ice.' },
        { id: 'l2', speaker: 'PIP', words: 'Oh no, the ice is moving!' },
      ]),
    );
  });
});
