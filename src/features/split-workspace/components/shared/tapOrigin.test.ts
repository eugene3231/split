import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLastTap, useTapOrigin } from './tapOrigin';

const tapProperties = () => {
  const { style } = document.documentElement;
  return [style.getPropertyValue('--tap-x'), style.getPropertyValue('--tap-y')];
};

function addButton() {
  const button = document.createElement('button');
  button.getBoundingClientRect = () => new DOMRect(100, 200, 40, 20);
  document.body.append(button);
  return button;
}

describe('useTapOrigin', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('remembers where a tap landed', () => {
    renderHook(() => useTapOrigin());

    fireEvent.click(addButton(), { detail: 1, clientX: 104, clientY: 206 });

    expect(getLastTap()).toEqual({ x: 104, y: 206 });
    expect(tapProperties()).toEqual(['104px', '206px']);
  });

  it('uses the middle of the button for a click made with the keyboard', () => {
    renderHook(() => useTapOrigin());

    fireEvent.click(addButton(), { detail: 0 });

    expect(getLastTap()).toEqual({ x: 120, y: 210 });
  });

  it('hears a tap whose handler stops it from bubbling', () => {
    renderHook(() => useTapOrigin());
    const button = addButton();
    button.addEventListener('click', (event) => event.stopPropagation());

    fireEvent.click(button, { detail: 1, clientX: 7, clientY: 9 });

    expect(getLastTap()).toEqual({ x: 7, y: 9 });
  });

  it('stops listening once the workspace is gone', () => {
    const { unmount } = renderHook(() => useTapOrigin());
    const button = addButton();
    fireEvent.click(button, { detail: 1, clientX: 1, clientY: 2 });

    unmount();
    fireEvent.click(button, { detail: 1, clientX: 50, clientY: 60 });

    expect(getLastTap()).toEqual({ x: 1, y: 2 });
  });
});
