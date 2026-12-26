import { describe, expect, it } from 'vitest';
import {
  resolveChargeLabel,
  type ReceiptCharges,
} from '@features/split-workspace/logic/chargeLabels';
import {
  amountCharge,
  disabledCharge,
  percentCharge,
} from '../../../tests/integration/testHelpers';

function charges(overrides: Partial<ReceiptCharges> = {}): ReceiptCharges {
  return {
    discount: disabledCharge,
    serviceCharge: disabledCharge,
    gst: disabledCharge,
    ...overrides,
  };
}

describe('resolveChargeLabel', () => {
  it('strips trailing zeros from percentage', () => {
    expect(resolveChargeLabel('gst', charges({ gst: percentCharge('9.00') }))).toBe(
      'GST / Tax (9%)',
    );
  });

  it('returns label with (%) when percent input is unparseable', () => {
    expect(resolveChargeLabel('discount', charges({ discount: percentCharge('abc') }))).toBe(
      'Discount (%)',
    );
  });

  it('returns the bare label for a fixed-amount charge', () => {
    expect(resolveChargeLabel('service', charges({ serviceCharge: amountCharge('5.00') }))).toBe(
      'Service Charge',
    );
  });

  it('reads each charge from its own setting', () => {
    const settings: ReceiptCharges = {
      discount: percentCharge('5'),
      serviceCharge: percentCharge('10'),
      gst: percentCharge('9'),
    };
    expect(resolveChargeLabel('discount', settings)).toBe('Discount (5%)');
    expect(resolveChargeLabel('service', settings)).toBe('Service Charge (10%)');
    expect(resolveChargeLabel('gst', settings)).toBe('GST / Tax (9%)');
  });

  it('names rounding without a setting', () => {
    expect(resolveChargeLabel('rounding', charges())).toBe('Rounding');
  });
});
