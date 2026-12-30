import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { postToGemini } from './postToGemini';
import { FakeRequest, requests } from './testHelpers';

const post = (signal?: AbortSignal) =>
  postToGemini({ url: 'https://example.test/', headers: { 'x-key': 'k' }, body: '{}', signal });

/** The clock jumps, and timers that came due meanwhile run once on waking, as browsers do. */
function sleepFor(ms: number) {
  vi.setSystemTime(Date.now() + ms);
  vi.advanceTimersToNextTimer();
}

beforeEach(() => {
  requests.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('postToGemini', () => {
  it('sends the body and headers, and gives back the reply', async () => {
    const reply = post();
    const [request] = requests;
    request.answer(400, '{"error":{}}');

    expect(await reply).toEqual({ ok: false, status: 400, body: '{"error":{}}' });
    expect(request.open).toHaveBeenCalledWith('POST', 'https://example.test/');
    expect(request.setRequestHeader).toHaveBeenCalledWith('x-key', 'k');
    expect(request.send).toHaveBeenCalledWith('{}');
  });

  it('never cuts an upload that is slow but moving, and then waits three minutes more', async () => {
    const reply = post();
    const [request] = requests;
    for (let minute = 0; minute < 20; minute += 1) {
      vi.advanceTimersByTime(60_000);
      request.upload.onprogress?.();
    }
    vi.advanceTimersByTime(179_000);
    request.answer(200, 'done');

    expect(await reply).toEqual({ ok: true, status: 200, body: 'done' });
    expect(request.abort).not.toHaveBeenCalled();
  });

  it('does not cut an answer that has begun to arrive', async () => {
    const reply = post();
    const [request] = requests;
    vi.advanceTimersByTime(179_000);
    request.onprogress?.();
    vi.advanceTimersByTime(5000);
    request.answer(200, 'done');

    expect(await reply).toEqual({ ok: true, status: 200, body: 'done' });
    expect(request.abort).not.toHaveBeenCalled();
  });

  it('gives up three minutes after the last thing that moved', async () => {
    const reply = post();
    const [request] = requests;
    vi.advanceTimersByTime(60_000);
    request.upload.onprogress?.();
    vi.advanceTimersByTime(179_000);
    expect(request.abort).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);

    await expect(reply).rejects.toThrow('Gemini did not answer');
    expect(request.abort).toHaveBeenCalledOnce();
  });

  it('leaves a phone that slept for an hour time to get the reply it slept through', async () => {
    const reply = post();
    const [request] = requests;
    vi.advanceTimersByTime(60_000);
    sleepFor(3_600_000);
    vi.advanceTimersByTime(60_000);
    request.answer(200, 'done');

    expect(await reply).toEqual({ ok: true, status: 200, body: 'done' });
    expect(request.abort).not.toHaveBeenCalled();
  });

  it('says so when the connection drops', async () => {
    const reply = post();
    const [request] = requests;
    request.onerror?.();

    await expect(reply).rejects.toThrow('Could not reach Gemini');
  });

  it('stops the request when it is cancelled', async () => {
    const scan = new AbortController();
    const reply = post(scan.signal);
    const [request] = requests;
    scan.abort();

    await expect(reply).rejects.toThrow('cancelled');
    expect(request.abort).toHaveBeenCalledOnce();
  });

  it('sends nothing when it was cancelled beforehand', async () => {
    await expect(post(AbortSignal.abort())).rejects.toThrow();
    expect(requests[0].send).not.toHaveBeenCalled();
  });
});
