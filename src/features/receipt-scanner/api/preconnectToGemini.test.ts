import { expect, it } from 'vitest';
import { preconnectToGemini } from './preconnectToGemini';

it('asks the browser for a new connection on every call, and leaves nothing on the page', () => {
  const observer = new MutationObserver(() => {});
  observer.observe(document.head, { childList: true });

  preconnectToGemini();
  preconnectToGemini();

  const links = observer
    .takeRecords()
    .flatMap((record) => [...record.addedNodes] as HTMLLinkElement[])
    .map(({ rel, href, crossOrigin }) => ({ rel, href, crossOrigin }));
  const link = {
    rel: 'preconnect',
    href: 'https://generativelanguage.googleapis.com/',
    crossOrigin: 'anonymous',
  };
  expect(links).toEqual([link, link]);
  expect(document.head.querySelector('link[rel="preconnect"]')).toBeNull();
});
