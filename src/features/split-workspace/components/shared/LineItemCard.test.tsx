import type { ComponentProps } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { parseCurrencyToCents } from '@shared/logic/core/money';
import type { EditableItem } from '@shared/types';
import { disabledCharge, makeItem } from '../../../../tests/integration/testHelpers';
import { LineItemCard } from './LineItemCard';

const item = makeItem({
  name: 'Pan Seared Barramundi',
  amountInput: '270000.00',
  discountPercentInput: '10.50',
});

function Card(props: Partial<ComponentProps<typeof LineItemCard>>) {
  return (
    <LineItemCard
      item={item}
      discount={disabledCharge}
      currency="SGD"
      onUpdate={() => {}}
      onRemove={() => {}}
      {...props}
    />
  );
}

it('writes the price the way the receipt currency is written', () => {
  render(<Card currency="IDR" />);

  expect(screen.getByRole('textbox', { name: 'Price' })).toHaveValue('270,000');
  expect(screen.getByRole('textbox', { name: 'Price' }).previousElementSibling).toHaveTextContent(
    'Rp',
  );
  expect(screen.getByRole('textbox', { name: 'Discount percent' })).toHaveValue('10.5');
});

it('shows a dollar placeholder with cents and a rupiah one without', () => {
  const empty = { ...item, amountInput: '' };
  const { rerender } = render(<Card item={empty} />);
  expect(screen.getByRole('textbox', { name: 'Price' })).toHaveAttribute('placeholder', '0.00');

  rerender(<Card item={empty} currency="IDR" />);
  expect(screen.getByRole('textbox', { name: 'Price' })).toHaveAttribute('placeholder', '0');
});

it('saves the typed price as typed', () => {
  const onUpdate = vi.fn();
  render(<Card onUpdate={onUpdate} />);
  const input = screen.getByRole('textbox', { name: 'Price' });

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '12.5' } });

  const updater = onUpdate.mock.calls[0]![0] as (current: EditableItem) => EditableItem;
  expect(updater(item).amountInput).toBe('12.5');
});

it.each([
  { currency: 'IDR', price: '125000', edits: ['125,00'], reads: 12_500 },
  { currency: 'IDR', price: '125000', edits: ['125,', '125,5'], reads: 1_255 },
  { currency: 'SGD', price: '1250', edits: ['1,250', '1,25'], reads: 125 },
  { currency: 'SGD', price: '1250', edits: ['12,50'], reads: 12.5 },
  { currency: 'SGD', price: '1250', edits: ['8', '8,', '8,5'], reads: 8.5 },
] as const)('reads $currency $price edited to $edits as $reads', (edit) => {
  const onUpdate = vi.fn();
  render(
    <Card
      item={{ ...item, amountInput: edit.price }}
      currency={edit.currency}
      onUpdate={onUpdate}
    />,
  );
  const input = screen.getByRole('textbox', { name: 'Price' });

  fireEvent.focus(input);
  for (const value of edit.edits) fireEvent.change(input, { target: { value } });

  const updater = onUpdate.mock.lastCall![0] as (current: EditableItem) => EditableItem;
  expect(parseCurrencyToCents(updater(item).amountInput)).toBe(edit.reads * 100);
});
