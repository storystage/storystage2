import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Movable } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import { IDENTITY, micros, objectId, type SceneSetup } from '@storystage/story-api';
import { MoveThings } from '@storystage/ui';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MoveBadges } from './MoveBadges.tsx';
import { badged, isDrag, movableThings, stageMoves } from './stageMoves.ts';

const box = (id: string, x: number, z = 0) => ({
  id: objectId(id),
  model: { standIn: 'crate' },
  class: 'Prop' as const,
  transform: { ...IDENTITY, position: { x, y: 0, z } },
});
const NAMES: Record<string, string> = {
  key: 'Old brass key',
  chest: 'Treasure chest',
  barn: 'Barn',
};
const nameOf = (id: string) => NAMES[id] ?? id;

/** The key and the chest in the picture, 6 m in front of the camera, and a barn far to its side. */
const setup = (...objects: SceneSetup['objects']): SceneSetup => ({
  backdrop: { fog: 0 },
  camera: { transform: { ...IDENTITY, position: { x: 0, y: 2, z: -6 } } },
  markers: [],
  objects,
});

async function playing(objects = ['key', 'chest']) {
  const stage = new FakeStage();
  await stage.load(setup(box('key', -1), box('chest', 1), box('barn', 60)));
  stage.watch([{ kind: 'viewerMove', objects: objects.map((o) => objectId(o)) }]);
  stage.seek(micros(1));
  return stage;
}

