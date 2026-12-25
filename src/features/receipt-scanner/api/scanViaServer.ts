import type { OcrResponse } from '@shared/types';
import { SCAN_PATH, scanResponseSchema } from '@shared/api/scan';
import { ScanError } from '@features/receipt-scanner/logic/scanError';
import {
  clearDeviceToken,
  loadDeviceToken,
  mintDeviceToken,
} from '@features/receipt-scanner/api/deviceToken';
import { readServerError } from '@features/receipt-scanner/api/serverError';
import { requestTurnstileToken } from '@features/receipt-scanner/stores/turnstileStore';

const SCAN_TIMEOUT_MS = 60_000;

let minting: Promise<string> | null = null;
let lastScan: Promise<unknown> = Promise.resolve();

/** `isCurrent` is asked just before sending: a photo removed during the wait costs no scan. */
export async function scanViaServer(
  file: File,
  apiUrl: string,
  isCurrent: () => boolean = () => true,
): Promise<OcrResponse> {
  const stored = loadDeviceToken();
  if (stored) {
    try {
      return await postScanInTurn(apiUrl, file, stored, isCurrent);
    } catch (error) {
      if (!isNeedsDevice(error)) throw error;
      clearDeviceToken();
    }
  }

  const fresh = await mintSharedPass(apiUrl);
  try {
    return await postScanInTurn(apiUrl, file, fresh, isCurrent);
  } catch (error) {
    throw isNeedsDevice(error) ? new ScanError('unknown') : error;
  }
}

function isNeedsDevice(error: unknown): boolean {
  return error instanceof ScanError && error.kind === 'needs-device';
}

/** A Turnstile token works once, so scans that start together wait for one mint. */
function mintSharedPass(apiUrl: string): Promise<string> {
  minting ??= requestTurnstileToken()
    .then((turnstileToken) => mintDeviceToken(apiUrl, turnstileToken))
    .finally(() => {
      minting = null;
    });
  return minting;
}

/** The server refuses a second scan from a pass while the first is running. */
function postScanInTurn(
  apiUrl: string,
  file: File,
  token: string,
  isCurrent: () => boolean,
): Promise<OcrResponse> {
  const scan = lastScan.then(() => {
    if (!isCurrent()) throw new ScanError('unknown');
    return postScan(apiUrl, file, token);
  });
  lastScan = scan.catch(() => undefined);
  return scan;
}

async function postScan(apiUrl: string, file: File, token: string): Promise<OcrResponse> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${SCAN_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        Authorization: `Bearer ${token}`,
      },
      body: file,
      signal: AbortSignal.timeout(SCAN_TIMEOUT_MS),
    });
  } catch {
    throw new ScanError('unreachable');
  }
  if (!response.ok) throw await readServerError(response);

  const body = scanResponseSchema.safeParse(await response.json().catch(() => null));
  if (!body.success) throw new ScanError('unknown');
  return body.data.receipt;
}
