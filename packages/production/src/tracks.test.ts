// Format 1.21.0: a scene's tracks, each a field of its type (spec 24, section 4).
import { describe, expect, it } from 'vitest';
import { nodeId, type EditOperation, type FieldDecl, type NodeId } from '@storystage/ast';
import type { TrackSetup } from '@storystage/story-api';
import { exampleProduction } from './example.ts';
import { openProduction, saveProduction } from './file.ts';
import { MARKER_TYPE } from './markers.ts';
import { ProductionSession } from './session.ts';
import { TRACK_LIMITS, TRACK_TYPE, straightLength, trackProblems } from './tracks.ts';
import { checkReferences, type Production } from './types.ts';
import { checkSceneShape } from './validate.ts';

const base = exampleProduction();
const scene = base.scenes[0]!;
const type = base.program.types.find((t) => t.methods.some((m) => m.id === scene.method))!;

const at = (x: number, y = 0, z = 0) => ({ position: { x, y, z } });
const track = (id = 'track1', more: Partial<TrackSetup> = {}): TrackSetup => ({
  id,
  points: [at(0), at(4), at(4, 0, 4)],
  looped: true,
  rails: { gauge: 2.02 },
  ...more,
});
const field = (name: string, n = 1, of = TRACK_TYPE): FieldDecl => ({
  id: nodeId(`trckf${n}`),
  kind: 'field',
  name,
  type: of,
  initial: null,
});
/** The example with these tracks and fields in its first scene. */
const withTracks = (tracks: readonly TrackSetup[], fields: readonly FieldDecl[]): Production => ({
  ...base,
  scenes: base.scenes.map((s) => (s === scene ? { ...s, setup: { ...s.setup, tracks } } : s)),
  program: {
    ...base.program,
    types: base.program.types.map((t) =>
      t === type ? { ...t, fields: [...t.fields, ...fields] } : t,
    ),
  },
});
const problems = (...tracks: TrackSetup[]) => trackProblems(tracks).map((p) => p.at + p.problem);

describe('a scene’s tracks', () => {
  it('are saved, and opened as they were', async () => {
    const line = track('path', {
      points: [{ ...at(0), heading: -0.25 }, at(3, 1)],
      looped: false,
      rails: undefined,
    });
    delete (line as { rails?: unknown }).rails;
    const p = withTracks([track(), line], [field('track1'), field('path', 2)]);
    expect(checkReferences(p)).toEqual([]);
    const opened = await openProduction(saveProduction(p));
    expect(opened.status).toBe('ok');
    if (opened.status === 'ok')
      expect(opened.production.scenes[0]!.setup.tracks).toEqual([track(), line]);
  });

  it('need a field each, of type Track, and each such field its track', () => {
    const has = (p: Production) => checkReferences(p).join('\n');
    expect(has(withTracks([track()], []))).toMatch(/sets up the track track1, which has no field/);
    expect(has(withTracks([track()], [field('track1', 1, MARKER_TYPE)]))).toMatch(/has no field/);
    expect(has(withTracks([], [field('track1')]))).toMatch(/a track track1 in code, but not in/);
    expect(has(withTracks([track(), track()], [field('track1')]))).toMatch(/two tracks called/);
  });

  it('are renamed and removed with their fields, and undone', () => {
    const s = new ProductionSession<'test'>(withTracks([track()], [field('track1')]));
    const node = 'trckf1' as NodeId;
    const names = () => s.production().scenes[0]!.setup.tracks?.map((t) => t.id);
    const rename: EditOperation = { kind: 'rename', label: 'Rename', node, name: 'railway' };
    expect(s.apply([rename], 'Rename', 'test')).toEqual({ ok: true });
    expect(names()).toEqual(['railway']);
    const remove: EditOperation = { kind: 'remove', label: 'Remove', node };
    expect(s.apply([remove], 'Remove', 'test')).toEqual({ ok: true });
    expect('tracks' in s.production().scenes[0]!.setup).toBe(false);
    expect(checkReferences(s.production())).toEqual([]);
    s.undo();
    expect(names()).toEqual(['railway']);
  });
});

describe('a track that can’t be drawn', () => {
  it('has too few points, or too many', () => {
    expect(problems(track('a', { points: [at(0), at(1)], looped: false }))).toEqual([]);
    expect(problems(track('a', { points: [at(0), at(1)] }))).toEqual([
      '[0].pointshas fewer than 3 points',
    ]);
    const many = Array.from({ length: TRACK_LIMITS.points + 1 }, (_, i) => at(i));
    expect(problems(track('a', { points: many }))[0]).toMatch(/more than 64 points/);
  });

  it('has neighbours on the same spot, the last and first of a loop too', () => {
    const points = [at(0), at(2), at(2, 0, 2), at(0, 0, 0.005)];
    expect(problems(track('a', { points }))[0]).toMatch(/points\[3\]is less than 0.01 m/);
    expect(problems(track('a', { points, looped: false }))).toEqual([]);
  });

  it('is steeper than 60 degrees, up or down', () => {
    const steep = (y: number) => problems(track('a', { points: [at(0), at(1, y)], looped: false }));
    expect(steep(1.73)).toEqual([]);
    expect(steep(1.74)[0]).toMatch(/slope over 60 degrees/);
    expect(steep(-1.74)[0]).toMatch(/slope over 60 degrees/);
  });

  it('is one too many, or too long with the rest', () => {
    const short = Array.from({ length: 9 }, (_, i) => track(`t${i}`));
    expect(problems(...short)).toEqual(['has more than 8 tracks']);
    const long = track('a', { points: [at(0), at(1001)], looped: false });
    expect(straightLength(long)).toBe(1001);
    expect(problems(long)).toEqual([]);
    expect(problems(long, long)).toEqual(['has more than 2001 m of track']);
    // As far as the studio lets it go, and a rounding slip over.
    const full = track('a', { points: [at(0), at(2000 + 1e-9)], looped: false });
    expect(problems(full)).toEqual([]);
  });

  it('is refused by the file check, as are things that aren’t tracks', () => {
    const check = (tracks: unknown) =>
      checkSceneShape({ ...scene, setup: { ...scene.setup, tracks } }, 'scene').join('\n');
    expect(check([track()])).toBe('');
    expect(check([])).toBe('');
    expect(check([track('a', { rails: { gauge: 6 } })])).toMatch(/gauge.*from 0.1 to 5/);
    expect(check([track('a', { points: [at(NaN), at(1), at(2, 0, 1)] })])).toMatch(/a number/);
    expect(check([{ ...track(), speed: 2 }])).not.toBe('');
    expect(check({})).not.toBe('');
  });
});
