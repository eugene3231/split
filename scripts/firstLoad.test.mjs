import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

// A stylesheet from a host that never answers leaves the page blank, for over two minutes in Chrome.
it('loads the page, its styles and its fonts from no other host', async () => {
  const otherHosts = /(https?:)?\/\/[\w-]+\.[\w.-]+/g;

  expect((await read('index.html')).match(otherHosts)).toBeNull();
  expect((await read('src/index.css')).match(otherHosts)).toBeNull();
});
