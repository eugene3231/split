import { expect, it } from 'vitest';
import { GEMINI_RECEIPT_RESPONSE_SCHEMA } from './gemini-schema';

it('sends Gemini a schema without the fields it rejects', () => {
  const sent = JSON.stringify(GEMINI_RECEIPT_RESPONSE_SCHEMA);

  expect(sent).toContain('"items"');
  expect(sent).not.toContain('additionalProperties');
  expect(sent).not.toContain('$schema');
});
