/**
 * The messages between the studio and the Alice import's worker (spec 15, section 3): plain data,
 * so they cross with a structured clone. The worker's side is `worker.ts`; the studio's side is
 * `worker-client.ts`, which never loads the importer itself.
 */
import type { AliceModel, ImportResult } from './import.ts';

/**
 * The studio to the worker: an `.a3p` or `.a3w` file's bytes, its name, and Backstage's models as
 * data.
 */
export interface AliceImportMessage {
  readonly type: 'importAlice';
  readonly request: {
    readonly bytes: Uint8Array;
    readonly fileName: string;
    readonly models: ReadonlyMap<string, AliceModel>;
    /** Ids an `.a3w`'s own models can't have: those the class Backstage has had. */
    readonly taken?: readonly string[];
  };
}

/** The worker to the studio, as each of an `.a3w`'s models begins its checks. */
export interface AliceImportProgress {
  readonly type: 'aliceProgress';
  /** The model now being checked, from 1. */
  readonly n: number;
  readonly total: number;
}

/** The worker to the studio: `importAliceWorld`'s result. */
export interface AliceImportAnswer {
  readonly type: 'aliceResult';
  readonly result: ImportResult;
}

/** The client's refusal after spec 15's 60 seconds. */
export const ALICE_TOO_SLOW = {
  code: 'timedOut',
  message:
    'This Alice world took too long to open, so StoryStage stopped. Try opening it again, or a smaller world.',
} as const;

/** What the worker answers when the import itself broke: a bug here, never the file's fault. */
export const ALICE_IMPORT_BROKE = {
  code: 'broke',
  message: 'Something went wrong opening this Alice world, so it wasn’t opened. Please try again.',
} as const;
