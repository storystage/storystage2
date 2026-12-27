import type { Timeline } from '@storystage/playback';
import { exampleProduction } from '@storystage/production';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DROPPED_WITHIN_MS, NO_ANSWER_MS } from './full-screen.ts';
import { RoughCut } from './RoughCut.tsx';

// Real full screen where it's given; the app's own window where it isn't (the owner's report of the
// Google Play version, whose web view accepts the request and then drops it).

const timeline: Timeline = {
  scenes: [],
  blocks: [],
  lines: [],
  length: 0,
  end: { kind: 'ended' },
  missing: [],
};

/** The studio round the player: something beside it at each level, and an announcer. */
function film() {
  return render(
    <div>
      <nav data-testid="tabs">
        <button>Script</button>
      </nav>
      <p data-testid="announcer" data-live-announcer="true" />
      <main>
        <RoughCut
          production={exampleProduction()}
          timeline={timeline}
          time={0}
          playing={false}
          onPlayPause={vi.fn()}
          onSeek={vi.fn()}
          player={<canvas aria-label="Stage" />}
          captions={[]}
          error={null}
          onOpenProductionStage={vi.fn()}
          onStep={vi.fn()}
        />
        <aside data-testid="compare" />
      </main>
    </div>,
  );
}

const player = () => screen.getByRole('region', { name: 'The film', hidden: true });
const fullScreenButton = () => screen.getByText('Full screen').closest('button')!;
const leaveButton = () => screen.queryByRole('button', { name: 'Leave full screen' });
const press = () => userEvent.click(fullScreenButton());
const filled = () => player().hasAttribute('data-filled');

/** What the browser says is full screen, told as a browser tells it. */
let real: Element | null = null;
const becomes = (el: Element | null) => {
  real = el;
  document.dispatchEvent(new Event('fullscreenchange'));
};
const gives = (request: (this: HTMLElement) => Promise<void>) =>
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
    configurable: true,
    value: request,
  });
const later = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

beforeEach(() => {
  real = null;
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => real });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
  Reflect.deleteProperty(document, 'fullscreenElement');
  vi.restoreAllMocks();
});

describe('Full screen', () => {
  it('changes nothing where the browser gives real full screen', async () => {
    gives(function () {
      becomes(this);
      return Promise.resolve();
    });
    film();
    await press();
    await later(DROPPED_WITHIN_MS + 100);
    expect(filled()).toBe(false);
    expect(leaveButton()).toBeNull();
    // Left later, by Escape: back to the page, not to a filled window.
    act(() => becomes(null));
    await later(50);
    expect(filled()).toBe(false);
  });

  it('fills the window when the request is accepted and then dropped', async () => {
    gives(function () {
      setTimeout(() => becomes(this), 10);
      setTimeout(() => becomes(null), 40);
      return new Promise((done) => setTimeout(done, 20));
    });
    film();
    await press();
    await later(120);
    expect(filled()).toBe(true);
    expect(document.activeElement).toBe(leaveButton());
  });

  it('fills the window when the request is accepted and nothing comes of it', async () => {
    gives(() => Promise.resolve());
    film();
    await press();
    await later(20);
    expect(filled()).toBe(true);
  });

  it('fills the window when the request is dropped without a word', async () => {
    gives(function () {
      becomes(this);
      return Promise.resolve();
    });
    film();
    await press();
    real = null;
    expect(filled()).toBe(false);
    await later(DROPPED_WITHIN_MS + 100);
    expect(filled()).toBe(true);
  });

  it('fills the window when the request is refused, thrown out or never answered', async () => {
    for (const [request, wait] of [
      [() => Promise.reject(new TypeError('no')), 20],
      [
        () => {
          throw new TypeError('no');
        },
        20,
      ],
      [() => new Promise<void>(() => undefined), NO_ANSWER_MS + 100],
    ] as const) {
      gives(request);
      const { unmount } = film();
      await press();
      await later(wait);
      expect(filled()).toBe(true);
      unmount();
      await later(20);
    }
  });

  it("fills the window at once where there's no full screen to ask for", async () => {
    film();
    await press();
    expect(filled()).toBe(true);
  });

  it('puts everything but the player out of reach, and back again', async () => {
    film();
    screen.getByTestId('compare').setAttribute('inert', '');
    await press();
    const controls = document.querySelector('.sr-controls')!;
    expect(controls.hasAttribute('inert')).toBe(true);
    expect(screen.getByTestId('tabs').hasAttribute('inert')).toBe(true);
    // A screen reader's announcer still speaks.
    expect(screen.getByTestId('announcer').hasAttribute('inert')).toBe(false);
    expect(player().closest('[inert]')).toBeNull();
    // Something that comes up beside the player while it's filled is out of reach too.
    const note = document.createElement('div');
    controls.parentElement!.append(note);
    await later(10);
    expect(note.hasAttribute('inert')).toBe(true);

    await userEvent.click(leaveButton()!);
    expect(filled()).toBe(false);
    expect(controls.hasAttribute('inert')).toBe(false);
    expect(note.hasAttribute('inert')).toBe(false);
    expect(screen.getByTestId('tabs').hasAttribute('inert')).toBe(false);
    // What was already out of reach stays so.
    expect(screen.getByTestId('compare').hasAttribute('inert')).toBe(true);
    note.remove();
  });

  it('is left by the button, Escape or Back, and gives the focus back each time', async () => {
    const pushed = vi.spyOn(window.history, 'pushState');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    film();
    const leaving = [
      async () => userEvent.click(leaveButton()!),
      async () => void fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
      // Android's Back goes back in the page's history, if there is any.
      async () => void act(() => void window.dispatchEvent(new PopStateEvent('popstate'))),
    ];
    for (const [i, leave] of leaving.entries()) {
      await press();
      expect(pushed).toHaveBeenCalledTimes(i + 1);
      expect(filled()).toBe(true);
      expect(document.activeElement).toBe(leaveButton());
      await leave();
      expect(filled()).toBe(false);
      expect(leaveButton()).toBeNull();
      expect(document.activeElement).toBe(fullScreenButton());
    }
    // Back has already taken its own step.
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("isn't a click in the scene when the button is pressed (D's find)", async () => {
    film();
    await press();
    const heard = vi.fn();
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'])
      document.querySelector('canvas')!.addEventListener(type, heard);
    await userEvent.click(leaveButton()!);
    expect(filled()).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });

  it('keeps Escape from the film, and leaves it to a dialog over the player', async () => {
    film();
    await press();
    const heard = vi.fn();
    document.querySelector('canvas')!.addEventListener('keydown', heard);
    const main = document.querySelector('main')!;
    main.setAttribute('aria-hidden', 'true');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(filled()).toBe(true);
    main.removeAttribute('aria-hidden');
    fireEvent.keyDown(document.querySelector('canvas')!, { key: 'Escape' });
    expect(filled()).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });

  it('puts the page back if the player goes away', async () => {
    const { rerender } = film();
    await press();
    const body = document.body.innerHTML;
    expect(body).toContain('inert');
    rerender(<div />);
    expect(document.body.innerHTML).not.toContain('inert');
  });
});
