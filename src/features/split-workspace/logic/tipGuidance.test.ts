import { describe, expect, it } from 'vitest';
import { describeUsualTip, selectedTipPercent } from './tipGuidance';
import {
  amountCharge,
  disabledCharge,
  percentCharge,
} from '../../../tests/integration/testHelpers';

describe('describeUsualTip', () => {
  it.each([
    [1, 'For table service'],
    [5, 'For table service'],
    [6, 'For 6 or more people'],
    [12, 'For 6 or more people'],
  ])('tells %i people what is usual: %s', (partySize, start) => {
    expect(describeUsualTip({ partySize, serviceCharge: disabledCharge })).toMatch(start);
  });

  it('warns about a service charge before the group size', () => {
    expect(describeUsualTip({ partySize: 8, serviceCharge: amountCharge('12.00') })).toBe(
      'This receipt already has a service charge, which usually takes the place of a tip.',
    );
  });

  it('ignores a service charge that is switched on at zero', () => {
    expect(describeUsualTip({ partySize: 2, serviceCharge: percentCharge('0') })).toBe(
      'For table service in the US, 15–20% of the bill before tax is usual.',
    );
  });
});

describe('selectedTipPercent', () => {
  it.each([
    ['a preset', percentCharge('20'), '20'],
    ['a preset written with decimals', percentCharge('15.00'), '15'],
    ['another percent', percentCharge('17'), null],
    ['a fixed amount', amountCharge('20'), null],
  ])('reads %s', (_, tip, expected) => {
    expect(selectedTipPercent(tip)).toBe(expected);
  });
});
