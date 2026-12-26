import { spawn } from 'node:child_process';

const running = new Set();

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    for (const child of running) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // It has already exited.
      }
    }
    process.exit(1);
  });
}

/** Resolves with the exit code and all output. If this process is interrupted, the child stops too. */
export function runChild(command, args, options) {
  return new Promise((done, reject) => {
    // Its own process group, so that whatever it starts can be stopped with it.
    const child = spawn(command, args, { ...options, detached: true });
    running.add(child);
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      running.delete(child);
      done({ code, output });
    });
  });
}
