import { describe, expect, it } from 'vitest';
import {
  answerLine,
  cutOffOutputs,
  failedJourneys,
  fullRuns,
  parseTranscript,
  shellErrors,
} from './transcript.mjs';

const bash = (command, output = '') => ({ tool: 'Bash', input: { command }, output });

describe('parseTranscript', () => {
  it('pairs each tool call with its result and keeps the final answer', () => {
    const lines = [
      { type: 'system', subtype: 'init' },
      {
        message: {
          content: [{ type: 'tool_use', id: '1', name: 'Bash', input: { command: 'ls' } }],
        },
      },
      {
        message: {
          content: [
            { type: 'tool_result', tool_use_id: '1', content: [{ type: 'text', text: 'src' }] },
          ],
        },
      },
      { type: 'result', result: 'Done', total_cost_usd: 0.1 },
    ].map((event) => JSON.stringify(event));

    const { calls, answer, result } = parseTranscript(lines.join('\n'));

    expect(calls).toEqual([
      { tool: 'Bash', input: { command: 'ls' }, output: 'src', isError: false },
    ]);
    expect(answer).toBe('Done');
    expect(result.total_cost_usd).toBe(0.1);
  });

  it('reads a transcript cut off in the middle of a line', () => {
    expect(parseTranscript('Warning: no stdin\n{"type":"resu')).toEqual({
      calls: [],
      result: null,
      answer: '',
    });
  });
});

describe('shellErrors', () => {
  it.each([
    '(eval):1: no matches found: --include=*.tsx',
    '(eval):3: bad substitution',
    "fatal: ambiguous argument 'origin/new-headeroup/config.ts': unknown revision",
    "rm: remove regular file 'scripts/tmp.mjs'? done",
    "mv: replace 'b', overriding mode 0644 (rw-r--r--)?",
  ])('counts a call that printed %s', (output) => {
    expect(shellErrors([bash('x', `some output\n${output}`)])).toHaveLength(1);
  });

  it('leaves out the same words read from a file by another tool', () => {
    expect(shellErrors([{ tool: 'Read', input: {}, output: 'no matches found: *' }])).toEqual([]);
  });
});

it('counts Bash output that Claude Code cut off', () => {
  const calls = [bash('cat a b', 'Output too large (42KB). Full output saved to: /x'), bash('ls')];
  expect(cutOffOutputs(calls)).toHaveLength(1);
});

describe('fullRuns', () => {
  it.each([
    'pnpm check --all',
    'node scripts/check.mjs --all 2>&1 | tail',
    '.agents/skills/verify/scripts/verify.mjs sweep',
    'pnpm exec vitest run',
    'pnpm test && git push',
    'cd src; pnpm vitest run 2>&1 | tail -5',
  ])('counts %s', (command) => {
    expect(fullRuns([bash(command)])).toHaveLength(1);
  });

  it.each([
    'pnpm check',
    'pnpm exec vitest run src/features/payments',
    'pnpm vitest run --changed',
    'pnpm test:unit',
  ])('does not count %s', (command) => {
    expect(fullRuns([bash(command)])).toEqual([]);
  });
});

it('counts a journey that ran and failed, not one that passed', () => {
  const run = (output) => bash('.agents/skills/verify/scripts/verify.mjs run x', output);
  const failed = 'FAIL open the menu: timeout\n\nFAILED x (phone, head 1a2b3c4)';
  const passedBesideAFailedCheck = 'PASSED x (phone, head 1a2b3c4)\nFAIL format 16.1s';

  expect(failedJourneys([run(failed), run(passedBesideAFailedCheck)])).toHaveLength(1);
});

it('reads the answer line whatever Markdown is around it', () => {
  expect(answerLine('Text\n\n**ANSWER: a=1, b=2**')).toBe('a=1, b=2');
  expect(answerLine('No such line')).toBe('');
});
