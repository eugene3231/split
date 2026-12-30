import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';

// The real page and stylesheet, because the shield is made of nothing else.
const html = readFileSync('index.html', 'utf8');
const css = readFileSync('src/index.css', 'utf8').replace(/^@import .*$/m, '');

const element = (id: string) => document.getElementById(id) as HTMLElement;
const styleOf = (id: string) => getComputedStyle(element(id));

function pageState() {
  if (styleOf('page-shield').display !== 'none') return 'shield up';
  return styleOf('root').pointerEvents === 'none' ? 'blocked by the body' : 'takes taps';
}

function Dialogs({ open }: { open: string[] }) {
  return open.map((title) => (
    <ConfirmDialog
      key={title}
      title={title}
      confirmLabel="Yes"
      onCancel={() => {}}
      onConfirm={() => {}}
    >
      Sure?
    </ConfirmDialog>
  ));
}

function renderDialogs(...open: string[]) {
  const view = render(<Dialogs open={open} />, { container: element('root') });
  return {
    unmount: view.unmount,
    show: (...titles: string[]) => view.rerender(<Dialogs open={titles} />),
  };
}

describe('page shield', () => {
  beforeEach(() => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.replaceChildren(style);
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    // The build moves the script to the head, so it must not count as what follows `#root`.
    document.body.querySelector('script')?.remove();
    document.body.removeAttribute('style');
  });

  it('covers the page only while a dialog is open', () => {
    const { show } = renderDialogs();
    expect(pageState()).toBe('takes taps');

    show('Reset?');
    expect(pageState()).toBe('shield up');

    show();
    expect(pageState()).toBe('takes taps');
  });

  it.each([
    ['first', 'Second?'],
    ['second', 'First?'],
  ])('stays up until both of two dialogs close, the %s one first', (_, left) => {
    const { show } = renderDialogs('First?', 'Second?');

    show(left);
    expect(pageState()).toBe('shield up');

    show();
    expect(pageState()).toBe('takes taps');
  });

  it('goes when the whole app unmounts under an open dialog', () => {
    const { unmount } = renderDialogs('Reset?');

    unmount();

    expect(pageState()).toBe('takes taps');
  });

  it('comes and goes the same when something else styles the body', () => {
    document.body.style.cursor = 'wait';
    const { show } = renderDialogs('Reset?');
    document.body.style.overflow = 'hidden';
    expect(pageState()).toBe('shield up');

    show();

    expect(pageState()).toBe('takes taps');
  });

  it('leaves the body to block taps itself when its style is written another way', () => {
    document.body.setAttribute('style', 'pointer-events:none');

    expect(pageState()).toBe('blocked by the body');
  });

  it('ignores a property of another name that ends the same', () => {
    document.body.style.setProperty('--extension-pointer-events', 'none');

    expect(pageState()).toBe('takes taps');
  });

  // Tailwind's spacing rules watch `:last-child`, so Safari would restyle everything inside.
  it('keeps the app from being the last child of the body, open or closed', () => {
    expect(element('root').matches(':last-child')).toBe(false);
    renderDialogs('Reset?');

    expect(element('root').matches(':last-child')).toBe(false);
    expect(styleOf('root').pointerEvents).toBe('auto');
  });
});
