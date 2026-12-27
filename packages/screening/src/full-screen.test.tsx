import type { Timeline } from '@storystage/playback';
import { exampleProduction } from '@storystage/production';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DROPPED_WITHIN_MS, NO_ANSWER_MS, SMALL_WITHIN_MS } from './full-screen.ts';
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
const press = async () => {
  // The pretend clock would stop userEvent, which waits between its steps.
  if (vi.isFakeTimers()) fireEvent.click(fullScreenButton());
  else await userEvent.click(fullScreenButton());
  await later(0);
};
const filled = () => player().hasAttribute('data-filled');

/** What the browser says is full screen, told as a browser tells it. */
let real: Element | null = null;
const untold = (el: Element | null) => void (real = el);
const becomes = (el: Element | null) => {
  untold(el);
  document.dispatchEvent(new Event('fullscreenchange'));
};
const gives = (request: (this: HTMLElement) => Promise<void>) =>
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
    configurable: true,
    value: request,
  });
/** The window's size, and the screen's, which jsdom gives as nothing. */
const windowIs = (width: number, height: number) => {
  Object.defineProperty(window, 'outerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'outerHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
};
const screenIs = (width: number, height: number) => {
  Object.defineProperty(window.screen, 'width', { configurable: true, value: width });
  Object.defineProperty(window.screen, 'height', { configurable: true, value: height });
};
const later = (ms: number) =>
  act(async () => {
    if (vi.isFakeTimers())
      for (let left = ms; left >= 0; left -= FRAME_MS) {
        await passes(Math.min(left, FRAME_MS));
        draws();
      }
    else await new Promise<void>((done) => setTimeout(done, ms));
  });
/** The page is held up, as when a stage starts on a slow device: timers run late, nothing is drawn. */
const heldUp = (ms: number) => act(() => passes(ms));

/** For what takes seconds: they pass at once, with what's drawn drawn by `later`. */
const pretendClock = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const view = document.defaultView!;
  vi.spyOn(view, 'requestAnimationFrame').mockImplementation((draw) => {
    drawing.set(++asked, draw);
    return asked;
  });
  vi.spyOn(view, 'cancelAnimationFrame').mockImplementation((id) => void drawing.delete(id));
};
const FRAME_MS = 20;
const drawing = new Map<number, FrameRequestCallback>();
let asked = 0;
let now = 0;
const passes = async (ms: number) => {
  now += ms;
  await vi.advanceTimersByTimeAsync(ms);
};
const draws = () => {
  const due = [...drawing.values()];
  drawing.clear();
  for (const draw of due) draw(now);
};

