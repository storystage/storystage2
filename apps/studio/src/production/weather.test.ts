import { nodeId, type Expression, type Statement } from '@storystage/ast';
import { exampleProduction, type Production } from '@storystage/production';
import type { BackstageId, Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { weatherOutside } from './weather.ts';

let n = 0;
const id = () => nodeId(`w${(n++).toString(36).padStart(5, '0')}`);
const kind = (value: string): Expression => ({ id: id(), kind: 'enum', type: 'Weather', value });
const change = (weather: Expression, off = false): Statement => ({
  id: id(),
  kind: 'call',
  target: { id: id(), kind: 'this' },
  callee: { kind: 'story', name: 'setWeather' },
  args: { weather },
  details: {},
  ...(off ? { enabled: false as const } : {}),
});
const together = (body: readonly Statement[], off = false): Statement => ({
  id: id(),
  kind: 'doTogether',
  body,
  ...(off ? { enabled: false as const } : {}),
});

/** The example with its first scene's code, ground and camera's place. */
function film(
  body: readonly Statement[],
  { ground = 'storystage/Ground/room', at = {} }: { ground?: string; at?: Partial<Vec3> } = {},
): Production {
  const p = exampleProduction();
  const s = p.scenes[0]!;
  const { transform } = s.setup.camera;
  return {
    ...p,
    scenes: [
      {
        ...s,
        setup: {
          ...s.setup,
          backdrop: { ground: ground as BackstageId },
          camera: {
            ...s.setup.camera,
            transform: { ...transform, position: { x: 0, y: 1.6, z: -5, ...at } },
          },
        },
      },
      ...p.scenes.slice(1),
    ],
    program: {
      ...p.program,
      types: p.program.types.map((t) => ({
        ...t,
        methods: t.methods.map((m) => (m.id === s.method ? { ...m, body } : m)),
      })),
    },
  };
}
const outside = (p: Production, scene = 0) => weatherOutside(p, p.scenes[scene]!.id);

describe('rain and snow in the Room backdrop (#1242)', () => {
  it('are outside, whichever the scene’s blocks use', () => {
    expect(outside(film([change(kind('rain'))]))).toBe('rain');
    expect(outside(film([together([change(kind('snow'))])]))).toBe('snow');
    expect(outside(film([change(kind('snow')), change(kind('rain'))]))).toBe('both');
  });

  it('say nothing of weather that shows indoors, or of none', () => {
    expect(outside(film([]))).toBeNull();
    for (const w of ['clear', 'sparkles', 'bubbles', 'embers'])
      expect(outside(film([change(kind(w))]))).toBeNull();
  });

  it('say nothing of the snow effect, which shows indoors', () => {
    const snow: Statement = {
      id: id(),
      kind: 'call',
      target: { id: id(), kind: 'this' },
      callee: { kind: 'story', name: 'makeEffect' },
      args: { effect: { id: id(), kind: 'enum', type: 'ParticleEffect', value: 'snow' } },
      details: {},
    };
    expect(outside(film([snow]))).toBeNull();
  });

  it('say nothing in the open, from outside the room, or for another scene', () => {
    const rain = [change(kind('rain'))];
    expect(outside(film(rain, { ground: 'storystage/Ground/grass' }))).toBeNull();
    expect(outside(film(rain, { at: { z: -8 } }))).toBeNull();
    expect(outside(film(rain, { at: { y: 6 } }))).toBeNull();
    expect(outside(film(rain), 1)).toBeNull();
  });

  it('leave out a block that’s switched off, and what’s inside one', () => {
    expect(outside(film([change(kind('rain'), true)]))).toBeNull();
    expect(outside(film([together([change(kind('rain'))], true)]))).toBeNull();
  });
});