/** The two parts as a screen puts them together. */
function Both(p: { stage: FakeStage; active?: boolean; scene?: string }) {
  const { stage, active = true, scene = 's1' } = p;
  const { viewer } = stage;
  const things = useMemo(() => movableThings(viewer, nameOf), [viewer]);
  const moves = useMemo(() => stageMoves(viewer, nameOf), [viewer]);
  const [shown, setShown] = useState({ open: false, chosen: null as string | null });
  return (
    <>
      <MoveBadges viewer={viewer} playing={active} {...shown} />
      <MoveThings
        things={useSyncExternalStore(things.subscribe, things.get)}
        scene={scene}
        active={active}
        onShow={setShown}
        {...moves}
      />
    </>
  );
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const badges = () =>
  [...document.querySelectorAll('.mv-badge')].map((b) => b.getAttribute('data-object'));
const said = () => screen.getByRole('status').textContent;

describe('the strip on a stage', () => {
  it('moves the thing chosen, and Done drops it', async () => {
    const stage = await playing();
    const events: string[] = [];
    stage.onEvent((e) => events.push(e.kind));
    render(<Both stage={stage} />);
    press('Move things');
    press('Move Old brass key');
    const before = stage.transform(objectId('key')).position;
    press('Move up');
    expect(stage.transform(objectId('key')).position.y).toBeCloseTo(before.y + 0.1, 4);
    press('Move it to…');
    press('Move it to Treasure chest');
    expect(said()).toMatch(/^Old brass key is .+ Treasure chest\. It’s touching Treasure chest\.$/);
    press('Done');
    expect(events).toEqual(['drag', 'dropped']);
    expect(stage.viewer.held()).toBeNull();
  });

  it('says that it can’t go below the ground, and that a far thing is out of the picture', async () => {
    const stage = await playing();
    render(<Both stage={stage} />);
    press('Move things');
    press('Move Old brass key');
    press('Move down');
    expect(said()).toBe('Old brass key can’t go any further that way.');
    press('Move it to…');
    press('Move it to Barn (out of the picture)');
    expect(said()).toBe('Barn is out of the picture, so Old brass key can’t go there.');
  });

  it('puts it back, after a pause that let go of it too', async () => {
    const stage = await playing();
    render(<Both stage={stage} />);
    press('Move things');
    press('Move Old brass key');
    press('Put it back');
    expect(said()).toBe('There’s nothing to put back.');
    press('Move up');
    stage.viewer.allow(false);
    stage.viewer.allow(true);
    press('Put it back');
    expect(stage.transform(objectId('key')).position.y).toBeCloseTo(0, 4);
  });

  it('calls a step lost, not stopped, while nothing can be moved', async () => {
    const stage = await playing();
    stage.viewer.allow(false);
    expect(stageMoves(stage.viewer, nameOf).onStep('key', 'up', false)).toBe('lost');
  });

  it('never moves something else that is held, when its own can’t be picked up', async () => {
    const stage = await playing(['key']);
    stage.viewer.pickUp(objectId('key'));
    expect(stageMoves(stage.viewer, nameOf).onStep('chest', 'up', false)).toBe('lost');
    expect(stage.transform(objectId('key')).position.y).toBeCloseTo(0, 4);
  });

  it('is safe when the next scene hasn’t got what was chosen, before the page is told', async () => {
    vi.useFakeTimers();
    try {
      const stage = await playing();
      const view = render(<Both stage={stage} />);
      press('Move things');
      press('Move Old brass key');
      press('Move up');
      await stage.load(setup(box('chest', 1)));
      stage.watch([{ kind: 'viewerMove', objects: [objectId('chest')] }]);
      // Drawn again, a step, and the line that comes a second after one, all before the change.
      view.rerender(<Both stage={stage} />);
      press('Move up');
      press('Put it back');
      act(() => vi.advanceTimersByTime(2000));
      act(() => stage.seek(micros(1)));
      view.rerender(<Both stage={stage} scene="s2" />);
      expect(screen.getByRole('button', { name: 'Move Treasure chest' })).toBeTruthy();

      const { onStep, others, onMoveTo, onPutBack, where } = stageMoves(stage.viewer, nameOf);
      expect(onStep('key', 'up', false)).toBe('lost');
      expect(others('key')).toEqual([]);
      expect([onMoveTo('key', 'chest'), onMoveTo('chest', 'key')]).toEqual([false, false]);
      expect(onPutBack('key')).toBe(false);
      expect(where('key')).toEqual({ inPicture: true, nearest: null, touching: [] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives the page a new list only when something in it changes', async () => {
    const stage = await playing();
    const things = movableThings(stage.viewer, nameOf);
    const changed = vi.fn();
    const stop = things.subscribe(changed);
    const first = things.get();
    for (let t = 2; t < 20; t++) stage.seek(micros(t));
    expect(changed).not.toHaveBeenCalled();
    expect(things.get()).toBe(first);
    stage.watch([{ kind: 'viewerMove', objects: [objectId('chest')] }]);
    stage.seek(micros(30));
    expect(changed).toHaveBeenCalledTimes(1);
    expect(things.get().map((t) => t.name)).toEqual(['Treasure chest']);
    stop();
  });
});

describe('the badges', () => {
  it('are on what can be moved, and on the one chosen alone', async () => {
    const stage = await playing();
    const view = render(<Both stage={stage} />);
    expect(badges()).toEqual(['key', 'chest']);
    const at = document.querySelector<HTMLElement>('.mv-badge')!.style;
    expect(at.getPropertyValue('--x')).toMatch(/^\d+(\.\d+)?%$/);
    press('Move things');
    expect(badges()).toEqual(['key', 'chest']);
    press('Move Old brass key');
    expect(badges()).toEqual(['key']);
    view.rerender(<Both stage={stage} active={false} />);
    expect(badges()).toEqual([]);
  });

  it('follow their thing', async () => {
    const stage = await playing();
    render(<Both stage={stage} />);
    const x = () => document.querySelector<HTMLElement>('.mv-badge')!.style.getPropertyValue('--x');
    const before = x();
    act(() => {
      stage.viewer.pickUp(objectId('key'));
      stage.viewer.step('right', true);
      stage.seek(micros(2));
    });
    expect(parseFloat(x())).toBeGreaterThan(parseFloat(before));
  });

  it('stay on what the mouse rests on, among many, as the strip opens and closes', async () => {
    const many = Array.from({ length: 9 }, (_, i) => `o${i}`);
    const stage = new FakeStage();
    await stage.load(setup(...many.map((id, i) => box(id, (i - 4) * 0.5))));
    stage.watch([{ kind: 'viewerMove', objects: many.map((o) => objectId(o)) }]);
    stage.seek(micros(1));
    let hover: (object: ReturnType<typeof objectId> | null) => void = () => {};
    vi.spyOn(stage.viewer, 'onHover').mockImplementation((listener) => {
      hover = listener;
      return () => {};
    });
    render(<Both stage={stage} />);
    act(() => hover(objectId('o3')));
    expect(badges()).toEqual(['o3']);
    press('Move things');
    expect(badges()).toHaveLength(9);
    press('Move things');
    expect(badges()).toEqual(['o3']);
  });

  const some = (n: number, over: Partial<Movable> = {}): Movable[] =>
    Array.from({ length: n }, (_, i) => ({
      object: objectId(`o${i}`),
      inPicture: true,
      badge: { x: 0.5, y: 0.5 },
      held: false,
      dragged: false,
      outOfSight: false,
      ...(i === 0 ? over : {}),
    }));
  const shut = { playing: true, open: false, chosen: null, hover: null };

  it('are for the thing under the mouse alone with more than eight, or all while choosing', () => {
    expect(badged(some(8), shut)).toHaveLength(8);
    expect(badged(some(9), shut)).toHaveLength(0);
    expect(badged(some(9), { ...shut, hover: 'o3' }).map((m) => m.object)).toEqual(['o3']);
    expect(badged(some(9), { ...shut, open: true })).toHaveLength(9);
    // Only what's in the picture counts.
    expect(badged(some(9, { badge: null }), shut)).toHaveLength(8);
  });

  it('hide on what’s being dragged, unless it has gone behind something', () => {
    expect(badged(some(2, { dragged: true }), shut).map((m) => m.object)).toEqual(['o1']);
    expect(badged(some(2, { dragged: true, outOfSight: true }), shut)).toHaveLength(2);
  });
});

describe('a click on the picture that is only the end of a drag', () => {
  it('is known by what was held and how far the press moved', () => {
    const host = document.createElement('div');
    let held = false;
    const drag = isDrag(host, () => held);
    const press = (by: number, holding: boolean, pointerType = 'mouse') => {
      const at = (type: string, clientX: number) =>
        host.dispatchEvent(
          Object.assign(new MouseEvent(type, { clientX, clientY: 0 }), { pointerType }),
        );
      at('pointerdown', 100);
      held = holding;
      at('pointerup', 100 + by);
      return drag.was();
    };
    expect(press(40, true)).toBe(true);
    // The strip holds something while the viewer clicks.
    expect(press(2, true)).toBe(false);
    // Nothing to move there: the stage still takes it as a click.
    expect(press(40, false)).toBe(false);
    // A finger is less steady.
    expect([press(10, true, 'touch'), press(10, true)]).toEqual([false, true]);
    expect(press(0, false)).toBe(false);
    drag.stop();
    expect(press(40, true)).toBe(false);
  });
});
