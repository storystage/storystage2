import { describe, expect, it } from 'vitest';
import { droppedAt } from './droppedAt.ts';

// Where a scene, frame or line goes when it's dropped, counted after it has left its old place.
describe('droppedAt', () => {
  const order = ['a', 'b', 'c'];

  it('puts it before or after the one it was dropped beside', () => {
    expect(droppedAt(order, 'c', 'a', 'before')).toBe(0);
    expect(droppedAt(order, 'c', 'a', 'after')).toBe(1);
    expect(droppedAt(order, 'a', 'c', 'after')).toBe(2);
    expect(droppedAt(order, 'a', 'b', 'after')).toBe(1);
  });

  it('moves nothing when it’s dropped beside itself: it went to the first place before', () => {
    for (const id of order)
      for (const side of ['before', 'after'] as const)
        expect(droppedAt(order, id, id, side)).toBeNull();
  });

  it('moves nothing when it’s dropped where it already is, so there’s no step to undo', () => {
    expect(droppedAt(order, 'c', 'b', 'after')).toBeNull();
    expect(droppedAt(order, 'a', 'b', 'before')).toBeNull();
    expect(droppedAt(order, 'b', 'a', 'after')).toBeNull();
    expect(droppedAt(order, 'b', 'c', 'before')).toBeNull();
  });

  it('moves nothing beside one that isn’t there', () => {
    expect(droppedAt(order, 'a', 'gone', 'after')).toBeNull();
    expect(droppedAt(order, 'gone', 'a', 'after')).toBeNull();
  });
});
