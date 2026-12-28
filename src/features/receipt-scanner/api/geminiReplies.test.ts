import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { analyzeReceiptWithGemini } from './geminiApi';
import { FakeRequest, requests } from './testHelpers';

/** What the person scanning is told for each reply, through the real request code. */
async function messageFor(reply: (request: FakeRequest) => void): Promise<string> {
  const scan = analyzeReceiptWithGemini(new File(['photo'], 'r.jpg'), 'key', 'gemini-2.5-flash');
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  reply(requests[0]);
  return scan.then(
    () => 'no error',
    (error: Error) => error.message,
  );
}

const googleError = (code: number, message: string) => JSON.stringify({ error: { code, message } });

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
});

afterEach(() => vi.unstubAllGlobals());

it.each([
  [400, 'API key not valid. Please pass a valid API key.'],
  [401, 'Request had invalid authentication credentials.'],
  [403, 'Requests from this referrer are blocked.'],
  [404, 'This model is no longer available.'],
  [429, 'You exceeded your current quota.'],
  [500, 'An internal error has occurred.'],
  [503, 'The model is overloaded. Please try again later.'],
])("a %i passes on Google's own reason", async (status, reason) => {
  expect(await messageFor((request) => request.answer(status, googleError(status, reason)))).toBe(
    reason,
  );
});

it.each<[string, number, string, string]>([
  ['an error without a reason', 500, '{}', 'Gemini request failed (500).'],
  ['an empty body', 200, '', 'Gemini returned an empty response.'],
  ['an empty error', 502, '  ', 'Gemini returned an empty response.'],
  ['a web page', 502, '<html>Bad Gateway</html>', 'Gemini returned non-JSON response.'],
  ['a body cut off half way', 200, '{"candidates": [', 'Gemini returned non-JSON response.'],
])('says what was wrong with %s', async (_, status, body, message) => {
  expect(await messageFor((request) => request.answer(status, body))).toBe(message);
});

// The browser gives one event, with no detail, for all of these.
it('says Gemini is out of reach when offline, cut off, or blocked before sending', async () => {
  expect(await messageFor((request) => request.onerror?.())).toBe(
    'Could not reach Gemini. Check your connection and scan again.',
  );
});
