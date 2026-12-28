import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeReceiptWithGemini } from './geminiApi';
import { postToGemini } from './postToGemini';

vi.mock('./postToGemini', () => ({ postToGemini: vi.fn() }));

function createFile(): File {
  return new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });
}

function stubReply(body: string, status = 200) {
  vi.mocked(postToGemini).mockResolvedValue({ ok: status === 200, status, body });
}

/** A successful reply in which the model wrote this text. */
function stubGeminiText(text: string) {
  stubReply(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
}

describe('analyzeReceiptWithGemini', () => {
  it('sends the API key via the x-goog-api-key header, never the URL', async () => {
    stubGeminiText(
      JSON.stringify({
        items: [{ description: 'Chicken Rice', amount: 8.5 }],
        subtotal: 8.5,
        total: 8.5,
        detected: {
          gst: { enabled: null, amount: null, percent: null, confidence: null, source: null },
          serviceCharge: {
            enabled: null,
            amount: null,
            percent: null,
            confidence: null,
            source: null,
          },
        },
        warnings: [],
      }),
    );

    await analyzeReceiptWithGemini(createFile(), 'secret-key', 'gemini-2.5-flash');

    const [{ url, headers }] = vi.mocked(postToGemini).mock.calls[0];
    expect(url).not.toContain('key=');
    expect(headers['x-goog-api-key']).toBe('secret-key');
  });

  it('labels a HEIC photo that came with no type as HEIC, not JPEG', async () => {
    stubReply('');

    await analyzeReceiptWithGemini(new File(['x'], 'IMG_0042.HEIC'), 'k', 'm').catch(() => {});

    const [{ body }] = vi.mocked(postToGemini).mock.lastCall!;
    expect(JSON.parse(body).contents[0].parts[1].inlineData.mimeType).toBe('image/heic');
  });

  it('throws when Gemini response is empty or not parseable', async () => {
    stubReply('');
    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Gemini returned an empty response.',
    );

    stubGeminiText('not-json');
    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Gemini output was not valid JSON.',
    );
  });

  it('propagates Gemini API errors', async () => {
    stubReply(JSON.stringify({ error: { message: 'Invalid API key' } }), 400);

    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Invalid API key',
    );
  });

  it('passes on the reason when the request itself fails', async () => {
    vi.mocked(postToGemini).mockRejectedValue(new Error('Network error'));

    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Network error',
    );
  });

  it('parses valid Gemini output into normalized OCR payload', async () => {
    stubGeminiText(
      JSON.stringify({
        items: [
          { description: '  Chicken Rice  ', amount: 8.5 },
          { description: '', amount: 3.2 },
        ],
        subtotal: 8.5,
        total: 9.27,
        detected: {
          gst: { enabled: false, amount: null, percent: 9, confidence: 1.4, source: null },
          serviceCharge: {
            enabled: true,
            amount: null,
            percent: 10,
            confidence: 0.8,
            source: 'receipt',
          },
        },
        warnings: ['Low confidence'],
      }),
    );

    const result = await analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash');

    expect(result.items).toEqual([{ description: 'Chicken Rice', amount: 8.5 }]);
    expect(result.subtotal).toBe(8.5);
    expect(result.total).toBe(9.27);
    expect(result.detected.gst).toEqual({
      enabled: true,
      amount: null,
      percent: 9,
      confidence: 1,
      source: 'gemini',
    });
    expect(result.detected.serviceCharge).toEqual({
      enabled: true,
      amount: null,
      percent: 10,
      confidence: 0.8,
      source: 'receipt',
    });
    expect(result.warnings).toEqual(['Low confidence']);
  });

  it('adds fallback warning when no line items are returned', async () => {
    stubGeminiText(
      JSON.stringify({
        items: [],
        subtotal: null,
        total: null,
        detected: {
          gst: { enabled: null, amount: null, percent: null, confidence: null, source: null },
          serviceCharge: {
            enabled: null,
            amount: null,
            percent: null,
            confidence: null,
            source: null,
          },
        },
        warnings: [],
      }),
    );

    const result = await analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash');
    expect(result.items).toEqual([]);
    expect(result.warnings).toContain(
      'Gemini did not return line items confidently. Add/edit items manually.',
    );
  });

  it('throws when Gemini response has no candidates/content', async () => {
    stubReply(JSON.stringify({ candidates: [] }));

    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Gemini response did not include extractable content.',
    );
  });

  it('throws when Gemini returns valid JSON that does not match the receipt schema', async () => {
    stubGeminiText(JSON.stringify({ random: 'data' }));

    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Gemini response did not match expected schema.',
    );
  });

  it('throws when Gemini response body is not valid JSON at all', async () => {
    stubReply('this is not json');

    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Gemini returned non-JSON response.',
    );
  });
});

describe('fileToBase64 error handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects when FileReader fires an error', async () => {
    vi.stubGlobal(
      'FileReader',
      class {
        onerror: (() => void) | null = null;
        onload: (() => void) | null = null;
        readAsDataURL() {
          Promise.resolve().then(() => this.onerror?.());
        }
      },
    );

    await expect(analyzeReceiptWithGemini(createFile(), 'abc', 'gemini-2.5-flash')).rejects.toThrow(
      'Failed to read receipt file',
    );
  });
});
