// Runs the take benchmark (bench/takes.ts) on every core and prints a report. Fetch the
// recordings first with `npm run bench:fetch`.
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { runnerImport } from 'vite';

const load = async () => (await runnerImport(fileURLToPath(new URL('./takes.ts', import.meta.url)))).module;

if (!isMainThread) {
  const takes = await load();
  parentPort.on('message', ({ i, task }) => parentPort.postMessage({ i, task, result: takes.runTake(task) }));
  parentPort.postMessage(null);
} else {
  const takes = await load();
  const queue = takes.takeTasks().map((task, i) => ({ i, task }));
  const results = [];
  await Promise.all(
    Array.from(
      { length: availableParallelism() },
      () =>
        new Promise((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url));
          w.on('error', reject);
          w.on('message', (msg) => {
            if (msg) results[msg.i] = msg;
            if (queue.length) w.postMessage(queue.shift());
            else w.terminate().then(resolve);
          });
        }),
    ),
  );
  console.log(takes.summarizeTakes(results));
}
