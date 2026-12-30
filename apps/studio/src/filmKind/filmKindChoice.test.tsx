import { nodeId, type ListenerDecl, type Statement } from '@storystage/ast';
import { exampleProduction, type Production } from '@storystage/production';
import { render, screen, waitFor, within } from '@testing-library/react';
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
/**
 * The example with a click in scene 1. 'choice': it goes to scene 3. 'skip': it goes to scene 2, and
 * scene 1's own script goes straight to scene 3.
 */
function clicked(kind?: 'choice' | 'skip'): Production {
  const skip = kind === 'skip';
  const first = base.scenes.find((s) => s.id === order[0])!.method;
  return {
    ...base,
    manifest: { ...base.manifest, filmKind: 'interactive' },
    program: {
      ...base.program,
      types: base.program.types.map((t) =>
        t.methods.some((m) => m.id === first)
          ? {
              ...t,
              methods: t.methods.map((m) =>
                m.id === first && skip ? { ...m, body: [jump('kindskip', order[2]!)] } : m,
              ),
              listeners: [click(...(kind ? [jump('kindjump', order[skip ? 1 : 2]!)] : []))],
            }
          : t,
      ),
    },
  };
}

/** The example, linear, with a question to the viewer at the end of scene 1. */
function asking(): Production {
  const first = base.scenes.find((s) => s.id === order[0])!.method;
  const ask: Statement = {
    id: nodeId('kindwait'),
    kind: 'if',
    condition: {
      id: nodeId('kindask'),
      kind: 'functionCall',
      target: { id: nodeId('kindaskon'), kind: 'this' },
      callee: { kind: 'story', name: 'getBooleanFromUser' },
      args: { message: { id: nodeId('kindmsg'), kind: 'text', value: 'Open the box?' } },
      details: {},
    },
    then: [],
    else: [],
  };
  const types = base.program.types.map((t) => ({
    ...t,
    methods: t.methods.map((m) => (m.id === first ? { ...m, body: [...m.body, ask] } : m)),
  }));
  return { ...base, program: { ...base.program, types } };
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
const choice = () => screen.getByRole('radiogroup', { name: 'Kind of production' });
/** The line beside the choice, read out as it changes; the studio's one status is its save's. */
const said = () => document.querySelector('.fk-choice [aria-live="polite"]')?.textContent;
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
    expect(
      screen.getByText(
        /^It waits for the viewer to click something, press a key or move something, as in a choose-your-path/,
      ),
    ).toBeTruthy();
    await user.click(side('Linear'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(side('Linear').checked).toBe(true);
    // It has a click event, so what becomes of it is said, once.
    expect(said()).toBe(
      'This film is linear now. Its click and key blocks are kept, but they do nothing.',
    );
    expect(steps).toEqual(['Make the film linear']);
  });

  it('sets the Arc to Free with Interactive, in the same step, and leaves it with Linear', async () => {
    const user = userEvent.setup();
    expect(base.storyboard.arc.template).toBe('threePart');
    const films: Production[] = [base];
    const now = () => films.at(-1)!;
    const Watched = () => {
      const [p, setP] = useState(base);
      return (
        <FilmKindChoice
          production={p}
          onChange={(label, next) => {
            steps.push(label);
            films.push(next);
            setP(next);
          }}
        />
      );
    };
    render(<Watched />);
    await user.click(side('Interactive'));
    expect(now().storyboard.arc).toEqual({ template: 'free', parts: [] });
    expect(now().storyboard.cards.map((c) => c.arcPart)).toEqual([null, null, null]);
    expect(steps).toEqual(['Make the film interactive']);
    expect(said()).toMatch(/The Arc is Free now\. You can choose another Arc\.$/);
    // Back to linear: the arc it had, with each scene in its part.
    await user.click(side('Linear'));
    expect(now().storyboard).toEqual(base.storyboard);
  });

  it('loses no scene’s part: Undo and the old Arc both bring them back (D)', async () => {
    const user = userEvent.setup();
    render(<App start={base} />);
    const arc = () => screen.getByRole('button', { name: /Arc$/ });
    const part = () => screen.getByRole('button', { name: /Part of the arc$/ });
    expect(arc().textContent).toContain('3-part');
    expect(part().textContent).toContain('Beginning');
    await user.click(side('Interactive'));
    expect(arc().textContent).toContain('Free');
    // One step brings back the kind, the arc and the part.
    await user.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(side('Linear').checked).toBe(true);
    expect(arc().textContent).toContain('3-part');
    expect(part().textContent).toContain('Beginning');
    // Another arc can be chosen, and the old one has its parts.
    await user.click(side('Interactive'));
    await user.click(arc());
    await user.click(screen.getByRole('option', { name: '3-part' }));
    expect(side('Interactive').checked).toBe(true);
    expect(part().textContent).toContain('Beginning');
  });

  it('leaves the Arc of a film that is interactive already, and says nothing if it’s Free', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App start={clicked()} />);
    expect(screen.getByRole('button', { name: /Arc$/ }).textContent).toContain('3-part');
    unmount();
    const free = {
      ...base,
      storyboard: { ...base.storyboard, arc: { template: 'free', parts: [] } },
    };
    render(<Harness start={free as Production} />);
    await user.click(side('Interactive'));
    expect(said()).not.toMatch(/Arc/);
  });

  it('says that scenes the viewer chose between may play one after another (D)', async () => {
    const user = userEvent.setup();
    // A click in scene 1 goes to scene 3, which the running order also gets to.
    render(<Harness start={clicked('choice')} />);
    await user.click(side('Linear'));
    expect(said()).toBe(
      'This film is linear now. Its click and key blocks are kept, but they do nothing. If your viewer chose between scenes, those scenes may now play one after another.',
    );
  });

  it('names the scene that would be lost first, and can be kept interactive', async () => {
    const user = userEvent.setup();
    render(<Harness start={clicked('skip')} />);
    await user.click(side('Linear'));
    const asked = await screen.findByRole('dialog', { name: 'Make this film linear?' });
    expect(asked.textContent).toMatch(/may never play: scene 2, \S.*\. ?Your blocks are kept/);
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
    // The keyboard, and the menu's scrolling, go to the first of them.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(now).getByRole('menuitem', { name: 'when the screen is clicked' }),
      ),
    );
    expect(within(now).queryByRole('menuitem', { name: 'Make this film interactive' })).toBeNull();
  });

  it('says so over an event that does nothing, with the switch', async () => {
    const user = userEvent.setup();
    render(<App start={clicked()} />);
    await user.click(side('Linear'));
    await openCode(user);
    await user.click(screen.getByRole('tab', { name: 'when the screen is clicked' }));
    const note = 'Does nothing in a linear film';
    expect(await screen.findByText(note)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Make this film interactive' }));
    expect(screen.queryByText(note)).toBeNull();
  });

  it('says what a question is for, and that nobody can answer it in a linear film', async () => {
    const user = userEvent.setup();
    render(<App start={asking()} />);
    await openCode(user);
    const about =
      'Ask about the story, not the player. Don’t ask for a name, an age or anything private.';
    const nobody = 'Nobody can answer in a linear film, so each answer counts as no, 0 or empty.';
    expect(await screen.findByText(about)).toBeTruthy();
    expect(screen.getByText(nobody)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Make this film interactive' }));
    expect(screen.queryByText(nobody)).toBeNull();
    expect(screen.getByText(about)).toBeTruthy();
  });

  it('says neither of a scene that asks nothing', async () => {
    const user = userEvent.setup();
    render(<App start={clicked()} />);
    await openCode(user);
    await screen.findByRole('tab', { name: 'when the screen is clicked' });
    expect(screen.queryByText(/^Ask about the story/)).toBeNull();
  });
});