beforeEach(() => {
  real = null;
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => real });
});
afterEach(() => {
  drawing.clear();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
  Reflect.deleteProperty(document, 'fullscreenElement');
  for (const side of ['width', 'height']) Reflect.deleteProperty(window.screen, side);
  windowIs(1024, 768);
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

  it('fills the window when a slow device takes its time to drop the request', async () => {
    pretendClock();
    screenIs(1920, 1080);
    for (const wait of [DROPPED_WITHIN_MS + 200, SMALL_WITHIN_MS - 200]) {
      gives(function () {
        becomes(this);
        return Promise.resolve();
      });
      const { unmount } = film();
      await press();
      await later(wait);
      expect(filled()).toBe(false);
      act(() => becomes(null));
      expect(filled()).toBe(true);
      unmount();
      await later(20);
    }
  });

  it('fills the window when a slow device drops the request without a word', async () => {
    pretendClock();
    screenIs(1920, 1080);
    gives(function () {
      becomes(this);
      return Promise.resolve();
    });
    film();
    await press();
    await later(DROPPED_WITHIN_MS + 200);
    real = null;
    await later(SMALL_WITHIN_MS - DROPPED_WITHIN_MS);
    expect(filled()).toBe(true);
  });

  it('fills the window when the page is held up as the request is dropped', async () => {
    pretendClock();
    screenIs(1920, 1080);
    gives(function () {
      becomes(this);
      return Promise.resolve();
    });
    film();
    await press();
    await later(DROPPED_WITHIN_MS + 100);
    // Timers go off first after a wait; only then does the page hear that full screen has gone.
    await heldUp(SMALL_WITHIN_MS);
    act(() => becomes(null));
    expect(filled()).toBe(true);
    expect(leaveButton()).not.toBeNull();
  });

  it('stops looking in the end where the window never covers the screen', async () => {
    pretendClock();
    screenIs(1920, 1080);
    gives(function () {
      becomes(this);
      return Promise.resolve();
    });
    film();
    await press();
    await later(SMALL_WITHIN_MS + 200);
    act(() => becomes(null));
    await later(SMALL_WITHIN_MS);
    expect(filled()).toBe(false);
    expect(drawing.size).toBe(0);
  });

  it('goes back to the page for a viewer who soon leaves real full screen', async () => {
    pretendClock();
    screenIs(1920, 1080);
    // The window takes the whole screen before the browser says so, or well after it.
    for (const wait of [0, DROPPED_WITHIN_MS + 200]) {
      windowIs(1200, 800);
      gives(async function () {
        if (wait === 0) windowIs(1920, 1080);
        becomes(this);
        await Promise.resolve();
      });
      const { unmount } = film();
      await press();
      await later(DROPPED_WITHIN_MS + 200);
      windowIs(1920, 1080);
      await later(50);
      windowIs(1200, 800);
      act(() => becomes(null));
      await later(SMALL_WITHIN_MS);
      expect(filled()).toBe(false);
      unmount();
    }
  });

  it('fills the window when the request is refused, thrown out or never answered', async () => {
    pretendClock();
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

  it('turns down real full screen that comes after it stopped waiting', async () => {
    pretendClock();
    const exit = vi.fn(async () => becomes(null));
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });
    let answer = () => undefined as void;
    gives(function () {
      return new Promise((done) => {
        answer = () => {
          becomes(this);
          done();
        };
      });
    });
    film();
    for (const leftFirst of [false, true]) {
      await press();
      await later(NO_ANSWER_MS + 100);
      expect(filled()).toBe(true);
      if (leftFirst) fireEvent.click(leaveButton()!);
      await act(async () => answer());
      // One thing to leave, not a filled window under a full screen; and none if it's been left.
      expect(real).toBeNull();
      expect(filled()).toBe(!leftFirst);
      if (!leftFirst) fireEvent.click(leaveButton()!);
      await later(20);
    }
    expect(exit).toHaveBeenCalledTimes(2);
    // Asked again, full screen that comes in time is let be.
    await press();
    await act(async () => answer());
    await later(20);
    expect(exit).toHaveBeenCalledTimes(2);
    expect(real).toBe(player());
    Reflect.deleteProperty(document, 'exitFullscreen');
  });

  it('keeps real full screen given at the last moment, before the page is told', async () => {
    pretendClock();
    const exit = vi.fn(async () => undefined);
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });
    gives(function () {
      setTimeout(() => untold(this), NO_ANSWER_MS - 100);
      setTimeout(() => becomes(this), NO_ANSWER_MS + 100);
      return new Promise(() => undefined);
    });
    film();
    await press();
    await later(NO_ANSWER_MS + DROPPED_WITHIN_MS + 300);
    expect(exit).not.toHaveBeenCalled();
    expect(filled()).toBe(false);
    Reflect.deleteProperty(document, 'exitFullscreen');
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
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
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

  it('stays filled when a page slow to go back does so after it fills again', async () => {
    const pushed = vi.spyOn(window.history, 'pushState');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const wentBack = () => act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    film();
    await press();
    await userEvent.click(leaveButton()!);
    await press();
    // The step back from the first time hasn't happened yet, so there's no new entry to lose to it.
    expect(filled()).toBe(true);
    expect(pushed).toHaveBeenCalledTimes(1);
    // Left and filled again before it: still one step back.
    await userEvent.click(leaveButton()!);
    expect(back).toHaveBeenCalledTimes(1);
    await press();
    wentBack();
    await later(10);
    expect(filled()).toBe(true);
    expect(pushed).toHaveBeenCalledTimes(2);
    // Now Back is the viewer's.
    wentBack();
    expect(filled()).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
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
