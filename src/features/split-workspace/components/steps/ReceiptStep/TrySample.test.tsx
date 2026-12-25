import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { useSavedGroupsStore } from '@features/split-workspace/stores/savedGroupsStore';
import { makeItem, makeReceipt } from '../../../../../tests/integration/testHelpers';
import { TrySample } from './TrySample';

beforeEach(() => {
  window.localStorage.clear();
  useReceiptStore.getState().resetSplit();
  useSavedGroupsStore.setState({ groups: [] });
});

describe('TrySample', () => {
  it('loads Lunch for 3 from a blank split', () => {
    const onLoadWorkspace = vi.fn();
    render(<TrySample onLoadWorkspace={onLoadWorkspace} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try the Lunch for 3 sample' }));

    expect(onLoadWorkspace.mock.calls[0][0].people).toHaveLength(3);
  });

  it('is not offered once someone is added', () => {
    render(<TrySample onLoadWorkspace={vi.fn()} />);

    act(() => useReceiptStore.getState().addPeople(['Ana']));

    expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
  });

  it('is not offered over a receipt with items on it, even with nobody in the split', () => {
    useReceiptStore.setState({
      receipts: [makeReceipt({ id: 'r1', items: [makeItem({ name: 'Laksa' })] })],
      activeReceiptId: 'r1',
    });
    render(<TrySample onLoadWorkspace={vi.fn()} />);

    expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
  });

  it('is not offered to someone with saved groups', () => {
    useSavedGroupsStore.setState({ groups: [{ id: 'g1', name: 'Housemates', names: ['Ana'] }] });
    render(<TrySample onLoadWorkspace={vi.fn()} />);

    expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
  });
});
