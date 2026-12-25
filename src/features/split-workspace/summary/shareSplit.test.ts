import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDownloadFilename,
  buildSplitShareText,
  copyShareText,
  getShareSupport,
  shareText,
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
});

describe('getShareSupport', () => {
  it('returns native when navigator.share is available', () => {
    expect(
      getShareSupport({
        share: vi.fn(),
        canShare: vi.fn(() => true),
        clipboard: {} as Navigator['clipboard'],
      }),
    ).toBe('native');
  });

  it('returns native when navigator.share exists but canShare is absent', () => {
    expect(
      getShareSupport({
        share: vi.fn(),
        canShare: undefined as unknown as Navigator['canShare'],
        clipboard: {} as Navigator['clipboard'],
      }),
    ).toBe('native');
  });

  it('returns fallback when navigator.share is unavailable', () => {
    expect(getShareSupport(undefined)).toBe('fallback');
  });
});

describe('shareText', () => {
  it('calls navigator.share with text and returns native', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);

    const result = await shareText('hello', {
      share,
      canShare: vi.fn(),
      clipboard: { writeText } as unknown as Navigator['clipboard'],
    });

    expect(result).toBe('native');
    expect(share).toHaveBeenCalledWith({ text: 'hello' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('falls back to clipboard when navigator.share is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    const result = await shareText('hello', {
      share: undefined as unknown as Navigator['share'],
      canShare: vi.fn(),
      clipboard: { writeText } as unknown as Navigator['clipboard'],
    });

    expect(result).toBe('fallback');
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('re-throws AbortError', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('User cancelled', 'AbortError'));

    await expect(
      shareText('hello', {
        share,
        canShare: vi.fn(),
        clipboard: {} as Navigator['clipboard'],
      }),
    ).rejects.toThrow('User cancelled');
  });

  it('falls back to clipboard when share throws non-AbortError', async () => {
    const share = vi.fn().mockRejectedValue(new TypeError('not supported'));
    const writeText = vi.fn().mockResolvedValue(undefined);

    const result = await shareText('hello', {
      share,
      canShare: vi.fn(),
      clipboard: { writeText } as unknown as Navigator['clipboard'],
    });

    expect(result).toBe('fallback');
    expect(writeText).toHaveBeenCalledWith('hello');
  });
});

describe('copyShareText', () => {
  it('writes the text to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    await copyShareText('hello', {
      share: vi.fn(),
      canShare: vi.fn(() => false),
      clipboard: { writeText } as unknown as Navigator['clipboard'],
    });

    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('throws when clipboard is not available', async () => {
    await expect(
      copyShareText('hello', {
        share: vi.fn(),
        canShare: vi.fn(() => false),
        clipboard: undefined as unknown as Navigator['clipboard'],
      }),
    ).rejects.toThrow('Copy is not available');
  });
});
