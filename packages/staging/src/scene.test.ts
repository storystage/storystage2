import { exampleProduction, type Production } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import * as staging from './index.ts';
import {
  backdropPartOf,
  sceneFrames,
  withBackdrop,
  withCamera,
  withRoomOpen,
  withSetup,
} from './scene.ts';

// What setting the stage needs of a scene, and that the whole package loads where S7's
// evaluation harness runs the Prompter: plain Node, with no DOM, canvas or WebGL.

describe('@storystage/staging', () => {
  it('loads in plain Node, with no DOM', () => {
    expect(typeof globalThis.document).toBe('undefined');
    expect(typeof staging.placeFromStoryboard).toBe('function');
    expect(typeof staging.storyboardPlan).toBe('function');
  });

  it('gives a scene’s own frames, in order, and none of another scene’s', () => {
    const p = exampleProduction();
    const [first, second] = p.scenes;
    // The fixture's frames, shuffled, with a second frame in the first scene out of order.
    const extra = { ...p.frames.find((f) => f.scene === first!.id)!, id: 'f9', order: -1 };
    const shuffled = { ...p, frames: [...p.frames, extra].reverse() } as typeof p;
    const expected = shuffled.frames
      .filter((f) => f.scene === first!.id)
      .sort((a, b) => a.order - b.order)
      .map((f) => f.id);
    expect(expected.length).toBeGreaterThan(1);
    expect(sceneFrames(shuffled, first!.id).map((f) => f.id)).toEqual(expected);
    expect(sceneFrames(shuffled, first!.id).every((f) => f.scene === first!.id)).toBe(true);
    expect(sceneFrames(shuffled, second!.id).map((f) => f.id)).not.toContain('f9');
  });

  it('opens a scene’s Room to a camera outside, until its walls are solid or its ground changes', () => {
    const scene = exampleProduction().scenes[0]!.id;
    const of1 = (p: Production) => p.scenes[0]!.setup.backdrop;
    const room = withBackdrop(exampleProduction(), scene, 'ground', 'storystage/Ground/room');
    const open = withRoomOpen(room, scene, true);
    expect(of1(open)).toEqual({ ...of1(room), roomOpen: true });
    expect(open.scenes[1]).toBe(room.scenes[1]);
    expect(withRoomOpen(open, scene, true)).toEqual(open);
    expect(withRoomOpen(open, scene, false)).toEqual(room);
    expect(of1(withBackdrop(open, scene, 'sky', 'storystage/Sky/night')).roomOpen).toBe(true);
    for (const ground of ['storystage/Ground/grass', 'storystage/Ground/room'])
      expect(of1(withBackdrop(open, scene, 'ground', ground))).not.toHaveProperty('roomOpen');
    // No ground, no room: a film that said so wouldn't open.
    const bare = withSetup(room, scene, (setup) => ({ ...setup, backdrop: {} }));
    expect(withRoomOpen(bare, scene, true)).toEqual(bare);
  });

  it('sets a scene’s backdrop parts and its camera, and no other scene’s', () => {
    const p = exampleProduction();
    const scene = p.scenes[0]!.id;
    expect(backdropPartOf('Sky')).toBe('sky');
    expect(backdropPartOf('Biped')).toBeNull();
    const sky = withBackdrop(p, scene, 'sky', 'storystage/Sky/night');
    expect(sky.scenes[0]!.setup.backdrop.sky).toBe('storystage/Sky/night');
    expect(sky.scenes[1]).toBe(p.scenes[1]);
    const clear = withSetup(p, scene, (setup) => ({
      ...setup,
      backdrop: { ...setup.backdrop, groundOpacity: 0 },
    }));
    const { backdrop } = withBackdrop(clear, scene, 'sky', 'storystage/Sky/night').scenes[0]!.setup;
    expect(backdrop.groundOpacity).toBe(0);
    const grass = withBackdrop(clear, scene, 'ground', 'storystage/Ground/grass').scenes[0]!.setup;
    expect(grass.backdrop.ground).toBe('storystage/Ground/grass');
    expect(grass.backdrop).not.toHaveProperty('groundOpacity');
    const transform = { ...p.scenes[0]!.setup.camera.transform, position: { x: 1, y: 2, z: 3 } };
    expect(withCamera(p, scene, transform).scenes[0]!.setup.camera.transform).toEqual(transform);
  });
});
