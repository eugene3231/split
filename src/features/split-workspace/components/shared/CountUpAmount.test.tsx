import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountUpAmount } from './CountUpAmount';

function allowMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('no-preference') }));
}

describe('CountUpAmount', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('jumps straight to a new amount when motion is not allowed', () => {
    const { rerender } = render(<CountUpAmount cents={500} currency="SGD" />);

    rerender(<CountUpAmount cents={1250} currency="SGD" />);

    expect(screen.getByText('$12.50')).toBeInTheDocument();
  });

  /** What is drawn over the real amount while it counts. */
  const shownIn = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('[data-counting]')?.dataset.counting;

  it('counts from the old amount to the new one, with the real amount in the page throughout', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    allowMotion();
    const { container, rerender } = render(<CountUpAmount cents={500} currency="SGD" />);

    rerender(<CountUpAmount cents={1250} currency="SGD" />);
    expect(shownIn(container)).toBe('$5.00');
    expect(container).toHaveTextContent('$12.50');

    act(() => vi.advanceTimersByTime(200));
    const midway = Number(shownIn(container)?.slice(1));
    expect(midway).toBeGreaterThan(5);
    expect(midway).toBeLessThan(12.5);
    expect(container).toHaveTextContent('$12.50');

    act(() => vi.advanceTimersByTime(400));
    expect(shownIn(container)).toBeUndefined();
  });

  it('never counts below where it started when a frame is older than the change', () => {
    allowMotion();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    const { container, rerender } = render(<CountUpAmount cents={500} currency="SGD" />);
    rerender(<CountUpAmount cents={1250} currency="SGD" />);

    act(() => frames[0](performance.now() - 5000));

    expect(shownIn(container)).toBe('$5.00');
  });

  it('shows the amount it first appears with straight away', () => {
    allowMotion();
    const { container } = render(<CountUpAmount cents={500} currency="SGD" />);

    expect(shownIn(container)).toBeUndefined();
  });
});
