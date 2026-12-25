/**
 * Fetches one commit with git, giving up on a download that stalls and trying again: on 25 Dec
 * 2026 GitHub sent nothing for 12 minutes, until the build's own time limit stopped it.
 */

/** How many times a fetch is tried in all. */
export const TRIES = 3;
/** A download slower than this many bytes a second… */
export const STALL_BYTES = 1000;
/** …for this many seconds has stalled, and git gives up on it. */
export const STALL_SECONDS = 60;
/** How long to wait before the second try and the third, in seconds. */
const WAITS = [5, 20];

export interface FetchCommit {
  /** `https://github.com/storystage/backstage-assets.git` */
  readonly url: string;
  readonly commit: string;
  /** Runs git with these arguments, and throws if it fails. */
  readonly git: (...args: string[]) => void;
  /** Empties the folder and makes a new repository in it: a stopped fetch may leave locks there. */
  readonly fresh: () => void;
  /** The new repository's folder. */
  readonly dir: string;
  readonly say: (line: string) => void;
  readonly wait: (seconds: number) => Promise<void>;
}

/** Fetches the commit, in three tries at most. Throws the last try's error if none works. */
export async function fetchCommit(options: FetchCommit): Promise<void> {
  const { url, commit, git, fresh, dir, say, wait } = options;
  for (let n = 1; ; n++) {
    try {
      fresh();
      git(
        '-c',
        `http.lowSpeedLimit=${STALL_BYTES}`,
        '-c',
        `http.lowSpeedTime=${STALL_SECONDS}`,
        '-C',
        dir,
        'fetch',
        '--quiet',
        '--depth',
        '1',
        url,
        commit,
      );
      if (n > 1) say(`Try ${n} of ${TRIES} worked.`);
      return;
    } catch (e) {
      // Git has already said why, on its own line.
      if (n === TRIES) {
        say(`Try ${n} of ${TRIES} to fetch the Backstage failed. Giving up.`);
        throw e;
      }
      const seconds = WAITS[n - 1]!;
      say(
        `Try ${n} of ${TRIES} to fetch the Backstage failed. Trying again in ${seconds} seconds.`,
      );
      await wait(seconds);
    }
  }
}
