#!/usr/bin/env node
// Scores the agent tooling in this repo. See evals/README.md.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { cacheDir, template } from './lib/fixture.mjs';
import { formatReport, summarize } from './lib/report.mjs';

const { values: options } = parseArgs({
  options: {
    tooling: { type: 'string', default: '.' },
    case: { type: 'string' },
    runs: { type: 'string', default: '3' },
    jobs: { type: 'string', default: '4' },
    model: { type: 'string', default: 'opus' },
    effort: { type: 'string', default: 'high' },
    'project-only': { type: 'boolean', default: false },
  },
});

const wanted = options.case?.split(',');
const names = readdirSync(resolve(import.meta.dirname, 'cases'))
  .map((file) => file.replace(/\.mjs$/, ''))
  .filter((name) => !wanted || wanted.includes(name));

const outDir = join(cacheDir, 'runs', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(outDir, { recursive: true });
console.log(`results in ${outDir}`);

const queue = options.tooling
  .split(',')
  .flatMap((tooling) =>
    names.flatMap((name) =>
      Array.from({ length: Number(options.runs) }, (_, index) => ({ tooling, name, index })),
    ),
  )
  // Every version meets the same load and the same hour.
  .sort((a, b) => a.index - b.index)
  .map((job, id) => ({ ...job, id }));

const results = [];
async function work() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const result = await runOne(job).catch((error) => ({ error: String(error) }));
    results.push({ id: job.id, case: job.name, tooling: job.tooling, ...result });
    writeFileSync(join(outDir, 'results.json'), JSON.stringify(results, null, 2));
    console.log(
      result.error
        ? `SKIP ${job.name} [${job.tooling}] ${result.error}`
        : `${result.score.toFixed(2)} ${job.name} [${job.tooling}] ${result.failed.join('; ')}`,
    );
  }
}

/** One session in a thread of its own, so that grading it does not hold up the timers of the others. */
function runOne({ tooling, name, id }) {
  const { model, effort, 'project-only': projectOnly } = options;
  const worker = new Worker(new URL('./lib/session.mjs', import.meta.url), {
    workerData: { tooling, name, id, outDir, model, effort, projectOnly },
  });
  return new Promise((done, fail) => {
    worker.once('message', done);
    worker.once('error', fail);
    worker.once('exit', (code) => fail(new Error(`the session ended with code ${code}`)));
  });
}

// Built before the threads start, so that they do not each build it.
template();
await Promise.all(Array.from({ length: Number(options.jobs) }, work));
const report = formatReport(summarize(results));
writeFileSync(join(outDir, 'report.md'), report);
console.log(`\n${report}`);
