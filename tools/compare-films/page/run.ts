/** What one version of StoryStage did with one film. Times are in microseconds. */
export interface FilmRun {
  readonly opened: 'open' | 'broken';
  /** Why it didn't open, or what stopped it. */
  readonly problems: readonly string[];
  readonly length: number;
  /** How it ended (`endWords`). */
  readonly end: string;
  readonly scenes: readonly {
    readonly scene: string;
    readonly start: number;
    readonly length: number;
    readonly own: number;
  }[];
  readonly blocks: readonly {
    readonly scene: string;
    readonly node: string;
    readonly at: number;
  }[];
  /** What the film couldn't find, so shows as an outline or plays as silence. */
  readonly missing: readonly string[];
  /** Each sound the film plays, on the film's clock, for as long as it's heard. */
  readonly sounds: readonly {
    readonly scene: string;
    readonly sound: string;
    readonly start: number;
    readonly duration: number;
  }[];
  /** Where each thing is, thirty times a second, scene by scene. */
  readonly places: readonly ScenePlaces[];
  readonly checks: readonly {
    readonly frame: string;
    readonly id: string;
    readonly outcome: string;
    readonly words: string;
  }[];
  readonly pictures: {
    /** A hash of each picture's pixels, in the film's order. */
    readonly hashes: readonly string[];
    /** The average colour of each block of each picture, one after another, in base 64. */
    readonly grids: string;
  };
}

export interface ScenePlaces {
  readonly scene: string;
  readonly times: readonly number[];
  /**
   * By object, `camera` included: ten numbers a time (place, turn as a quaternion, size), then
   * whether it shows.
   */
  readonly things: Readonly<Record<string, readonly number[]>>;
  /** The camera's lens at each time: a zoom moves nothing. */
  readonly lens: readonly number[];
  /** Who says what, and when in the scene: every line, then those that get a caption. */
  readonly said: readonly Line[];
  readonly captions: readonly Line[];
  /** What stopped the scene, if anything did. */
  readonly error: string | null;
}

export interface Line {
  readonly object: string;
  readonly text: string;
  readonly start: number;
}

/**
 * How a film ended, with why it stopped if it did. `cause` is what StoryStage itself threw: older
 * versions don't give one.
 */
export const endWords = (end: {
  readonly kind: string;
  readonly words?: string;
  readonly message?: string;
  readonly cause?: unknown;
}): string => {
  const why = [
    end.words,
    end.message,
    end.cause === undefined ? undefined : `[${String(end.cause)}]`,
  ].filter(Boolean);
  return why.length ? `${end.kind}: ${why.join(' ')}` : end.kind;
};

export const ACROSS = 64;
export const DOWN = 36;
/** Bytes a picture's blocks take: red, green and blue of each. */
export const GRID = ACROSS * DOWN * 3;
/** Numbers kept of a thing at each time. */
export const EACH = 11;
/** One picture in this many is drawn: software drawing manages two or three a second. */
export const EVERY = 3;
/** Pictures for each second of the film. */
export const A_SECOND = 30 / EVERY;
/** A whole picture is kept this often, when they're asked for: twice a second. */
export const KEEP_EVERY = A_SECOND / 2;
