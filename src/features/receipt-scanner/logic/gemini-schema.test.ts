import { expect, it } from 'vitest';
import { GEMINI_RECEIPT_RESPONSE_SCHEMA } from './gemini-schema';

/** The parts of `Schema` in Gemini's API that Split uses. Gemini answers 400 to any it does not know. */
const GEMINI_FIELDS = ['description', 'items', 'nullable', 'properties', 'required', 'type'];

interface SentSchema {
  type?: unknown;
  properties?: Record<string, SentSchema>;
  items?: SentSchema;
}

function withNested(schema: SentSchema): SentSchema[] {
  const nested = [
    ...Object.values(schema.properties ?? {}),
    ...(schema.items ? [schema.items] : []),
  ];
  return [schema, ...nested.flatMap(withNested)];
}

const sent = withNested(JSON.parse(JSON.stringify(GEMINI_RECEIPT_RESPONSE_SCHEMA)) as SentSchema);

it('sends Gemini only the schema fields it knows', () => {
  const fields = new Set(sent.flatMap((schema) => Object.keys(schema)));

  expect([...fields].sort()).toEqual(GEMINI_FIELDS);
});

it('gives every value one type, because Gemini rejects a list of them', () => {
  expect(sent.map((schema) => typeof schema.type)).toEqual(sent.map(() => 'string'));
});

it('lets the model leave a value it cannot read empty', () => {
  expect(GEMINI_RECEIPT_RESPONSE_SCHEMA.properties?.total).toMatchObject({
    type: 'number',
    nullable: true,
  });
});
