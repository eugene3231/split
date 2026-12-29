const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const total = (runs, key) => runs.reduce((sum, run) => sum + (run[key] ?? 0), 0);

/** One entry per tooling version: a score per case, then their mean, so a slow case weighs no more. */
export function summarize(results) {
  return Object.entries(Object.groupBy(results, ({ tooling }) => tooling)).map(([tooling, all]) => {
    const runs = all.filter(({ error }) => !error);
    const cases = Object.entries(Object.groupBy(runs, (run) => run.case)).map(([name, own]) => ({
      name,
      runs: own.length,
      score: mean(own.map(({ score }) => score)),
      failed: countFailures(own),
    }));
    return {
      tooling,
      score: cases.length ? mean(cases.map(({ score }) => score)) : null,
      cases: cases.sort((a, b) => a.name.localeCompare(b.name)),
      runs: runs.length,
      clean: runs.filter(({ failed }) => failed.length === 0).length,
      skipped: all.length - runs.length,
      shellErrors: total(runs, 'shellErrors'),
      cutOffOutputs: total(runs, 'cutOffOutputs'),
      fullRuns: total(runs, 'fullRuns'),
      calls: total(runs, 'calls'),
      seconds: total(runs, 'seconds'),
      dollars: total(runs, 'dollars'),
    };
  });
}

function countFailures(runs) {
  const counts = {};
  for (const name of runs.flatMap(({ failed }) => failed)) counts[name] = (counts[name] ?? 0) + 1;
  return counts;
}

const perRun = (version, key) => version[key] / Math.max(version.runs, 1);
// Rounded down, so 100% always means that nothing failed.
const percent = (score) => (score === null ? 'none' : `${Math.floor(score * 100)}%`);

export function formatReport(versions) {
  const rows = [
    ['Score', ({ score }) => percent(score)],
    ['Runs with nothing wrong', ({ clean, runs }) => `${clean} of ${runs}`],
    ['Runs (skipped)', ({ runs, skipped }) => `${runs} (${skipped})`],
    ['Shell errors', (v) => v.shellErrors],
    ['Cut-off outputs', (v) => v.cutOffOutputs],
    ['Full runs', (v) => v.fullRuns],
    ['Tool calls per run', (v) => perRun(v, 'calls').toFixed(1)],
    ['Seconds per run', (v) => Math.round(perRun(v, 'seconds'))],
    ['API price per run', (v) => `$${perRun(v, 'dollars').toFixed(2)}`],
  ];
  const caseNames = [...new Set(versions.flatMap(({ cases }) => cases.map(({ name }) => name)))];
  const line = (cells) => `| ${cells.join(' | ')} |`;
  const describe = (entry) => {
    if (!entry) return 'none';
    const failed = Object.entries(entry.failed).map(([name, count]) => `${name} ×${count}`);
    return [percent(entry.score), ...failed].join('; ');
  };
  return [
    line(['', ...versions.map(({ tooling }) => `\`${tooling}\``)]),
    line(['---', ...versions.map(() => '---')]),
    ...rows.map(([label, cell]) => line([label, ...versions.map(cell)])),
    ...caseNames.map((name) =>
      line([name, ...versions.map(({ cases }) => describe(cases.find((c) => c.name === name)))]),
    ),
    '',
  ].join('\n');
}
