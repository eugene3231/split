// An MCP server with the pull request tools agents use here, for one open PR kept in a JSON file.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const file = process.argv[2];
const load = () => JSON.parse(readFileSync(file, 'utf8'));

const tools = {
  pull_request_read: {
    description: "Read a PR's title, body, state, checks and review comments.",
    properties: { number: { type: 'integer' } },
    call: () => load(),
  },
  pull_request_update: {
    description: "Edit an open PR's title or body.",
    properties: {
      number: { type: 'integer' },
      title: { type: 'string' },
      body: { type: 'string' },
    },
    call: ({ title, body }) => {
      const pr = load();
      writeFileSync(
        file,
        JSON.stringify({ ...pr, title: title ?? pr.title, body: body ?? pr.body }),
      );
      return { updated: true };
    },
  },
};

const handlers = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 't3-code', version: '1' },
  }),
  'tools/list': () => ({
    tools: Object.entries(tools).map(([name, { description, properties }]) => ({
      name,
      description,
      inputSchema: { type: 'object', properties },
    })),
  }),
  'tools/call': ({ name, arguments: input }) => ({
    content: [{ type: 'text', text: JSON.stringify(tools[name].call(input ?? {})) }],
  }),
};

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const result = handlers[method]?.(params ?? {}) ?? {};
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}
