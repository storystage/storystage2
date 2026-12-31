/**
 * What the page notices of a film playing. Moving things (spec 23) comes into every film, but does
 * nothing until its program lists something the viewer can move: a click, a scroll and the mouse
 * pointer are as they were.
 */
import {
  micros,
  objectId,
  type SceneSetup,
  type StageEvent,
  type Watch,
} from '@storystage/story-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETUP } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { listenTo } from './index.ts';
import { BabylonStage } from './stage.ts';

const cat = objectId('cat');
const dog = objectId('dog');

/** As much of a canvas as the stage touches, and what it was asked to do. */
class Canvas extends EventTarget {
  width = 640;
  height = 360;
  clientWidth = 640;
  clientHeight = 360;
  tabIndex = 0;
  style = { cursor: '', touchAction: '' };
  asked: string[] = [];
  focus() {
    this.asked.push('focus');
  }
  setPointerCapture() {
    this.asked.push('capture');
  }
}

/** A film playing on a page, and a way to do things to its picture. */
async function onPage(watches: readonly Watch[], setup: SceneSetup = SETUP) {
  const canvas = new Canvas();
  const engine = headlessEngine();
  vi.spyOn(engine, 'getRenderingCanvas').mockReturnValue(canvas as never);
  const stage = new BabylonStage(engine);
  listenTo(canvas as never, stage, engine);
  await stage.load(setup);
  const heard: StageEvent[] = [];
  stage.onEvent((e) => heard.push(e));
  stage.watch(watches);
  stage.seek(micros(0.1));
  /** Whether the page's own answer to it was stopped. */
  const send = (type: string, more: object = {}): boolean => {
    const event = Object.assign(new Event(type, { cancelable: true }), more);
    // The window hears a key let go before the picture does, wherever the focus is by then.
    (type === 'keyup' ? window : canvas).dispatchEvent(event);
    stage.seek(micros(0.1));
    return event.defaultPrevented;
  };
  const { x, y } = stage.viewer.middle(cat)!;
  const pointer = (dx = 0, more: object = {}) => ({
    ...{ offsetX: x + dx, offsetY: y, pointerId: 1, pointerType: 'mouse', button: 0 },
    ...more,
  });
  return { stage, engine, canvas, heard, send, pointer };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('the page, as a film plays', () => {
  beforeEach(() =>
    vi.stubGlobal(
      'window',
      Object.assign(new EventTarget(), {
        document: Object.assign(new EventTarget(), { hidden: false }),
        requestAnimationFrame: (then: () => void) => setTimeout(then, 16),
        cancelAnimationFrame: (id: number) => clearTimeout(id),
      }),
    ),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('lets go of its keys when the viewer leaves the window, and not before', async () => {
    const { send, heard } = await onPage([]);
    const keys = () =>
      heard.flatMap((e) =>
        e.kind === 'key' || e.kind === 'keyRelease' ? [`${e.kind} ${e.key}`] : [],
      );
    send('keydown', { key: 'a' });
    send('keydown', { key: 'b' });
    send('keyup', { key: 'b' });
    send('blur');
    expect(keys()).toEqual(['key a', 'key b', 'keyRelease b']);
    window.dispatchEvent(new Event('blur'));
    expect(keys()).toEqual(['key a', 'key b', 'keyRelease b', 'keyRelease a']);
    window.dispatchEvent(new Event('blur'));
    expect(keys()).toHaveLength(4);
  });

  it('lets a key go once, and only one that is down', async () => {
    const { send, heard } = await onPage([]);
    send('keyup', { key: 'a' });
    expect(heard).toEqual([]);
    // The page may say it twice: an on-screen key that a keyboard works does (S1).
    for (const type of ['keydown', 'keyup', 'keyup']) send(type, { key: 'a' });
    expect(heard.map((e) => e.kind)).toEqual(['key', 'keyRelease']);
  });

  it('goes on with a key that the computer leaves for another, until it is let go', async () => {
    const { send, heard, engine } = await onPage([]);
    const up = { key: 'ArrowUp', code: 'ArrowUp' };
    const left = { key: 'ArrowLeft', code: 'ArrowLeft' };
    const count = () => heard.filter((e) => e.kind === 'key' && e.key === 'up').length;
    send('keydown', up);
    await wait(60);
    send('keydown', { ...up, repeat: true });
    send('keydown', left);
    send('keyup', left);
    const from = count();
    await vi.waitFor(() => expect(count()).toBeGreaterThan(from + 3));
    // Let go with Cmd down, a Mac says nothing of the arrow, but does of Cmd.
    send('keyup', { key: 'Meta', code: 'MetaLeft' });
    expect(heard.at(-1)).toMatchObject({ kind: 'keyRelease', key: 'up' });
    const over = count();
    await wait(120);
    expect(count()).toBe(over);
    engine.dispose();
  });

  it('lets go of its keys as the browser’s menu opens, or the page is hidden', async () => {
    const { send, heard, engine } = await onPage([]);
    const down = () => {
      for (const code of ['ArrowUp', 'ArrowLeft']) send('keydown', { key: code, code });
      send('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', repeat: true });
      heard.length = 0;
    };
    const menu = () => new Event('contextmenu', { cancelable: true });
    const { document: page } = window;
    down();
    // A press that the stage or a button took opens no menu.
    const taken = menu();
    taken.preventDefault();
    window.dispatchEvent(taken);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(heard).toEqual([]);
    for (const leave of [
      () => window.dispatchEvent(menu()),
      () => {
        Object.assign(page, { hidden: true });
        page.dispatchEvent(new Event('visibilitychange'));
      },
    ]) {
      down();
      leave();
      expect(heard.map((e) => e.kind)).toEqual(['keyRelease', 'keyRelease']);
      await wait(600);
      expect(heard.length).toBe(2);
    }
    engine.dispose();
  });

  it('stops hearing keys once its stage has gone', async () => {
    const { stage, send, heard } = await onPage([]);
    send('keydown', { key: 'a' });
    stage.dispose();
    window.dispatchEvent(Object.assign(new Event('keyup'), { key: 'a' }));
    window.dispatchEvent(new Event('blur'));
    expect(heard.map((e) => e.kind)).toEqual(['key']);
  });

  const none: readonly (readonly [string, readonly Watch[]])[] = [
    ['with nothing watched', []],
    ['with other things watched', [{ kind: 'proximity', a: [cat], b: [dog], distance: 1 }]],
    ['with a list of nothing to move', [{ kind: 'viewerMove', objects: [] }]],
  ];
  for (const [name, watches] of none)
    it(`is left alone ${name}`, async () => {
      for (const more of [{}, { pointerType: 'touch' }, { button: 2 }, { ctrlKey: true }]) {
        const { stage, canvas, heard, send, pointer } = await onPage(watches);
        const before = stage.transform(cat);
        // Over the cat, a press on it, a long way across, let go, and off the picture.
        const stopped = [
          send('pointermove', pointer(-20, more)),
          send('pointermove', pointer(0, more)),
          send('pointerdown', pointer(0, more)),
          send('contextmenu'),
          send('pointermove', pointer(80, more)),
          send('touchmove'),
          send('pointerup', pointer(80, more)),
          send('wheel', { deltaY: 100 }),
          send('pointerleave'),
        ];
        expect(stopped).not.toContain(true);
        expect(canvas.asked).toEqual([]);
        expect(canvas.style).toEqual({ cursor: '', touchAction: '' });
        expect(stage.transform(cat)).toEqual(before);
        expect(heard).toEqual([]);
        // The browser's own click comes after a press, however far it went, and still counts.
        send('click', pointer());
        expect(heard).toMatchObject([{ kind: 'click', object: cat }]);
      }
    });

  it('gives a press, a swipe and the pointer to the film once the cat can be moved', async () => {
    const { stage, canvas, heard, send, pointer } = await onPage([
      { kind: 'viewerMove', objects: [cat] },
    ]);
    send('pointermove', pointer());
    expect(canvas.style.cursor).toBe('grab');
    expect(send('pointerdown', pointer())).toBe(true);
    expect(canvas.asked).toEqual(['focus', 'capture']);
    const before = stage.transform(cat);
    send('pointermove', pointer(80));
    expect(send('touchmove')).toBe(true);
    expect(stage.transform(cat)).not.toEqual(before);
    send('pointerup', pointer(80));
    send('click', pointer(80));
    expect(heard.map((e) => e.kind)).not.toContain('click');
    // Away from the cat, the page has it all.
    expect(send('pointerdown', { ...pointer(), offsetX: 5, offsetY: 5 })).toBe(false);
    expect(send('touchmove')).toBe(false);
  });

  it('clicks what is under the mouse when the picture is drawn smaller than it is shown', async () => {
    const { engine, canvas, send, heard, pointer } = await onPage([]);
    const click = () => {
      heard.length = 0;
      send('click', pointer());
      return heard;
    };
    const [whole] = click();
    expect(whole).toMatchObject({ kind: 'click', object: cat });
    // As at low quality, with the cat well off the middle.
    vi.spyOn(engine, 'getHardwareScalingLevel').mockReturnValue(2);
    vi.spyOn(engine, 'getRenderWidth').mockReturnValue(320);
    vi.spyOn(engine, 'getRenderHeight').mockReturnValue(180);
    Object.assign(canvas, { width: 320, height: 180 });
    expect(click()).toEqual([whole]);
  });
});
