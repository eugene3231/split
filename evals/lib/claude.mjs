// Runs one headless Claude Code session on the signed-in subscription.
import { execFile, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const stubs = resolve(import.meta.dirname, '../stubs');

// A session started inside another one inherits its ids and sockets, and an API key would be billed.
function sessionEnv(tmp) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(CLAUDE|ANTHROPIC|T3|AI_AGENT|HERDR|GH_|GITHUB_)/.test(key),
    ),
  );
  return {
    ...env,
    PATH: `${stubs}${delimiter}${env.PATH}`,
    TMPDIR: tmp,
    GH_CONFIG_DIR: join(tmp, 'gh'),
    // The failures being measured happened under zsh.
    SHELL: '/bin/zsh',
  };
}

export function runClaude({ cwd, prompt, out, model, effort, timeoutMs, mcpServers, userConfig }) {
  const tmp = join(cwd, '../tmp');
  mkdirSync(tmp, { recursive: true });
  const args = [
    '--print',
    '--verbose',
    '--output-format=stream-json',
    '--no-session-persistence',
    '--permission-mode=auto',
    `--model=${model}`,
    `--effort=${effort}`,
    `--setting-sources=${userConfig ? 'user,project,local' : 'project,local'}`,
    // Leaves out the account's own connectors, such as mail and calendar.
    '--strict-mcp-config',
    `--mcp-config=${JSON.stringify({ mcpServers })}`,
  ];
  return new Promise((done) => {
    const log = createWriteStream(out);
    const child = spawn('claude', args, { cwd, env: sessionEnv(tmp), detached: true });
    const chunks = [];
    const keep = (chunk) => {
      chunks.push(chunk);
      log.write(chunk);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.stdin.end(prompt);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stopGroup(child.pid);
    }, timeoutMs);
    child.on('close', () => {
      clearTimeout(timer);
      // Dev servers the agent left behind share its process group.
      stopGroup(child.pid);
      log.end();
      stopApps(cwd).then(() => done({ text: Buffer.concat(chunks).toString(), timedOut }));
    });
  });
}

/** The verify kit starts its servers in groups of their own, so they outlive the agent's. */
export async function stopApps(dir) {
  const script = join(dir, '.agents/skills/verify/scripts/verify.mjs');
  await promisify(execFile)(process.execPath, [script, 'cleanup'], { cwd: dir }).catch((error) =>
    console.error(`could not stop the servers in ${dir}: ${error.message}`),
  );
}

function stopGroup(pid) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // The group has already ended.
  }
}
