import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shrinkPhoto } from './shrinkPhoto';

type Answer = (worker: FakeWorker, file: File) => void;

let answer: Answer;
let workers: FakeWorker[];

class FakeWorker {
  onmessage: ((event: { data: Blob | null }) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
  postMessage(file: File) {
    answer(this, file);
  }
}

const smaller = new Blob([new Uint8Array(100)], { type: 'image/jpeg' });

function pick(name = 'IMG_0042.HEIC', type = ''): File {
  return new File([new Uint8Array(5000)], name, { type });
}

beforeEach(() => {
  workers = [];
  answer = (worker) => worker.onmessage?.({ data: smaller });
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('shrinkPhoto', () => {
  it('gives the smaller JPEG in place of a photo, even one picked with no type', async () => {
    const photo = await shrinkPhoto(pick());

    expect(photo.size).toBe(100);
    expect(photo.type).toBe('image/jpeg');
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('shrinks a photo once however often it is asked for', async () => {
    const file = pick();

    const [first, second] = await Promise.all([shrinkPhoto(file), shrinkPhoto(file)]);

    expect(second).toBe(first);
    expect(await shrinkPhoto(file)).toBe(first);
    expect(workers).toHaveLength(1);
  });

  it.each(['application/pdf', ''])('gives a PDF of type "%s" back unopened', async (type) => {
    const pdf = pick('receipt.pdf', type);

    expect(await shrinkPhoto(pdf)).toBe(pdf);
    expect(workers).toEqual([]);
  });

  it.each<[string, Answer]>([
    ['the worker leaves it alone', (worker) => worker.onmessage?.({ data: null })],
    ['the worker cannot start', (worker) => worker.onerror?.(new Event('error'))],
  ])('gives the picked photo back at once when %s', async (_, reply) => {
    // Time stands still, so the time limit cannot be what ends the wait.
    vi.useFakeTimers();
    answer = reply;
    const file = pick();

    expect(await shrinkPhoto(file)).toBe(file);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('gives the picked photo back when the worker never answers', async () => {
    vi.useFakeTimers();
    answer = () => {};
    const file = pick();

    const shrunk = shrinkPhoto(file);
    await vi.advanceTimersByTimeAsync(20_000);

    expect(await shrunk).toBe(file);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('gives the picked photo back in a browser without workers', async () => {
    vi.stubGlobal('Worker', undefined);
    const file = pick();

    expect(await shrinkPhoto(file)).toBe(file);
  });
});
