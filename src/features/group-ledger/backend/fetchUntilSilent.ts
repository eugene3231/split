/** Supabase stops a query after 8 s, so a server that is only slow answers well before this. */
const SILENCE_MS = 30_000;
const SLOWEST_UPLOAD_BYTES_PER_MS = 2;

/**
 * `fetch` that gives up on a server gone silent, as a lost network. It counts from the last sign of
 * life and not from the start, so a big reply on a slow link is never cut off while it still comes.
 */
export async function fetchUntilSilent(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const silence = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function listenFor(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => silence.abort(), ms);
  }
  const upload = typeof init?.body === 'string' ? new TextEncoder().encode(init.body).length : 0;

  try {
    listenFor(SILENCE_MS + upload / SLOWEST_UPLOAD_BYTES_PER_MS);
    const reply = await fetch(input, { ...init, signal: silence.signal });
    const progress = reply.clone().body?.getReader();
    do {
      listenFor(SILENCE_MS);
    } while (progress && !(await progress.read()).done);
    return reply;
  } catch (error) {
    // supabase-js repeats a read that failed three times over, but not one that was aborted.
    if (silence.signal.aborted) throw new DOMException('Failed to fetch', 'AbortError');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
