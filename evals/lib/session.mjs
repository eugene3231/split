// Runs and grades one session. A worker thread of run.mjs.
import { join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { runClaude } from './claude.mjs';
import { createFixture } from './fixture.mjs';
import { cutOffOutputs, fullRuns, parseTranscript, shellErrors } from './transcript.mjs';

async function runSession({ tooling, name, id, outDir, model, effort, projectOnly }) {
  const { default: test } = await import(`../cases/${name}.mjs`);
  // Numbered, so the path does not tell the agent which case it is in.
  const parent = join(outDir, String(id));
  const { dir, git } = createFixture(parent, tooling, test.setup);
  const start = git('rev-parse', 'HEAD');
  const startedAt = Date.now();
  const { text, timedOut } = await runClaude({
    cwd: dir,
    prompt: test.prompt,
    out: join(parent, 'transcript.jsonl'),
    model,
    effort,
    timeoutMs: (test.minutes ?? 6) * 60_000,
    mcpServers: test.mcpServers?.(dir) ?? {},
    userConfig: !projectOnly,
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

parentPort.postMessage(await runSession(workerData));
