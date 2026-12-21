// Runs the microphone benchmark (bench/mic.ts) on every core, prints a report and writes
// it to bench/results/<label>.json. Fetch the recordings first with `npm run bench:fetch`.
//
//   npm run bench -- [--label name] [--set tune|test] [--only maestro,songs,iowa,silence]
//                    [--conditions "clean,quiet room,noisy room,far"] [--preset baseline|v1]
//                    [--tuning '{"sensitivity":0.5}']
import { mkdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { runnerImport } from 'vite';

const load = async () => (await runnerImport(fileURLToPath(new URL('./mic.ts', import.meta.url)))).module;

if (!isMainThread) {
  const mic = await load();
  parentPort.on('message', ({ i, task }) => parentPort.postMessage({ i, task, result: mic.runTask(task, workerData.tuning) }));
  parentPort.postMessage(null);
} else {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  const label = args.label ?? 'latest';
  const set = args.set ?? 'test';
  const mic = await load();
  const tuning = { ...(args.preset ? mic.PRESETS[args.preset] : {}), ...(args.tuning ? JSON.parse(args.tuning) : {}) };
  const queue = mic.tasks({ set, only: args.only?.split(','), conditions: args.conditions?.split(',') }).map((task, i) => ({ i, task }));
  const total = queue.length;
  const results = [];
  const started = Date.now();
  await new Promise((resolve, reject) => {
    let busy = 0;
    const workers = Array.from({ length: Math.min(availableParallelism(), total) }, () => {
      const w = new Worker(new URL(import.meta.url), { workerData: { tuning } });
      w.on('error', reject);
      w.on('message', (msg) => {
        if (msg) {
          results.push(msg);
          busy--;
          process.stderr.write(`\r${results.length}/${total} tasks, ${((Date.now() - started) / 1000).toFixed(0)} s`);
        }
        if (queue.length) {
          busy++;
          w.postMessage(queue.shift());
        } else if (busy === 0) {
          workers.forEach((x) => x.terminate());
          resolve();
        }
      });
      return w;
    });
  });
  process.stderr.write('\n');
  // In the order the tasks were listed, so that a report does not depend on which worker finished first.
  results.sort((a, b) => a.i - b.i);
  const { text, summary } = mic.summarize(results);
  const shown = JSON.stringify(tuning, (_, v) => (v === Infinity ? 'Infinity' : v));
  console.log(`Microphone benchmark "${label}" (${set} set, tuning ${shown})${text}`);
  await mkdir(new URL('./results/', import.meta.url), { recursive: true });
  const record = { label, set, preset: args.preset ?? null, tuning: JSON.parse(shown), summary };
  await writeFile(new URL(`./results/${label}.json`, import.meta.url), JSON.stringify(record, null, 2) + '\n');
}
