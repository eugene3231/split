import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

declare const jsdom: { window: Window };

// From Node 25 on, Node's own storage globals hide jsdom's and don't work without a flag.
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(window, name, { configurable: true, value: jsdom.window[name] });
}

// jsdom doesn't implement scrollTo
window.scrollTo = () => {};

// jsdom doesn't implement HTMLCanvasElement.getContext
const fakeCanvasCtx = {
  fillStyle: '',
  textAlign: '',
  font: '',
  fillRect: () => {},
  drawImage: () => {},
  fillText: () => {},
  measureText: () => ({ width: 0 }),
} as unknown as CanvasRenderingContext2D;

HTMLCanvasElement.prototype.getContext = (() =>
  fakeCanvasCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

afterEach(() => {
  cleanup();
});
