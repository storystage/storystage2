import { nodeId, type ListenerDecl, type Statement } from '@storystage/ast';
import { exampleProduction, type Production } from '@storystage/production';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.tsx';
import { FilmKindChoice } from './FilmKindChoice.tsx';

const base = exampleProduction();
const order = base.manifest.runningOrder.map((r) => r.scene);
const jump = (id: string, scene: string): Statement => ({
  id: nodeId(id),
  kind: 'call',
  target: { id: nodeId(`${id}on`), kind: 'this' },
  callee: { kind: 'story', name: 'goToScene' },
  args: { scene: { id: nodeId(`${id}to`), kind: 'text', value: scene } },
  details: {},
});
const click = (...body: Statement[]): ListenerDecl => ({
  id: nodeId('kindclick'),
  kind: 'listener',
  event: 'clickOnScreen',
  args: {},
  details: {},
  params: [],
  body,
});
/** The example with a click in scene 1; `skip` has scene 1's own script go straight to scene 3. */
function clicked(skip = false): Production {
  const first = base.scenes.find((s) => s.id === order[0])!.method;
  return {
    ...base,
    program: {
      ...base.program,
      types: base.program.types.map((t) =>
        t.methods.some((m) => m.id === first)
          ? {
              ...t,
              methods: t.methods.map((m) =>
                m.id === first && skip ? { ...m, body: [jump('kindskip', order[2]!)] } : m,
              ),
              listeners: [click(...(skip ? [jump('kindjump', order[1]!)] : []))],
            }
          : t,
      ),
    },
  };
}

const steps: string[] = [];
function Harness({ start }: { start: Production }) {
  const [p, setP] = useState(start);
  return (
    <FilmKindChoice
      production={p}
      onChange={(label, next) => {
        steps.push(label);
        setP(next);
      }}
    />
  );
}
const choice = () => screen.getByRole('radiogroup', { name: 'Film' });
const side = (name: string) => within(choice()).getByRole<HTMLInputElement>('radio', { name });

beforeEach(() => {
  steps.length = 0;
  window.localStorage.clear();
});

describe('the choice of film (10.12)', () => {
  it('says which it is, and switches in one step where no scene is lost', async () => {
    const user = userEvent.setup();
    render(<Harness start={clicked()} />);
    expect(side('Interactive').checked).toBe(true);
    expect(screen.getByText('Waits for its viewer to click or press a key.')).toBeTruthy();
    await user.click(side('Linear'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(side('Linear').checked).toBe(true);
    expect(screen.getByText('Plays straight through.')).toBeTruthy();
    expect(steps).toEqual(['Make the film linear']);
  });

  it('names the scene that would be lost first, and can be kept interactive', async () => {
    const user = userEvent.setup();
    render(<Harness start={clicked(true)} />);
    await user.click(side('Linear'));
    const asked = await screen.findByRole('dialog', { name: 'Make this film linear?' });
    expect(asked.textContent).toContain('scene 2');
    await user.click(within(asked).getByRole('button', { name: 'Keep it interactive' }));
    expect(steps).toEqual([]);
    expect(side('Interactive').checked).toBe(true);
    await user.click(side('Linear'));
    await user.click(await screen.findByRole('button', { name: 'Make it linear' }));
    expect(steps).toEqual(['Make the film linear']);
    expect(side('Linear').checked).toBe(true);
  });
});

describe('the code in a linear film', () => {
  const openCode = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('tab', { name: 'Production stage' }));
    return screen.findByRole('button', { name: /^New/ });
  };

  it('offers a switch where click and key events would be, then the events', async () => {
    const user = userEvent.setup();
    render(<App start={base} />);
    await user.click(await openCode(user));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'when the screen is clicked' })).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: /^every/ })).toBeTruthy();
    await user.click(within(menu).getByRole('menuitem', { name: 'Make this film interactive' }));
    // The menu is still open, and has them.
    const now = screen.getByRole('menu');
    expect(within(now).getByRole('menuitem', { name: 'when the screen is clicked' })).toBeTruthy();
    expect(within(now).queryByRole('menuitem', { name: 'Make this film interactive' })).toBeNull();
  });

  it('says so over an event that does nothing, with the switch', async () => {
    const user = userEvent.setup();
    render(<App start={clicked()} />);
    await user.click(side('Linear'));
    await openCode(user);
    await user.click(screen.getByRole('tab', { name: 'when the screen is clicked' }));
    const note = 'Clicks and key presses do nothing in a linear film. These blocks are kept.';
    expect(await screen.findByText(note)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Make this film interactive' }));
    expect(screen.queryByText(note)).toBeNull();
  });
});
