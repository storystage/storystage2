import { nodeId, type Expression, type ListenerDecl } from '@storystage/ast';
import type { ViewerControl } from '@storystage/playback';
import { exampleProduction, withFilmKind, type Production } from '@storystage/production';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneKeyButtons } from './SceneKeyButtons.tsx';

let n = 0;
const id = () => nodeId(`joystk${++n}`);
const named = (type: string, value: string): Expression => ({
  id: id(),
  kind: 'enum',
  type,
  value,
});
const on = (
  event: string,
  args: ListenerDecl['args'] = {},
  details: ListenerDecl['details'] = {},
): ListenerDecl => ({ id: id(), kind: 'listener', event, args, details, params: [], body: [] });
const press = (button: string, words?: string) =>
  on(
    'buttonPress',
    { button: named('JoystickButton', button) },
    words ? { buttonWords: { id: id(), kind: 'text', value: words } } : {},
  );

const example = exampleProduction();
const scene = example.manifest.runningOrder[0]!.scene;
const second = example.manifest.runningOrder[1]!.scene;
const film = (...listeners: ListenerDecl[]) => twoScenes(listeners, []);
function twoScenes(first: ListenerDecl[], next: ListenerDecl[]): Production {
  const p = withFilmKind(example, 'interactive');
  const methodOf = (its: string) => p.scenes.find((s) => s.id === its)!.method;
  const has = new Map([
    [methodOf(scene), first],
    [methodOf(second), next],
  ]);
  return {
    ...p,
    program: {
      ...p.program,
      types: p.program.types.map((t) => ({
        ...t,
        listeners: t.methods.flatMap((m) => has.get(m.id) ?? []),
      })),
    },
  };
}

const sent: string[] = [];
const paused = vi.fn();
const heard = (e: ViewerControl) =>
  sent.push(e.kind === 'steer' ? `steer ${e.across} ${e.forwards}` : `${e.kind} ${e.button}`);

function Player({
  p,
  playing = true,
  away = false,
  at = scene,
}: {
  p: Production;
  at?: typeof scene;
  playing?: boolean;
  away?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={host}>
        <canvas data-testid="picture" tabIndex={0} />
      </div>
      <SceneKeyButtons
        host={host}
        production={p}
        scene={at}
        playing={playing}
        away={away}
        onControl={heard}
        onPause={paused}
      />
    </>
  );
}
const picture = () => screen.getByTestId('picture');
const all = [on('steerWithJoystick'), press('button1', 'Jump'), press('button2')];

/** A gamepad the test can press, and the frames it's looked at in. */
let pads: (Gamepad | null)[] = [];
let frames: FrameRequestCallback[] = [];
const pad = (axes: number[], ...down: number[]) =>
  ({
    index: 0,
    connected: true,
    mapping: 'standard',
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
  }) as unknown as Gamepad;
const tell = (type: string, gamepad: Gamepad) =>
  act(() => void window.dispatchEvent(Object.assign(new Event(type), { gamepad })));
const frame = (next: Gamepad) => {
  pads = [next];
  act(() => frames.splice(0).forEach((f) => f(0)));
};

