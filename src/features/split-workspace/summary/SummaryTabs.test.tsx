import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SummaryTabs } from './SummaryTabs';
import type { Receipt } from '@shared/types';

const makeReceipt = (id: string, name: string): Receipt =>
  ({
    id,
    name,
    items: [],
    discount: {
      enabled: false,
      mode: 'percent',
      amountInput: '',
      percentInput: '',
      detectedConfidence: null,
      detectedSource: null,
    },
    serviceCharge: {
      enabled: false,
      mode: 'percent',
      amountInput: '',
      percentInput: '',
      detectedConfidence: null,
      detectedSource: null,
    },
    gst: {
      enabled: false,
      mode: 'percent',
      amountInput: '',
      percentInput: '',
      detectedConfidence: null,
      detectedSource: null,
    },
    receiptTotalInput: '',
    roundingInput: '',
    currency: 'SGD',
    exchangeRateOverride: null,
  }) as Receipt;

describe('SummaryTabs', () => {
  it('omits the total tab for a single receipt', () => {
    render(
      <SummaryTabs
        receipts={[makeReceipt('r1', 'Dinner')]}
        activeTab="r1"
        onTabChange={vi.fn()}
        onRenameReceipt={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('summary-tab-total')).toBeNull();
    expect(screen.getByTestId('summary-tab-receipt-0')).toHaveTextContent('Dinner');
  });

  it('calls onTabChange when the total tab is clicked', () => {
    const onTabChange = vi.fn();
    const receipts = [makeReceipt('r1', 'Dinner'), makeReceipt('r2', 'Lunch')];
    render(
      <SummaryTabs
        receipts={receipts}
        activeTab="r1"
        onTabChange={onTabChange}
        onRenameReceipt={vi.fn()}
      />,
    );

    expect(screen.getByTestId('summary-tab-receipt-0')).toHaveAttribute('aria-selected', 'true');
    fireEvent.mouseDown(screen.getByTestId('summary-tab-total'));
    expect(onTabChange).toHaveBeenCalledWith('total');
  });

  it('renames the receipt whose tab was edited, without switching tabs', () => {
    const onTabChange = vi.fn();
    const onRenameReceipt = vi.fn();
    const receipts = [makeReceipt('r1', 'Dinner'), makeReceipt('r2', 'Lunch')];
    render(
      <SummaryTabs
        receipts={receipts}
        activeTab="r1"
        onTabChange={onTabChange}
        onRenameReceipt={onRenameReceipt}
      />,
    );

    fireEvent.doubleClick(screen.getByTestId('summary-tab-receipt-0'));
    const input = screen.getByDisplayValue('Dinner');
    fireEvent.change(input, { target: { value: 'Team Dinner' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onRenameReceipt).toHaveBeenCalledWith('r1', 'Team Dinner');
    expect(onTabChange).not.toHaveBeenCalled();
    expect(screen.queryByDisplayValue('Team Dinner')).not.toBeInTheDocument();
  });
});
