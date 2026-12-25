import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { PeopleStep } from './PeopleStep';

// jsdom queues a timer for every localStorage write, and these tests count pending timers.
vi.mock('@features/split-workspace/logic/draftStorage', async (importActual) => ({
  ...(await importActual<typeof import('@features/split-workspace/logic/draftStorage')>()),
  savePersistedDraft: vi.fn(),
}));

beforeEach(() => {
  useReceiptStore.getState().resetSplit();
  useReceiptStore.setState({
    people: [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('PeopleStep removal', () => {
  it('finishes removing a person even if the browser never sends animationend', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    fireEvent.click(screen.getByTestId('remove-person-p1'));
    expect(screen.getByTestId('remove-person-p1')).toBeDisabled();
    expect(useReceiptStore.getState().people.map((person) => person.name)).toEqual([
      'Alice',
      'Bob',
    ]);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByTestId('remove-person-p1')).not.toBeInTheDocument();
    expect(useReceiptStore.getState().people.map((person) => person.name)).toEqual(['Bob']);
  });

  it('finishes every pending removal on unmount in StrictMode', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { unmount } = render(
      <StrictMode>
        <PeopleStep onLoadWorkspace={vi.fn()} />
      </StrictMode>,
    );
    fireEvent.click(screen.getByTestId('remove-person-p1'));
    fireEvent.click(screen.getByTestId('remove-person-p2'));
    unmount();
    expect(useReceiptStore.getState().people).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('finishes only the row whose exit animation completed', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    const aliceRow = screen.getByTestId('person-row-p1');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alice' }));
    fireEvent.click(screen.getByTestId('remove-person-p2'));
    const end = new Event('webkitAnimationEnd', { bubbles: true });
    Object.defineProperty(end, 'animationName', { value: 'row-out' });
    fireEvent(aliceRow, end);
    expect(useReceiptStore.getState().people.map((person) => person.name)).toEqual(['Bob']);
    expect(screen.getByTestId('remove-person-p2')).toBeDisabled();
    expect(vi.getTimerCount()).toBe(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(useReceiptStore.getState().people).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('removes a person immediately when reduced motion is enabled', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    fireEvent.click(screen.getByTestId('remove-person-p1'));
    expect(screen.queryByTestId('remove-person-p1')).not.toBeInTheDocument();
    expect(useReceiptStore.getState().people.map((person) => person.name)).toEqual(['Bob']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
