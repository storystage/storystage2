/** Draws many items on several threads, giving each back as it's done. */
import { Worker } from 'node:worker_threads';
import { draw, type DrawJob, type Drawn } from './draw.ts';

export async function drawAll(
  jobs: readonly DrawJob[],
  threads: number,
  done: (job: DrawJob, drawn: Drawn) => Promise<void>,
): Promise<void> {
  const count = Math.min(threads, jobs.length);
  // One thread's work is done here: starting another would only take longer.
  if (count <= 1) {
    for (const job of jobs) await done(job, await draw(job));
    return;
  }
  let next = 0;
  const workers = Array.from(
    { length: count },
    () => new Worker(new URL('./draw-worker.ts', import.meta.url)),
  );
  try {
    await Promise.all(
      workers.map(async (worker) => {
        while (next < jobs.length) {
          const job = jobs[next++]!;
          await done(job, await ask(worker, job));
        }
      }),
    );
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
}

function ask(worker: Worker, job: DrawJob): Promise<Drawn> {
  return new Promise((resolve, reject) => {
    const ended = (code: number) =>
      reject(new Error(`${job.item.id}: its drawing thread ended (${code}).`));
    worker.once('error', reject);
    worker.once('exit', ended);
    worker.once('message', (m: { drawn: Drawn } | { error: string }) => {
      worker.off('error', reject);
      worker.off('exit', ended);
      if ('error' in m) reject(new Error(m.error));
      else resolve(m.drawn);
    });
    worker.postMessage(job);
  });
}
