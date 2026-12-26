import { createServer } from 'node:net';
import { availableParallelism } from 'node:os';

const FIRST_PORT = 47_240;
// One turn for every three cores: a check keeps about that many busy.
const TURNS = Math.max(1, Math.floor(availableParallelism() / 3));
const RETRY_MS = 300;

/** Resolves with a function that frees the port, or null when another process holds it. */
function hold(port) {
  return new Promise((done) => {
    const server = createServer();
    server.unref();
    // Any other error, such as a sandbox that allows no ports, would not go away by waiting.
    server.once('error', ({ code }) => done(code === 'EADDRINUSE' ? null : () => {}));
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => done(() => server.close()));
  });
}

/**
 * Waits until fewer than `turns` other checks run on this machine, in any checkout, and resolves with
 * a function that ends the turn. A turn is a listening port, so the system ends it when the process
 * stops, however it stops. After `maxWaitMs` it goes ahead without a turn.
 */
export async function takeTurn({ maxWaitMs, onWait, firstPort = FIRST_PORT, turns = TURNS }) {
  const deadline = Date.now() + maxWaitMs;
  for (let waited = false; ; waited = true) {
    for (let port = firstPort; port < firstPort + turns; port++) {
      const release = await hold(port);
      if (release) return release;
    }
    if (Date.now() >= deadline) return () => {};
    if (!waited) onWait?.();
    await new Promise((done) => setTimeout(done, RETRY_MS));
  }
}
