/**
 * The Alice import's worker side (spec 15, section 3; spec 19): `serveAliceImports(port)` answers
 * each `importAlice` message with `importAliceWorld`'s result, or `importAlicePlayerWorld`'s for an
 * `.a3w`, told apart by what's in the file, never by its name. `alice-worker.ts` runs it in a
 * real worker. The file is untrusted, so it's read off the main thread, where a hostile or huge
 * file can't freeze the studio, and the studio's client stops it after 60 seconds (S4's
 * `runInWorker`). The import reads only the bytes it's sent and fetches nothing.
 */
import { importAliceWorld, type ImportResult } from './import.ts';
import type { importAlicePlayerWorld } from './import-a3w.ts';
import {
  ALICE_IMPORT_BROKE,
  type AliceImportAnswer,
  type AliceImportMessage,
  type AliceImportProgress,
} from './messages.ts';
import { isA3wFile } from './read-a3w.ts';

/** What the worker's side needs from its port: `self` in a worker, or one end of a channel. */
export interface WorkerPort {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

const isAliceImport = (data: unknown): data is AliceImportMessage =>
  typeof data === 'object' && data !== null && (data as { type?: unknown }).type === 'importAlice';

/** What reads an `.a3w`: S4's model import and the picture tools, loaded only when one's opened. */
export type LoadA3wImport = () => Promise<{
  readonly importAlicePlayerWorld: typeof importAlicePlayerWorld;
  readonly tools: Parameters<typeof importAlicePlayerWorld>[1]['tools'];
}>;

const loadA3wImport: LoadA3wImport = async () => {
  const [{ importAlicePlayerWorld }, { browserImageTools }] = await Promise.all([
    import('./import-a3w.ts'),
    import('@storystage/backstage-import'),
  ]);
  return { importAlicePlayerWorld, tools: browserImageTools() };
};

/** The models', sounds' and pictures' bytes, handed over rather than copied: each buffer once. */
function transferable(result: ImportResult): Transferable[] {
  if (!result.ok) return [];
  const bytes = [
    ...result.modelFiles.values(),
    ...result.sounds.map((s) => s.bytes),
    ...result.pictures.flatMap((p) => p.bytes ?? []),
  ];
  return [...new Set(bytes.map((b) => b.buffer as ArrayBuffer))];
}

/** The worker's side: answers each `importAlice` message. Never throws: a failure is a refusal. */
export function serveAliceImports(port: WorkerPort, load: LoadA3wImport = loadA3wImport): void {
  const answer = (result: ImportResult) =>
    port.postMessage(
      { type: 'aliceResult', result } satisfies AliceImportAnswer,
      transferable(result),
    );
  port.addEventListener('message', (event) => {
    if (!isAliceImport(event.data)) return;
    const { bytes, fileName, models, taken } = event.data.request;
    const broke = () => answer({ ok: false, problem: ALICE_IMPORT_BROKE });
    try {
      if (!isA3wFile(bytes)) return answer(importAliceWorld(bytes, { fileName, models }));
    } catch {
      return broke();
    }
    load()
      .then(({ importAlicePlayerWorld, tools }) =>
        importAlicePlayerWorld(bytes, {
          fileName,
          models,
          tools,
          taken: new Set(taken),
          onModel: (n, total) =>
            port.postMessage({ type: 'aliceProgress', n, total } satisfies AliceImportProgress),
        }),
      )
      .then(answer, broke);
  });
}
