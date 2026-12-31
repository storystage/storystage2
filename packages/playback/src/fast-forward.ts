/**
 * Running ahead without drawing (`docs/spec/08-export.md`, section 1): to a time, for the rough
 * cut's jumps, or to a block, for Rehearse's "Rehearse to here" (WP6.4). To a block, give the
 * driver `trace: true`: then a block is found at the moment it starts, however short it is.
 * Nobody is there to answer a question on the way, so it gets its empty answer (spec 22, section 7).
 */
import type { NodeId } from '@storystage/ast';
import { micros, type Micros } from '@storystage/story-api';
import { FILM_CAP } from './measure.ts';
import type { Playback } from './playback.ts';

export interface FastForwardOptions {
  /** One step's length. Default a frame at 30 frames a second. */
  readonly step?: Micros;
  /** How far to go at most, looking for a block. Default the longest film (`FILM_CAP`). */
  readonly limit?: Micros;
}

export interface FastForwarded {
  /** The film time it stopped at. */
  readonly at: Micros;
  /** For a block: whether it ran. For a time: whether play got there before it ended. */
  readonly reached: boolean;
}

/**
 * Plays `playback` in fixed steps from film time `from` until film time `to`, or until block
 * `to.node` is running, without drawing. Carry on live from `at` afterwards.
 */
export async function fastForward(
  playback: Playback,
  from: Micros,
  to: Micros | { readonly node: NodeId },
  options: FastForwardOptions = {},
): Promise<FastForwarded> {
  const step = options.step ?? micros(1 / 30);
  const limit = typeof to === 'number' ? to : from + (options.limit ?? FILM_CAP);
  /** The film time the block starts at: the runtime runs ahead, so the picture gets there later. */
  let seen: Micros | null = null;
  const stop =
    typeof to === 'number'
      ? () => undefined
      : playback.on((event) => {
          if (seen !== null) return;
          // With `trace`, `ran` gives every block's exact start, even one that starts and ends
          // between frames, which `running` (a snapshot at each frame) would miss.
          if (event.kind === 'ran') {
            const started = event.blocks.find((b) => b.node === to.node);
            if (started) seen = started.at;
          } else if (event.kind === 'running' && event.nodes.includes(to.node)) seen = event.at;
        });
  let t = from;
  playback.alone(to);
  try {
    while ((seen === null || t < seen) && !playback.ended() && t < limit) {
      t = Math.min(t + step, limit);
      await playback.frame(t);
    }
  } finally {
    stop();
    playback.alone(null);
  }
  return {
    // The block it went to may itself ask something, and hold the picture there.
    at: playback.heldAt() ?? t,
    reached: typeof to === 'number' ? t >= limit && !playback.ended() : seen !== null && t >= seen,
  };
}
