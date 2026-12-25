import type { MeasuredBlock } from '@storystage/playback';
import { exampleProduction, type FrameId, type Production } from '@storystage/production';
import { micros } from '@storystage/story-api';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SceneLength } from './SceneLength.tsx';
import { NO_LENGTHS, withLength } from './sceneLengths.ts';

// The figures and the button, in D's words (10.11; decision 0097).

const base = exampleProduction();
const scene = base.manifest.runningOrder[1]!.scene;

const film = (...seconds: readonly number[]): Production => ({
  ...base,
  frames: [
    ...base.frames.filter((f) => f.scene !== scene),
    ...seconds.map((lengthSeconds, order) => ({
      ...base.frames[0]!,
      id: `t${order}` as FrameId,
      scene,
      order,
      lengthSeconds,
      links: [],
    })),
  ],
});

function show(p: Production, own: number | null, waits = false, readOnly = false) {
  const played = {
    film: p,
    scene: { scene, transition: null, start: 0, length: micros(own ?? 0), own: micros(own ?? 0), waits }, // prettier-ignore
    // Its first block starts with it, unless nothing is coded yet.
    blocks: own ? [{ scene, node: 'first', at: 0 } as unknown as MeasuredBlock] : [],
  };
  const lengths = own === null ? NO_LENGTHS : withLength(NO_LENGTHS, played);
  const steps: string[] = [];
  const onAnnounce = vi.fn();
  let latest = p;
  function Holder() {
    const [now, setNow] = useState(p);
    latest = now;
    return (
      <SceneLength
        production={now}
        scene={scene}
        lengths={lengths}
        readOnly={readOnly}
        help="shown"
        onPlan={(label, next) => {
          steps.push(label);
          setNow(next);
        }}
        onAnnounce={onAnnounce}
      />
    );
  }
  const { unmount } = render(<Holder />);
  return { unmount, steps, onAnnounce, film: () => latest };
}
const shown = () => document.querySelector('.len-shown')?.textContent;
const heard = () => document.querySelector('.len-heard')?.textContent;
const button = () => screen.queryByRole('button');

describe('the figures', () => {
  it.each([
    // prettier-ignore
    [[3], null, false, 'Planned 3 s', 'Scene 2: planned 3 seconds.'],
    [[3], 6.2, false, 'Planned 3 s, now 7 s', 'Scene 2: planned 3 seconds, now 7 seconds.'],
    [[3, 4], 7, false, 'Planned 7 s', 'Scene 2: planned 7 seconds.'],
    [[], 7, false, 'Now 7 s', 'Scene 2: now 7 seconds.'],
    [[3], 7, true, 'Planned 3 s, now 7 s+', 'Scene 2: planned 3 seconds, now 7 seconds or more.'],
    // Alike, but it goes on: the plan alone would say that it doesn't.
    [[7], 7, true, 'Planned 7 s, now 7 s+', 'Scene 2: planned 7 seconds, now 7 seconds or more.'],
    // prettier-ignore
    [[30, 30, 20], 95, false, 'Planned 1:20, now 1:35', 'Scene 2: planned 1 minute 20 seconds, now 1 minute 35 seconds.'],
    [[1], 60, false, 'Planned 1 s, now 1:00', 'Scene 2: planned 1 second, now 1 minute.'],
  ] as const)('with frames of %j s and %s s of blocks', (frames, own, waits, sees, hears) => {
    show(film(...frames), own, waits);
    expect(shown()).toBe(sees);
    expect(heard()).toBe(hears);
  });

  it('has nothing to say of a scene with no frames that hasn’t played', () => {
    show(film(), null);
    expect(shown()).toBeUndefined();
    expect(button()).toBeNull();
  });
});

describe('the line under them', () => {
  const line = () => document.querySelector('.len-help')?.textContent;

  it('says what the two words mean while it has both, and else how to see the scene’s length', () => {
    const { unmount } = show(film(3), 7);
    expect(line()).toBe(
      'Planned is the length you set for the frames. Now is how long the scene’s blocks take.',
    );
    unmount();
    // Not played yet, or something has changed since: nothing is broken.
    show(film(3), null);
    expect(line()).toBe('Rehearse the scene to see how long it lasts now.');
  });
});

describe('the button', () => {
  it('makes the plan match as one step, says so, and keeps the keyboard’s place', async () => {
    const at = show(film(3, 3), 9);
    expect(button()!.textContent).toContain('Plan 9 s');
    expect(button()!.getAttribute('aria-label')).toBe(
      'Plan 9 s: change scene 2’s plan to 9 seconds',
    );
    await userEvent.click(button()!);
    expect(at.steps).toEqual(['Change the planned length of scene 2']);
    expect(shown()).toBe('Planned 9 s');
    expect(button()).toBeNull();
    expect(document.activeElement?.textContent).toContain('Planned 9 s');
  });

  it('never offers to take the viewer’s turn out of a scene that waits (S1)', () => {
    // In an exported film the spare time is the pause for the viewer.
    const { unmount } = show(film(10), 1, true);
    expect(shown()).toBe('Planned 10 s, now 1 s+');
    expect(button()).toBeNull();
    unmount();
    // One that doesn't wait has no such pause.
    show(film(10), 1);
    expect(button()!.textContent).toContain('Plan 1 s');
  });

  it('never offers to wipe the plan of a scene that’s only storyboarded (S1)', () => {
    show(film(3, 3, 3), 0);
    expect(shown()).toBe('Planned 9 s');
    expect(button()).toBeNull();
  });

  it('says that the frames changed when more than one did', async () => {
    const said = 'Scene 2’s plan is now 6 seconds. Its frames changed to match.';
    const at = show(film(10, 10, 10), 6);
    await userEvent.click(button()!);
    expect(at.onAnnounce).toHaveBeenCalledWith(said);
    expect(screen.getByText(said)).toBeTruthy();
  });

  it('says nothing more when one frame changed', async () => {
    const at = show(film(3), 6);
    await userEvent.click(button()!);
    expect(at.onAnnounce).not.toHaveBeenCalled();
  });

  it('leaves out the plus of a scene that waits', () => {
    show(film(3), 7, true);
    expect(button()!.textContent).toContain('Plan 7 s');
    expect(button()!.textContent).not.toContain('+');
  });

  it('isn’t there with no frames, nothing to change, or a film that can’t be changed', () => {
    show(film(), 7);
    expect(button()).toBeNull();
    show(film(7), 7);
    expect(button()).toBeNull();
    // Its frames can't be shorter: pressing would do nothing.
    show(film(1, 1, 1), 2);
    expect(button()).toBeNull();
    show(film(3), 7, false, true);
    expect(button()).toBeNull();
  });

  it('asks for another frame where they can’t hold the scene', () => {
    show(film(3), 40);
    expect(button()).toBeNull();
    expect(
      screen.getByText(
        'This scene lasts 40 seconds, but a frame can be 30 at most. Add a frame to plan the rest.',
      ),
    ).toBeTruthy();
  });
});
