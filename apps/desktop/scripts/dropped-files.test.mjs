import { describe, expect, it } from 'vitest';
import { faults, missing, publicVersions, shipped } from './dropped-files.mjs';

const well = { gone: [], unlisted: [], dropped: [], release: false };

describe('files a public Windows version has', () => {
  it('finds the public versions, once each, and no other tags', () => {
    const tags = [
      'a1\trefs/tags/v0.1.1',
      'a2\trefs/tags/v0.1.4',
      'a3\trefs/tags/v0.1.4^{}',
      'a4\trefs/tags/v0.1',
      'a5\trefs/tags/vnext',
    ].join('\n');
    expect(publicVersions(tags)).toEqual(['v0.1.1', 'v0.1.4']);
  });

  it('counts only what goes in the app', () => {
    const lock = { repository: 'a/b', commit: 'c', sounds: 2 };
    const paths = ['README.md', 'backstage.json', 'models/a.glb', 'modelsheet.md', 'sounds/b.mp3'];
    expect(shipped(paths, lock)).toEqual(['backstage.json', 'models/a.glb', 'sounds/b.mp3']);
    expect(shipped(paths, { ...lock, sounds: 0 })).not.toContain('sounds/b.mp3');
  });

  it('finds a file that was dropped or renamed, and not one that was added', () => {
    expect(missing(['a', 'b', 'c'], ['a', 'c2', 'b', 'new'])).toEqual(['c']);
    expect(missing(['a', 'b'], ['a'], ['b'])).toEqual([]);
  });

  it('takes a change of capitals as the same file, as Windows does', () => {
    expect(missing(['models/Cat.glb'], ['models/cat.glb'])).toEqual([]);
  });

  it('says what to do about a dropped file', () => {
    expect(faults(well)).toEqual([]);
    const [said] = faults({ ...well, gone: ['backstage/models/a.glb'] });
    expect(said).toContain('backstage/models/a.glb');
    expect(said).toContain('add each name to "dropped" in apps/desktop/public-files.json');
  });

  it('lets a file on the dropped list through CI, but not into a release', () => {
    const dropped = ['backstage/models/a.glb'];
    expect(faults({ ...well, dropped })).toEqual([]);
    expect(faults({ ...well, dropped, release: true })).toHaveLength(1);
  });

  it('wants each new speech file on the list', () => {
    expect(faults({ ...well, unlisted: ['ort/new.wasm'] })[0]).toContain('ort/new.wasm');
  });
});
