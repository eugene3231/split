import { expect, it } from 'vitest';
import { formatReport, summarize } from './report.mjs';

const run = (name, score, failed = []) => ({
  tooling: 'main',
  case: name,
  score,
  failed,
  calls: 10,
  seconds: 60,
  dollars: 0.5,
});

it('averages each case first, so a case with more runs counts no more', () => {
  const [main] = summarize([run('a', 1), run('a', 1), run('a', 1), run('b', 0, ['x'])]);

  expect(main.score).toBe(0.5);
  expect(main.clean).toBe(3);
  expect(main.cases[1].failed).toEqual({ x: 1 });
});

it('leaves a run that hit a usage limit out of the score', () => {
  const [main] = summarize([run('a', 1), { tooling: 'main', case: 'a', error: 'limit' }]);

  expect(main).toMatchObject({ score: 1, runs: 1, skipped: 1 });
});

it('prints a version none of whose runs could be scored', () => {
  const report = formatReport(summarize([{ tooling: 'main', case: 'a', error: 'limit' }]));

  expect(report).toContain('| Score | none |');
  expect(report).not.toContain('NaN');
});

it('never rounds a score with a failure in it up to 100%', () => {
  const report = formatReport(summarize([run('a', 1), run('b', 0.995, ['x'])]));

  expect(report).toContain('| Score | 99% |');
});