describe('the joystick and its buttons, joined to a film (spec 22, 5.2)', () => {
  beforeEach(() => {
    sent.length = 0;
    paused.mockClear();
    pads = [];
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'getGamepads');
  });

  it('works them with arrow buttons and the buttons, which have the maker’s words', async () => {
    render(<Player p={film(...all)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show buttons' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use arrow buttons instead' }));
    const up = screen.getByRole('button', { name: 'Up arrow' });
    fireEvent.pointerDown(up, { button: 0 });
    fireEvent.pointerUp(up);
    const jump = screen.getByRole('button', { name: 'Jump' });
    fireEvent.pointerDown(jump, { button: 0 });
    fireEvent.pointerUp(jump);
    expect(sent).toEqual(['steer 0 1', 'steer 0 0', 'button 1', 'buttonRelease 1']);
    expect(screen.getByRole('button', { name: 'Button 2' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Use the joystick' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hide buttons' }));
  });

  it('works them from a keyboard with the row hidden, and lets go when the film pauses', () => {
    const { rerender } = render(<Player p={film(...all)} />);
    fireEvent.keyDown(picture(), { key: 'w' });
    fireEvent.keyDown(picture(), { key: ' ' });
    fireEvent.keyDown(picture(), { key: '1' });
    fireEvent.keyUp(picture(), { key: ' ' });
    // 1 still has it down.
    expect(sent).toEqual(['steer 0 1', 'button 1']);
    rerender(<Player p={film(...all)} playing={false} />);
    expect(sent.slice(2)).toEqual(['steer 0 0', 'buttonRelease 1']);
    fireEvent.keyDown(picture(), { key: 'w' });
    expect(sent).toHaveLength(4);
  });

  it('lets go of a keyboard’s keys as the browser’s menu opens, and of nothing else (S1)', async () => {
    // While that menu is open, the page isn't told that a key was let go.
    render(<Player p={film(...all)} />);
    pads = [pad([0, 0], 1)];
    tell('gamepadconnected', pads[0]!);
    fireEvent.keyDown(picture(), { key: 'w' });
    fireEvent.keyDown(picture(), { key: ' ' });
    expect(sent).toEqual(['button 2', 'steer 0 1', 'button 1']);
    // The joystick and the on-screen buttons take the press themselves, so no menu opens.
    const taken = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    taken.preventDefault();
    act(() => void window.dispatchEvent(taken));
    expect(sent).toHaveLength(3);
    fireEvent.contextMenu(picture());
    expect(sent.slice(3)).toEqual(['steer 0 0', 'buttonRelease 1']);
    // Still held once the menu has gone, it repeats, and steers again.
    fireEvent.keyDown(picture(), { key: 'w', repeat: true });
    await vi.waitFor(() => expect(sent.slice(5)).toEqual(['steer 0 1']));
  });

  it('carries a push on into the next scene that has a joystick, and only there', async () => {
    // A push is sent at most 10 times a second.
    const apart = async () => {
      await act(() => new Promise((done) => setTimeout(done, 120)));
      sent.length = 0;
    };
    const p = twoScenes(all, [on('steerWithJoystick')]);
    const { rerender, container } = render(<Player p={p} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show buttons' }));
    const stick = () => container.querySelector('.ss-joystick')!;
    fireEvent.pointerDown(stick(), { button: 0, pointerId: 7, clientX: 0, clientY: -90 });
    fireEvent.keyDown(picture(), { key: '1' });
    expect(sent).toEqual(['steer 0 1', 'button 1']);
    // The finger stays where it is, so nothing more would come from it. A button is let go.
    rerender(<Player p={p} at={second} />);
    expect(sent.slice(2)).toEqual(['buttonRelease 1']);
    fireEvent.pointerUp(stick(), { pointerId: 7 });
    expect(sent.slice(3)).toEqual(['steer 0 0']);
    // From the keyboard too, and let go there.
    await apart();
    fireEvent.keyDown(picture(), { key: 'w' });
    rerender(<Player p={p} at={scene} />);
    fireEvent.keyUp(picture(), { key: 'w' });
    expect(sent).toEqual(['steer 0 1', 'steer 0 0']);

    const none = twoScenes(all, []);
    await apart();
    rerender(<Player p={none} />);
    fireEvent.pointerDown(stick(), { button: 0, pointerId: 8, clientX: 0, clientY: -90 });
    rerender(<Player p={none} at={second} />);
    expect(sent).toEqual(['steer 0 1', 'steer 0 0']);
    await apart();
    rerender(<Player p={none} />);
    fireEvent.keyDown(picture(), { key: 'w' });
    rerender(<Player p={none} at={second} />);
    expect(sent).toEqual(['steer 0 1', 'steer 0 0']);
    rerender(<Player p={none} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide buttons' }));
  });

  it('keeps a held button down in the next scene that has it, and lets go of one it hasn’t', () => {
    // Said to be let go, it would run an event there for letting go, though nobody had.
    const p = twoScenes([press('button1'), press('button2')], [press('button1')]);
    const { rerender } = render(<Player p={p} />);
    pads = [pad([0, 0], 1)];
    tell('gamepadconnected', pads[0]!);
    fireEvent.keyDown(picture(), { key: '1' });
    expect(sent).toEqual(['button 2', 'button 1']);
    rerender(<Player p={p} at={second} />);
    expect(sent.slice(2)).toEqual(['buttonRelease 2']);
    fireEvent.keyUp(picture(), { key: '1' });
    expect(sent.slice(3)).toEqual(['buttonRelease 1']);
  });

  it('leaves an event its own key, and does nothing for a control the scene hasn’t', () => {
    const w = on(
      'keyPress',
      {},
      {
        keys: {
          id: id(),
          kind: 'arrayOf',
          of: { kind: 'story', name: 'Key' },
          items: [named('Key', 'w')],
        },
      },
    );
    render(<Player p={film(on('steerWithJoystick'), w)} />);
    for (const key of ['w', 'd', ' ']) fireEvent.keyDown(picture(), { key });
    expect(sent).toEqual([]);
    fireEvent.keyDown(picture(), { key: 'ArrowRight' });
    expect(sent).toEqual(['steer 1 0']);
  });

  it('works them from a gamepad, says when it’s ready, and pauses the film if it goes', () => {
    const p = film(...all);
    const { rerender } = render(<Player p={p} />);
    pads = [pad([0, 0])];
    tell('gamepadconnected', pads[0]!);
    expect(screen.getByText('Gamepad ready.')).toBeTruthy();
    frame(pad([1, 0], 0));
    expect(sent).toEqual(['steer 1 0', 'button 1']);
    // A question holds the film: nothing stays down, and nothing more is heard.
    rerender(<Player p={p} away />);
    expect(sent.slice(2)).toEqual(['steer 0 0', 'buttonRelease 1']);
    frame(pad([1, 0], 0));
    expect(sent).toHaveLength(4);

    rerender(<Player p={p} />);
    tell('gamepaddisconnected', pads[0]!);
    expect(paused).toHaveBeenCalledTimes(1);
    rerender(<Player p={p} playing={false} />);
    const lost = 'The gamepad has disconnected, so the film is paused.';
    expect(screen.getByText(lost)).toBeTruthy();
    rerender(<Player p={p} />);
    expect(screen.queryByText(lost)).toBeNull();
  });

  it('says so of a gamepad that can’t work here, until it goes', async () => {
    const p = twoScenes(all, []);
    const { rerender } = render(<Player p={p} />);
    const other = Object.assign(pad([0, 0], 0), { mapping: '' });
    pads = [other];
    tell('gamepadconnected', other);
    const wont = /^This gamepad won’t work here\./;
    const said = () => screen.getByText(wont).textContent;
    expect(screen.getByText(wont).getAttribute('role')).toBe('status');
    // What it says to use is what's there: the row is hidden at first.
    expect(said()).toMatch(/Choose Show buttons, and use those instead\.$/);
    await userEvent.click(screen.getByRole('button', { name: 'Show buttons' }));
    expect(said()).toMatch(/Use the joystick on the screen instead\.$/);
    await userEvent.click(screen.getByRole('button', { name: 'Use arrow buttons instead' }));
    expect(said()).toMatch(/Use the buttons on the screen instead\.$/);
    await userEvent.click(screen.getByRole('button', { name: 'Use the joystick' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hide buttons' }));
    expect(sent).toEqual([]);
    // A scene with nothing for a gamepad says nothing of one.
    rerender(<Player p={p} at={second} />);
    expect(screen.queryByText(wont)).toBeNull();
    rerender(<Player p={p} />);
    expect(screen.queryByText(wont)).toBeTruthy();
    pads = [];
    tell('gamepaddisconnected', other);
    expect(screen.queryByText(wont)).toBeNull();
  });
});
