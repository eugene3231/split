/**
 * Long enough for a model that thinks before it answers, and for what the phone has buffered to
 * leave it after the last progress event.
 */
const QUIET_LIMIT_MS = 120_000;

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
 * Gives up when nothing has moved for `QUIET_LIMIT_MS`, however long the whole request takes. It is
 * an XMLHttpRequest because `fetch` does not report upload progress, so a slow upload and a stalled
 * one look the same to it.
 */
export function postToGemini({ url, headers, body, signal }: PostArgs): Promise<PostReply> {
  const request = new XMLHttpRequest();
  let quietTimer: number | undefined;
  const cancel = () => request.abort();

  return new Promise<PostReply>((resolve, reject) => {
    const waitForMore = () => {
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(() => {
        reject(new Error('Gemini did not answer. Check your connection and scan again.'));
        request.abort();
      }, QUIET_LIMIT_MS);
    };

    signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel);
    request.upload.onprogress = waitForMore;
    request.onprogress = waitForMore;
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
    waitForMore();
    request.send(body);
  }).finally(() => {
    window.clearTimeout(quietTimer);
    signal?.removeEventListener('abort', cancel);
  });
}
