/** A thread that draws items as they come (`pool.ts`). */
import { parentPort } from 'node:worker_threads';
import { draw, type DrawJob } from './draw.ts';

parentPort!.on('message', (job: DrawJob) => {
  draw(job).then(
    (drawn) => parentPort!.postMessage({ drawn }),
    (e: unknown) =>
      parentPort!.postMessage({ error: `${job.item.id}: ${e instanceof Error ? e.message : e}` }),
  );
});
