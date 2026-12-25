import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDownloadFilename,
  buildSplitShareText,
  canShareImages,
  copyShareText,
  shareImage,
} from '@features/split-workspace/summary/shareSplit';
import { makeSplit } from '../../../tests/integration/testHelpers';

describe('buildDownloadFilename', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-19T10:00:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('produces prefix-date when no label is given', () => {
    expect(buildDownloadFilename('split')).toBe('split-19-04-2026.png');
  });

  it('produces prefix-slug-date when a label is given', () => {
    expect(buildDownloadFilename('split', 'Dinner at Raffles')).toBe(
      'split-dinner-at-raffles-19-04-2026.png',
    );
  });

  it('collapses consecutive special characters into a single hyphen', () => {
    expect(buildDownloadFilename('paynow', 'Alice & Bob!!!')).toBe(
      'paynow-alice-bob-19-04-2026.png',
    );
  });

  it('strips leading and trailing hyphens from the slug', () => {
    expect(buildDownloadFilename('split', '---hello---')).toBe('split-hello-19-04-2026.png');
  });

  it('uses the prefix only when label is an empty string', () => {
    expect(buildDownloadFilename('split', '')).toBe('split-19-04-2026.png');
  });
});

describe('buildSplitShareText', () => {
  it('formats a compact chat summary with the grand total and each person total', () => {
    expect(
      buildSplitShareText({
        people: [
          { id: 'p1', name: 'Alice' },
          { id: 'p2', name: 'Ben' },
        ],
        receiptName: 'Split',
        split: makeSplit({ p1: { subtotalCents: 1250 }, p2: { subtotalCents: 2500 } }),
        currency: 'SGD',
      }),
    ).toBe('Split total: $37.50\n\nAlice: $12.50\nBen: $25.00');
  });

  it('says who pays whom once a payer is chosen', () => {
    const alice = { id: 'p1', name: 'Alice' };
    expect(
      buildSplitShareText({
        people: [alice, { id: 'p2', name: 'Ben' }],
        payer: alice,
        receiptName: 'Dinner',
        split: makeSplit({ p1: { subtotalCents: 1250 }, p2: { subtotalCents: 2500 } }),
        currency: 'SGD',
      }),
    ).toBe(
      "Dinner total: $37.50, paid by Alice\n\nAlice's own share: $12.50\nBen pays Alice $25.00",
    );
  });

  it('asks nothing of someone who owes nothing', () => {
    const alice = { id: 'p1', name: 'Alice' };
    const text = buildSplitShareText({
      people: [alice, { id: 'p2', name: 'Ben' }],
      payer: alice,
      receiptName: 'Dinner',
      split: makeSplit({ p1: { subtotalCents: 1250 }, p2: { subtotalCents: 0 } }),
      currency: 'SGD',
    });
    expect(text).toMatch(/\nBen owes nothing$/);
  });
});

describe('canShareImages', () => {
  it('is true only when the browser accepts an image file', () => {
    const share = vi.fn();
    const takesImages: Navigator['canShare'] = (data) => data?.files?.[0]?.type === 'image/png';
    expect(canShareImages({ share, canShare: takesImages })).toBe(true);
    expect(canShareImages({ share, canShare: () => false })).toBe(false);
  });

  it('is false in a browser that can only share text, or nothing', () => {
    const missing = undefined as never;
    expect(canShareImages({ share: vi.fn(), canShare: missing })).toBe(false);
    expect(canShareImages({ share: missing, canShare: missing })).toBe(false);
  });
});

describe('shareImage', () => {
  const file = new File(['image'], 'split.png', { type: 'image/png' });
  const failingWith = (error: Error) => ({
    share: vi.fn().mockRejectedValue(error),
    canShare: () => true,
  });

  it('hands the image to the share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareImage(file, { share, canShare: () => true })).toBe('done');
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });

  it('treats closing the sheet as done', async () => {
    const closed = failingWith(new DOMException('Closed', 'AbortError'));
    expect(await shareImage(file, closed)).toBe('done');
  });

  it('asks for another tap when the browser says the last one is too old', async () => {
    const tooLate = failingWith(new DOMException('Too late', 'NotAllowedError'));
    expect(await shareImage(file, tooLate)).toBe('needs-tap');
  });

  it('passes on any other failure', async () => {
    await expect(shareImage(file, failingWith(new TypeError('No')))).rejects.toThrow('No');
  });
});

describe('copyShareText', () => {
  it('writes the text to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await copyShareText('hello', { writeText } as unknown as Navigator['clipboard']);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('throws when there is no clipboard', async () => {
    vi.stubGlobal('navigator', {});
    await expect(copyShareText('hello')).rejects.toThrow('Copy is not available');
    vi.unstubAllGlobals();
  });
});
