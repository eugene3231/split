/** Google's own web SDK waits this long: `DEFAULT_FETCH_TIMEOUT_MS` in `@firebase/ai`. */
const QUIET_LIMIT_MS = 180_000;
const CHECK_MS = 5000;

interface PostArgs {
  url: string;
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal;
}

interface PostReply {
  ok: boolean;
  status: number;
  body: string;
}

/**
 * Gives up when nothing has moved for `QUIET_LIMIT_MS`, however long the whole request takes. The
 * wait is counted in checks, not read from a clock. A phone that sleeps runs no checks, so when it
 * wakes, the reply it slept through still has time to arrive. It is an XMLHttpRequest because
 * `fetch` does not report upload progress, so a slow upload and a stalled one look the same to it.
 */
export function postToGemini({ url, headers, body, signal }: PostArgs): Promise<PostReply> {
  const request = new XMLHttpRequest();
  let quietMs = 0;
  let quietCheck: number | undefined;
  const cancel = () => request.abort();

  return new Promise<PostReply>((resolve, reject) => {
    const restartWait = () => {
      quietMs = 0;
    };

    signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel);
    request.upload.onprogress = restartWait;
    request.onprogress = restartWait;
    request.onabort = () => reject(new DOMException('The request was cancelled', 'AbortError'));
    request.onerror = () =>
      reject(new Error('Could not reach Gemini. Check your connection and scan again.'));
    request.onload = () =>
      resolve({
        ok: request.status >= 200 && request.status < 300,
        status: request.status,
        body: request.responseText,
      });

    request.open('POST', url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    quietCheck = window.setInterval(() => {
      quietMs += CHECK_MS;
      if (quietMs < QUIET_LIMIT_MS) return;
      reject(new Error('Gemini did not answer. Check your connection and scan again.'));
      request.abort();
    }, CHECK_MS);
    request.send(body);
  }).finally(() => {
    window.clearInterval(quietCheck);
    signal?.removeEventListener('abort', cancel);
  });
}
