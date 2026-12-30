import { vi } from 'vitest';

/** Every request a test has sent. Empty it in `beforeEach`. */
export const requests: FakeRequest[] = [];

/** Stands in for XMLHttpRequest, so a test decides what the network does. */
export class FakeRequest {
  upload: { onprogress: (() => void) | null } = { onprogress: null };
  onprogress: (() => void) | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = '';
  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn();
  abort = vi.fn(() => this.onabort?.());
  constructor() {
    requests.push(this);
  }
  answer(status: number, body: string) {
    this.status = status;
    this.responseText = body;
    this.onload?.();
  }
}
