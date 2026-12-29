import { itemsScreen } from '../lib/itemsScreen.mjs';

const LONG_NAME = 'Maximilianaconstantina';
const LONG_RECEIPT = 'The Extremely Long Dinner Receipt Name At Marina Bay Sands';
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const notDetected = { enabled: false, amount: null, percent: null, confidence: null, source: '' };
const SCANNED = {
  items: Array.from({ length: 24 }, (_, index) => ({ description: `Dish ${index}`, amount: 12 })),
  subtotal: 288,
  total: 288,
  detected: { gst: notDetected, serviceCharge: notDetected },
  warnings: [],
};

/** Long person and receipt names fit the Items header at every width, and stay on screen. */
export default async function itemsLongNames({ page, step, assert, evidenceDir }) {
  const { viewport, capture, boxInViewport, scroll, section, assertWhose } = itemsScreen({
    page,
    assert,
    evidenceDir,
  });

  // Typing 24 rows took longer than the rest of the journey. Gemini is answered by page.route.
  const scanItems = async () => {
    await page.route('https://generativelanguage.googleapis.com/**', (route) =>
      route.fulfill({
        json: { candidates: [{ content: { parts: [{ text: JSON.stringify(SCANNED) }] } }] },
      }),
    );
    await page.getByRole('button', { name: 'Add key' }).click();
    const dialog = page.getByRole('dialog', { name: 'Gemini API key' });
    await dialog
      .getByRole('textbox', { name: 'API key', exact: true })
      .fill('AIza-verify-not-a-real-key');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page
      .getByTestId('receipt-file-input')
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PHOTO });
    await page.getByTestId('scan-receipt-btn').click();
    await page.getByRole('button', { name: 'Scan again' }).waitFor();
    assert.equal(await page.getByPlaceholder('Item name').count(), SCANNED.items.length);
  };
  const assertHeaderFits = async (receipt) => {
    const header = section(receipt);
    const name = await boxInViewport(header.getByRole('heading', { level: 2 }), 'the name');
    const left = await boxInViewport(header.getByText(/^\d+ left$/), 'the left pill');
    const evenly = header.getByRole('button', { name: 'Split all evenly' });
    const action = await boxInViewport(evenly, 'Split all evenly');
    const checkbox = header.getByRole('checkbox', { name: /^Select all items/ });
    const tick = await boxInViewport(checkbox, 'the select-all checkbox');
    const bar = await boxInViewport(evenly.locator('xpath=..'), 'the header');

    assert.ok(bar.height <= 64, `the header stays short: ${bar.height}`);
    assert.ok(tick.x + tick.width <= name.x, 'the name clears the checkbox');
    assert.ok(name.width >= 60, `the name has room: ${name.width}`);
    for (const part of [name, left])
      assert.ok(part.x + part.width <= action.x, 'nothing runs under Split all evenly');
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'the page does not scroll sideways',
    );
  };

  await step('enter long names and enough items to scroll', async () => {
    await page.getByTestId('people-input').fill(`${LONG_NAME} Tan, Christopherson, Bo`);
    await page.getByTestId('people-add-btn').click();
    await page.getByTestId('wizard-continue-btn').click();
    await scanItems();
    await page.getByRole('button', { name: 'Rename receipt' }).click();
    const receiptName = page.getByRole('tab').locator('input');
    await receiptName.fill(LONG_RECEIPT);
    await receiptName.press('Enter');
    await page.getByTestId('wizard-continue-btn').click();
    await section(LONG_RECEIPT).waitFor();
  });

  await step('the long names fit the header at every width', async () => {
    // The phone and the desktop run share the widths between them.
    const phone = viewport.width < 768;
    for (const width of phone ? [320, 360, 390] : [768, 1024, 1180, viewport.width]) {
      await page.setViewportSize({ width, height: viewport.height });
      viewport.width = width;
      await scroll();
      await capture(`long-names-${width}`);
      await assertWhose(LONG_NAME, LONG_RECEIPT);
      await assertHeaderFits(LONG_RECEIPT);
    }
  });
}
