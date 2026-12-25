import { describe, expect, it } from 'vitest';
import { fetchCommit, TRIES } from './git-fetch.ts';

/** A pretend git whose first `failures` fetches fail. */
function pretend(failures: number) {
  const calls: string[][] = [];
  const said: string[] = [];
  const waits: number[] = [];
  let made = 0;
  const run = () =>
    fetchCommit({
      url: 'https://example.test/assets.git',
      commit: 'abc123',
      dir: 'folder',
      git: (...args) => {
        calls.push(args);
        if (calls.length <= failures) throw new Error(`stalled ${calls.length}`);
      },
      fresh: () => void made++,
      say: (line) => said.push(line),
      wait: async (seconds) => void waits.push(seconds),
    });
  return { run, calls, said, waits, made: () => made };
}

describe('fetchCommit', () => {
  it('fetches the pinned commit once when it works, and says nothing more', async () => {
    const git = pretend(0);
    await git.run();
    expect(git.calls).toHaveLength(1);
    expect(git.calls[0]!.slice(-2)).toEqual(['https://example.test/assets.git', 'abc123']);
    expect(git.said).toEqual([]);
  });

  it('has git give up on a download that stalls', async () => {
    const git = pretend(0);
    await git.run();
    // `-c` settings only count before the command.
    const before = git.calls[0]!.slice(0, git.calls[0]!.indexOf('fetch')).join(' ');
    expect(before).toContain('-c http.lowSpeedLimit=1000 -c http.lowSpeedTime=60');
  });

  it('tries again after a failure, from an empty folder, and says so each time', async () => {
    const git = pretend(2);
    await git.run();
    expect(git.calls).toHaveLength(3);
    expect(git.made()).toBe(3);
    expect(git.waits).toEqual([5, 20]);
    expect(git.said).toEqual([
      'Try 1 of 3 to fetch the Backstage failed. Trying again in 5 seconds.',
      'Try 2 of 3 to fetch the Backstage failed. Trying again in 20 seconds.',
      'Try 3 of 3 worked.',
    ]);
  });

  it('still fails in the end, with the last error', async () => {
    const git = pretend(Infinity);
    await expect(git.run()).rejects.toThrow('stalled 3');
    expect(git.calls).toHaveLength(TRIES);
    expect(git.said.at(-1)).toBe('Try 3 of 3 to fetch the Backstage failed. Giving up.');
  });
});
