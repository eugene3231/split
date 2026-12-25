import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type {
  BreakdownRow,
  PersonBreakdown,
  PersonBreakdownBody,
} from '@features/split-workspace/summary/breakdown/types';
import { PersonBreakdownCard } from './PersonBreakdownCard';

function breakdown(body: PersonBreakdownBody): PersonBreakdown {
  return {
    person: { id: 'alice', name: 'Alice' },
    colorIndex: 0,
    headerLabel: 'Total',
    totalCents: 1200,
    currency: 'SGD',
    qrDataUrl: 'data:image/png;base64,qr',
    body,
  };
}

function lunch(rows: BreakdownRow[], showTitle = true): PersonBreakdownBody {
  return {
    kind: 'sections',
    sections: [{ id: 'lunch', title: 'Lunch', showTitle, totalCents: 1200, currency: 'SGD', rows }],
  };
}

const laksa: BreakdownRow = {
  kind: 'item',
  id: 'laksa',
  label: 'Laksa',
  amountCents: 1200,
  currency: 'SGD',
};

function openCard() {
  fireEvent.click(screen.getByRole('button', { name: 'Alice' }));
}

function follows(later: Element, earlier: Element) {
  return Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe('PersonBreakdownCard', () => {
  it('shows only the name and total until it is opened', () => {
    render(<PersonBreakdownCard breakdown={breakdown(lunch([laksa]))} />);
    const toggle = screen.getByRole('button', { name: 'Alice' });
    expect(screen.getByRole('heading', { name: 'Alice' })).toBeInTheDocument();
    expect(screen.getByText('$12.00')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Laksa')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Laksa')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByText('Laksa')).not.toBeInTheDocument();
  });

  it('ends with the PayNow QR, after the items, as the PNG does', () => {
    render(<PersonBreakdownCard breakdown={breakdown(lunch([laksa]))} />);
    openCard();

    expect(follows(screen.getByAltText('PayNow QR for Alice'), screen.getByText('Laksa'))).toBe(
      true,
    );
  });

  it('puts a note under the name of its item', () => {
    render(
      <PersonBreakdownCard breakdown={breakdown(lunch([{ ...laksa, note: "Alice's treat" }]))} />,
    );
    openCard();

    expect(screen.getByText("Alice's treat").parentElement).toHaveTextContent(/^Laksa/);
  });

  it('leaves out the receipt heading when the section has none', () => {
    const { rerender } = render(<PersonBreakdownCard breakdown={breakdown(lunch([laksa]))} />);
    openCard();
    expect(screen.getByText('Lunch')).toBeInTheDocument();

    rerender(<PersonBreakdownCard breakdown={breakdown(lunch([laksa], false))} />);
    expect(screen.queryByText('Lunch')).not.toBeInTheDocument();
    expect(screen.getByText('Laksa')).toBeInTheDocument();
  });

  it('shows a section’s rows in the order the breakdown lists them', () => {
    const rows: BreakdownRow[] = [
      laksa,
      { kind: 'item', id: 'tea', label: 'Tea', amountCents: 250, currency: 'SGD' },
      { kind: 'rule' },
      {
        kind: 'charge',
        charge: 'discount',
        label: 'Discount',
        amountCents: 100,
        sign: 'minus',
        currency: 'SGD',
      },
      {
        kind: 'charge',
        charge: 'gst',
        label: 'GST / Tax (9%)',
        amountCents: 99,
        sign: 'plus',
        currency: 'SGD',
      },
    ];
    render(<PersonBreakdownCard breakdown={breakdown(lunch(rows))} />);
    openCard();

    const shown = ['Laksa', 'Tea', 'Discount', 'GST / Tax (9%)'].map((label) =>
      screen.getByText(label),
    );
    shown.slice(1).forEach((row, index) => expect(follows(row, shown[index])).toBe(true));
    expect(screen.getByText('−$1.00')).toBeInTheDocument();
    expect(screen.getByText('+$0.99')).toBeInTheDocument();
  });

  it('says so when the person has nothing', () => {
    render(
      <PersonBreakdownCard
        breakdown={breakdown({ kind: 'empty', message: 'No items assigned.' })}
      />,
    );
    openCard();

    expect(screen.getByText('No items assigned.')).toBeInTheDocument();
  });
});
