// Reads what Claude Code did from its `--output-format stream-json` lines.

export function parseTranscript(text) {
  const calls = new Map();
  let result = null;
  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue;
    const event = parseLine(line);
    if (event?.type === 'result') result = event;
    const content = event?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block.type === 'tool_use') {
        calls.set(block.id, { tool: block.name, input: block.input, output: '', isError: false });
      }
      const call = block.type === 'tool_result' && calls.get(block.tool_use_id);
      if (call) {
        call.output = toText(block.content);
        call.isError = Boolean(block.is_error);
      }
    }
  }
  return { calls: [...calls.values()], result, answer: result?.result ?? '' };
}

// A run that was cut off can end in half a line.
function parseLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function toText(content) {
  if (typeof content === 'string') return content;
  return (content ?? []).map((part) => part.text ?? '').join('\n');
}

const SHELL_ERRORS = [
  /no matches found: /,
  /bad substitution/,
  // zsh reads `$REF:src/…` as a modifier and passes git a path with its start eaten.
  /ambiguous argument '[^']*'|invalid object name '[^']*'/,
  // An `rm -i` alias asks, gets no answer, deletes nothing and still exits 0.
  /\b(rm: remove|cp: overwrite|mv: (overwrite|replace)) .*\?/,
];

const bash = (calls) => calls.filter(({ tool }) => tool === 'Bash');
const commands = (calls) => bash(calls).map(({ input }) => input.command ?? '');

/** Bash calls the shell itself broke, so part of the command never ran. */
export function shellErrors(calls) {
  return bash(calls).filter(({ output }) => SHELL_ERRORS.some((error) => error.test(output)));
}

/** Bash calls whose output was over Claude Code's limit, so the agent saw only the first 2 KB. */
export function cutOffOutputs(calls) {
  return bash(calls).filter(({ output }) => output.includes('Output too large ('));
}

/** Commands that run every test, check or journey, which the pre-push hook and CI already do. */
export function fullRuns(calls) {
  return commands(calls).filter((command) =>
    [
      /(pnpm (run )?check|check\.mjs) --all/,
      /verify\.mjs sweep/,
      /(vitest run|pnpm (run )?test)( --reporter[= ]\S+)?\s*($|[|;&>\n]|2>)/m,
    ].some((pattern) => pattern.test(command)),
  );
}

/** How often the agent drove the app with a journey that then failed. */
export function failedJourneys(calls) {
  return bash(calls).filter(
    ({ input, output }) =>
      /verify\.mjs run/.test(input.command) && /^\s*FAILED \S+ \(/m.test(output),
  );
}

/** Lines such as `ANSWER: 3` that a prompt asks for, so an answer can be graded exactly. */
export function answerLine(answer) {
  return answer.match(/^\W*ANSWER:\W*(.*?)\W*$/im)?.[1] ?? '';
}
