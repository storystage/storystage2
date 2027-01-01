import { nodeId } from '@storystage/ast';
import { exampleProduction, sceneId, withFilmKind, type Production } from '@storystage/production';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { sendFromButton, useViewerKeys } from './viewerKeys.ts';

// A scene that listens for keys hears them straight after Play, without a click on the picture
// first, which could set off its own click block (D's find, 25 Dec 2026).

afterEach(cleanup);

const S1 = sceneId('s1');

function film(event: string, kind: 'linear' | 'interactive' = 'interactive'): Production {
  const p = exampleProduction();
  const listener = {
    id: nodeId('scene1l'),
    kind: 'listener' as const,
    event,
    args: {},
    details: {},
    params: [],
    body: [],
  };
  const types = p.program.types.map((t, i) => (i === 0 ? { ...t, listeners: [listener] } : t));
  return withFilmKind({ ...p, program: { ...p.program, types } }, kind);
}

function Room({ production, playing }: { production: Production; playing: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useViewerKeys({ host, production, scene: S1, playing });
  return (
    <>
      <div ref={host}>
        <canvas aria-label="picture" tabIndex={0} />
      </div>
      <div className="sr-controls">
        <button>Pause</button>
      </div>
      <div className="sr-leave">
        <button>Leave full screen</button>
      </div>
      <button>Elsewhere</button>
      <input aria-label="notes" />
    </>
  );
}

/** The keys the picture hears, as "keydown a". */
function show(production: Production, playing = true) {
  const { rerender } = render(<Room production={production} playing={playing} />);
  const heard: string[] = [];
  const canvas = screen.getByLabelText('picture');
  for (const type of ['keydown', 'keyup'] as const)
    canvas.addEventListener(type, (e) => heard.push(`${type} ${e.key}`));
  return { heard, again: (on: boolean) => rerender(<Room production={production} playing={on} />) };
}

describe('useViewerKeys', () => {
  it('passes letters, numbers and arrows from the play button, or from nothing', () => {
    const { heard } = show(film('keyPress'));
    const pause = screen.getByText('Pause');
    fireEvent.keyDown(pause, { key: 'g' });
    fireEvent.keyUp(pause, { key: 'g' });
    fireEvent.keyDown(document.body, { key: '7' });
    // An arrow would scroll the page too.
    expect(fireEvent.keyDown(document.body, { key: 'ArrowLeft' })).toBe(false);
    expect(heard).toEqual(['keydown g', 'keyup g', 'keydown 7', 'keydown ArrowLeft']);
  });

  it('says which key it is and that it is a repeat, for two held at once', () => {
    show(film('keyPress'));
    const heard: [string, boolean][] = [];
    screen
      .getByLabelText('picture')
      .addEventListener('keydown', (e) => heard.push([e.code, e.repeat]));
    for (const repeat of [false, true])
      fireEvent.keyDown(screen.getByText('Pause'), { key: 'W', code: 'KeyW', repeat });
    expect(heard).toEqual([
      ['KeyW', false],
      ['KeyW', true],
    ]);
  });

  it('lets go once of an on-screen Space that the space bar presses', () => {
    const { heard } = show(film('keyPress'));
    const [picture, pause] = [screen.getByLabelText('picture'), screen.getByText('Pause')];
    fireEvent.keyDown(pause, { key: ' ' });
    sendFromButton(picture, 'keydown', ' ');
    // The button hears the bar let go after the window does, and says so itself.
    fireEvent.keyUp(pause, { key: ' ' });
    sendFromButton(picture, 'keyup', ' ');
    expect(heard).toEqual(['keydown  ', 'keyup  ']);
  });

  it('passes them from the button that leaves a player filling the window', () => {
    const { heard } = show(film('keyPress'));
    fireEvent.keyDown(screen.getByText('Leave full screen'), { key: 'g' });
    fireEvent.keyDown(screen.getByText('Leave full screen'), { key: ' ' });
    expect(heard).toEqual(['keydown g']);
  });

  it('leaves the button its own keys, shortcuts theirs, and typing where it is', () => {
    const { heard } = show(film('keyPress'));
    const pause = screen.getByText('Pause');
    for (const key of [' ', 'Enter', 'Tab', 'Escape']) fireEvent.keyDown(pause, { key });
    fireEvent.keyDown(pause, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(screen.getByText('Elsewhere'), { key: 'g' });
    fireEvent.keyDown(screen.getByLabelText('notes'), { key: 'g' });
    expect(heard).toEqual([]);
  });

  it('hears a key on the picture itself once', () => {
    const { heard } = show(film('keyPress'));
    fireEvent.keyDown(screen.getByLabelText('picture'), { key: 'g' });
    expect(heard).toEqual(['keydown g']);
  });

  it('does nothing in a scene that only waits for clicks, or in a linear film', () => {
    for (const p of [film('clickOnScreen'), film('keyPress', 'linear')]) {
      const { heard } = show(p);
      expect(fireEvent.keyDown(document.body, { key: 'ArrowDown' })).toBe(true);
      expect(heard).toEqual([]);
      cleanup();
    }
  });

  it('while paused, passes only a key let go, so one held then isn’t stuck', () => {
    const { heard, again } = show(film('moveWithArrowKeys'));
    fireEvent.keyDown(document.body, { key: 'ArrowUp' });
    again(false);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    fireEvent.keyUp(document.body, { key: 'ArrowDown' });
    fireEvent.keyUp(document.body, { key: 'ArrowUp' });
    expect(heard).toEqual(['keydown ArrowUp', 'keyup ArrowUp']);
  });

  it('lets go of every key when the window loses the focus, as nothing says so later (S1)', () => {
    const { heard } = show(film('keyPress'));
    const pause = screen.getByText('Pause');
    fireEvent.keyDown(pause, { key: 'g' });
    fireEvent.keyDown(pause, { key: 'ArrowUp' });
    // Another button losing it is no reason to: the key is still heard.
    fireEvent.blur(pause);
    expect(heard).toEqual(['keydown g', 'keydown ArrowUp']);
    fireEvent.blur(window);
    expect(heard.slice(2)).toEqual(['keyup g', 'keyup ArrowUp']);
    // Let go in the other window or back in this one, it's been said.
    fireEvent.keyUp(pause, { key: 'g' });
    fireEvent.blur(window);
    expect(heard).toHaveLength(4);
  });

  it('keeps a key down when only the picture loses the focus, as an on-screen key takes it', () => {
    const { heard } = show(film('keyPress'));
    const picture = screen.getByLabelText('picture');
    // Space and Enter are never passed on, but one the picture heard is let go wherever that is (S2).
    for (const key of ['g', ' ']) fireEvent.keyDown(picture, { key });
    fireEvent.blur(picture);
    expect(heard).toEqual(['keydown g', 'keydown  ']);
    for (const key of ['g', ' ']) fireEvent.keyUp(screen.getByText('Pause'), { key });
    fireEvent.blur(window);
    expect(heard.slice(2)).toEqual(['keyup g', 'keyup  ']);
  });

  it('lets go only a key the picture heard pressed, wherever it’s let go (S5)', () => {
    const { heard } = show(film('keyPress'));
    const picture = screen.getByLabelText('picture');
    const notes = screen.getByLabelText('notes');
    // Never pressed for the picture: a scene that waits would count it as the viewer's doing.
    fireEvent.keyDown(notes, { key: 'x' });
    fireEvent.keyUp(document.body, { key: 'x' });
    expect(heard).toEqual([]);
    // Pressed on the picture or passed to it, then let go once the focus has moved.
    fireEvent.keyDown(picture, { key: 'g' });
    fireEvent.keyUp(screen.getByText('Pause'), { key: 'g' });
    fireEvent.keyDown(document.body, { key: 'h' });
    fireEvent.keyUp(notes, { key: 'H', shiftKey: true });
    expect(heard).toEqual(['keydown g', 'keyup g', 'keydown h', 'keyup H']);
    // Let go on the picture itself, it's heard once.
    fireEvent.keyDown(picture, { key: 'j' });
    fireEvent.keyUp(picture, { key: 'j' });
    expect(heard.slice(4)).toEqual(['keydown j', 'keyup j']);
  });
});
