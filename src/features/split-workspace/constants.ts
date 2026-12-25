import type { ChargeState } from '@shared/types';

export const defaultDiscountState: ChargeState = {
  enabled: false,
  mode: 'percent',
  amountInput: '',
  percentInput: '',
  detectedConfidence: null,
  detectedSource: null,
};

// Service charge and GST start off, because a typed bill may not have them. A scan switches on
// what it finds. The usual Singapore rates are ready for when one is switched on.
export const defaultServiceChargeState: ChargeState = {
  enabled: false,
  mode: 'percent',
  amountInput: '',
  percentInput: '10',
  detectedConfidence: null,
  detectedSource: null,
};

export const defaultGstState: ChargeState = {
  enabled: false,
  mode: 'percent',
  amountInput: '',
  percentInput: '9',
  detectedConfidence: null,
  detectedSource: null,
};

export const defaultTipState: ChargeState = {
  enabled: false,
  mode: 'percent',
  amountInput: '',
  percentInput: '',
  detectedConfidence: null,
  detectedSource: null,
};

export const LOCAL_STORAGE_DRAFT_KEY = 'split:receipt-draft:v1';
export const LOCAL_STORAGE_OCR_SETTINGS_KEY = 'split:ocr-settings:v1';
export const LOCAL_STORAGE_WIZARD_STATE_KEY = 'split:simple-wizard-state:v1';
export const SESSION_STORAGE_GEMINI_API_KEY = 'split:gemini-api-key:session';
export const LOCAL_STORAGE_EXCHANGE_RATES_KEY = 'split:exchange-rates:v1';
export const LOCAL_STORAGE_SAVED_GROUPS_KEY = 'split:saved-groups:v1';
