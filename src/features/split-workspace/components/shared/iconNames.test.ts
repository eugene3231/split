import { expect, it } from 'vitest';
import indexHtml from '../../../../../index.html?raw';
import { ICON_NAMES } from './iconNames';

// Google answers 200 whatever the list says, and a missing icon shows as its name in words.
it('asks Google for exactly the icons the app draws, in the order Google requires', () => {
  const href = new DOMParser()
    .parseFromString(indexHtml, 'text/html')
    .querySelector('link[href*="Material+Symbols+Outlined"]')
    ?.getAttribute('href');

  const requested = new URL(href ?? '').searchParams.get('icon_names')?.split(',');

  expect(requested).toEqual([...ICON_NAMES].sort());
});
