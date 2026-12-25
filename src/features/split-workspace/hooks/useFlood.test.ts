import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFlood } from './useFlood';

const renderFlood = (color: string) =>
  renderHook((props) => useFlood(props.color), { initialProps: { color } });

describe('useFlood', () => {
  it('starts on its colour with nothing to flood from', () => {
    expect(renderFlood('teal').result.current).toEqual({ from: 'teal', to: 'teal', id: 0 });
  });

  it('floods from the colour before, once for each change', () => {
    const { result, rerender } = renderFlood('teal');

    rerender({ color: 'orange' });
    expect(result.current).toEqual({ from: 'teal', to: 'orange', id: 1 });

    rerender({ color: 'orange' });
    expect(result.current.id).toBe(1);

    rerender({ color: 'blue' });
    expect(result.current).toEqual({ from: 'orange', to: 'blue', id: 2 });
  });
});
