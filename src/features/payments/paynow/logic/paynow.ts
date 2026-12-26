// Builds the text inside a PayNow QR code, to the MAS SGQR specification (EMVCo Merchant-Presented QR).

/** CRC16-CCITT (poly 0x1021, init 0xFFFF) — required by the SGQR spec. */
function crc16(str: string): number {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/** Encode a single EMVCo TLV field: ID (2 chars) + length (2 chars, zero-padded) + value. */
function tlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return id + len + value;
}

/** Takes `+6591234567`, `6591234567` or `91234567`; null for anything but a Singapore mobile. */
export function normalizeMobile(raw: string): string | null {
  const stripped = raw.replace(/[\s\-()]/g, '');

  let digits: string;

  if (stripped.startsWith('+65')) {
    digits = stripped.slice(3);
  } else if (stripped.startsWith('65') && stripped.length === 10) {
    digits = stripped.slice(2);
  } else {
    digits = stripped;
  }

  if (!/^[89]\d{7}$/.test(digits)) {
    return null;
  }

  return `+65${digits}`;
}

/** `amountCents` is in SGD. */
export function buildPaynowString(mobile: string, amountCents: number): string {
  const normalised = normalizeMobile(mobile);
  if (!normalised) {
    throw new Error(`Invalid PayNow mobile number: "${mobile}"`);
  }

  const amount = (amountCents / 100).toFixed(2);

  // ID 26 — Merchant Account Information (PayNow-specific sub-TLVs)
  const merchantAccountInfo = tlv(
    '26',
    tlv('00', 'SG.PAYNOW') + // GUID
      tlv('01', '0') + // Proxy type: 0 = mobile
      tlv('02', normalised) + // Proxy value
      tlv('03', '0'), // Amount editable: 0 = fixed
  );

  // The checksum covers everything before it, its own id and length included.
  const payloadWithoutCrc =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', '12') + // Point of Initiation: 12 = dynamic
    merchantAccountInfo +
    tlv('53', '702') + // Transaction Currency: 702 = SGD
    tlv('54', amount) + // Transaction Amount
    tlv('60', 'Singapore') + // Merchant City
    '6304'; // CRC field ID + length

  const checksum = crc16(payloadWithoutCrc).toString(16).toUpperCase().padStart(4, '0');
  return payloadWithoutCrc + checksum;
}
