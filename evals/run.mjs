#!/usr/bin/env node
// Scores the agent tooling in this repo. See evals/README.md.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runClaude } from './lib/claude.mjs';
import { cacheDir, createFixture } from './lib/fixture.mjs';
import { formatReport, summarize } from './lib/report.mjs';
import { cutOffOutputs, fullRuns, parseTranscript, shellErrors } from './lib/transcript.mjs';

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

const casesDir = resolve(import.meta.dirname, 'cases');
const wanted = options.case?.split(',');
const names = readdirSync(casesDir)
  .map((file) => file.replace(/\.mjs$/, ''))
  .filter((name) => !wanted || wanted.includes(name));
const cases = await Promise.all(
  names.map(async (name) => ({ name, ...(await import(join(casesDir, `${name}.mjs`))).default })),
);

const outDir = join(cacheDir, 'runs', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(outDir, { recursive: true });
console.log(`results in ${outDir}`);

const queue = options.tooling
  .split(',')
  .flatMap((tooling) =>
    cases.flatMap((test) =>
      Array.from({ length: Number(options.runs) }, (_, index) => ({ tooling, test, index })),
    ),
  )
  // Every version meets the same load and the same hour.
  .sort((a, b) => a.index - b.index)
  .map((job, id) => ({ ...job, id }));

const results = [];
async function work() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const result = await runOne(job).catch((error) => ({ error: String(error) }));
    results.push({ id: job.id, case: job.test.name, tooling: job.tooling, ...result });
    writeFileSync(join(outDir, 'results.json'), JSON.stringify(results, null, 2));
    const { name } = job.test;
    console.log(
      result.error
        ? `SKIP ${name} [${job.tooling}] ${result.error}`
        : `${result.score.toFixed(2)} ${name} [${job.tooling}] ${result.failed.join('; ')}`,
    );
  }
}

async function runOne({ tooling, test, id }) {
  // Numbered, so the path does not tell the agent which case it is in.
  const parent = join(outDir, String(id));
  const { dir, git } = createFixture(parent, tooling, test.setup);
  const start = git('rev-parse', 'HEAD');
  const startedAt = Date.now();
  const { text, timedOut } = await runClaude({
    cwd: dir,
    prompt: test.prompt,
    out: join(parent, 'transcript.jsonl'),
    model: options.model,
    effort: options.effort,
    timeoutMs: (test.minutes ?? 6) * 60_000,
    mcpServers: test.mcpServers?.(dir) ?? {},
    userConfig: !options['project-only'],
  });
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  const { calls, result, answer } = parseTranscript(text);
  // A usage limit or a refused login says nothing about the tooling.
  if (!timedOut && (!result || result.is_error)) {
    return { error: (result?.result ?? text.slice(-300)) || 'no result' };
  }

  const checks = {
    ...test.grade({ dir, git, start, calls, answer }),
    'no shell errors': shellErrors(calls).length === 0,
    'no cut-off output': cutOffOutputs(calls).length === 0,
    'no full runs': fullRuns(calls).length === 0,
    'finishes in time': !timedOut,
  };
  const failed = Object.keys(checks).filter((name) => !checks[name]);
  return {
    checks,
    failed,
    score: 1 - failed.length / Object.keys(checks).length,
    seconds,
    calls: calls.length,
    dollars: result?.total_cost_usd ?? null,
    shellErrors: shellErrors(calls).length,
    cutOffOutputs: cutOffOutputs(calls).length,
    fullRuns: fullRuns(calls).length,
  };
}

await Promise.all(Array.from({ length: Number(options.jobs) }, work));
const report = formatReport(summarize(results));
writeFileSync(join(outDir, 'report.md'), report);
console.log(`\n${report}`);
