import type { EditorHost } from '@storystage/editor-contract';
import { BROWSER_POLICY, browserHost, type HostInterface } from '@storystage/host';
import { exampleProduction, type Production } from '@storystage/production';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { CantShow } from './CantShow.tsx';
import { editorSetting } from './editorSetting.ts';

// A part of the code an editor can't draw (#1385), in D's words. Stand-in editors here say so as
// the real ones do; a film that the real Blocks refuses is in e2e/code-guard.e2e.ts.
const fails = { blocks: true, tiles: false };
const { standIn } = vi.hoisted(() => ({
  standIn: (name: 'blocks' | 'tiles', onBroken?: (e: unknown) => void) => ({
    id: name,
    displayName: name,
    mount: (element: HTMLElement, _host: EditorHost) => {
      if (fails[name]) onBroken?.(new Error('Connection checks failed.'));
      else element.textContent = `${name} drawn`;
    },
    unmount: () => ({ method: null, selection: [], focus: null }),
    openMethod: () => {},
    setPalette: () => {},
    foldPalette: () => {},
    setScriptLines: () => {},
    refreshJoints: () => {},
    dropHint: () => {},
    highlight: () => {},
    focus: () => {},
    selection: () => [],
    command: () => false,
  }),
}));
type Options = { onBroken?: (e: unknown) => void };
vi.mock('@storystage/blocks', () => ({
  createBlocksEditor: (o: Options) => standIn('blocks', o.onBroken),
}));
vi.mock('@storystage/tiles', async (all) => ({
  ...(await all<object>()),
  TileEditor: class {
    constructor(o: Options) {
      return standIn('tiles', o.onBroken);
    }
  },
}));

beforeEach(() => {
  fails.blocks = true;
  fails.tiles = false;
  window.localStorage.clear();
  editorSetting.reset();
  // React says each error it hands to a boundary.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

const locked = (to: 'blocks' | 'tiles'): HostInterface => ({
  ...browserHost,
  policy: { ...BROWSER_POLICY, editor: { default: to, locked: true } },
});

async function openCode(host?: HostInterface, start: Production = exampleProduction()) {
  const user = userEvent.setup();
  render(<App start={start} {...(host ? { host } : {})} />);
  await user.click(screen.getByRole('tab', { name: /Production stage/ }));
  return user;
}
const LOADED = { timeout: 5000 };
const said = async () =>
  (
    await screen.findByText(
      /can’t (?:show this|be shown here)/,
      { selector: '.pr-cant-show *' },
      LOADED,
    )
  ).textContent;
const SAFE = 'Your film is safe, and nothing is lost.';
// The example has one part to its code, so nothing is said of the rest.
const BLOCKS = `Blocks can’t show this part of your code. ${SAFE}`;
const HERE = `This part of your code can’t be shown here. ${SAFE} You can carry on with your storyboard, stage and sounds.`;

describe('a part of the code its editor can’t draw (#1385)', () => {
  it('offers Tiles, which shows it', async () => {
    const user = await openCode();
    expect(await said()).toBe(`${BLOCKS} You can still see this part in Tiles.`);
    await user.click(screen.getByRole('button', { name: 'See it in Tiles' }));
    expect(await screen.findByText('tiles drawn', {}, LOADED)).toBeTruthy();
    expect(document.querySelector('.pr-cant-show')).toBeNull();
  });

  it('offers no way on that isn’t there: Blocks only, and Tiles that can’t either', async () => {
    const user = await openCode(locked('blocks'));
    expect(await said()).toBe(`${BLOCKS} To read this part, turn on Show as text.`);
    expect(screen.queryByRole('button', { name: 'See it in Tiles' })).toBeNull();
    // It's on already, with the words beside the message.
    await user.click(screen.getByRole('switch', { name: 'Show as text' }));
    expect(await said()).toBe(BLOCKS);
  });

  it('says the rest can still be changed where there’s other code', () => {
    const { container } = render(
      <CantShow
        what="here"
        others
        alice={false}
        takeFocus={false}
        onSeeInTiles={() => {}}
        onShown={() => {}}
      />,
    );
    expect(container.textContent).toBe(
      `This part of your code can’t be shown here. You can still change the rest. ${SAFE} You can carry on with your storyboard, stage and sounds too.`,
    );
  });

  it('keeps focus on the message when Tiles can’t show it either', async () => {
    fails.tiles = true;
    const user = await openCode();
    await said();
    await user.click(screen.getByRole('button', { name: 'See it in Tiles' }));
    await waitFor(async () => expect(await said()).toBe(HERE), LOADED);
    expect(document.activeElement).toBe(document.querySelector('.pr-cant-show'));
  });
});
