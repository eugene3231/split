import { join } from 'node:path';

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

/** Whose items are being ticked stays on screen while the Items step is scrolled. */
export default async function itemsActivePerson({ page, step, assert, evidenceDir }) {
  const viewport = page.viewportSize();
  const hasSidePanel = viewport.width >= 1280;

  // `step` captures the full page, which moves sticky bars. This captures what the user sees.
  const capture = (name) => page.screenshot({ path: join(evidenceDir, `${name}.png`) });

  const boxInViewport = async (locator, what) => {
    const box = await locator.boundingBox();
    assert.ok(box, `${what} is drawn`);
    assert.ok(
      box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width &&
        box.y + box.height <= viewport.height,
      `${what} is inside the viewport: ${JSON.stringify(box)}`,
    );
    return box;
  };
  const scroll = async () => {
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await page.waitForTimeout(400);
    assert.ok((await page.evaluate(() => window.scrollY)) > 200, 'the page scrolled');
  };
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
  const section = (receipt) => page.getByRole('region', { name: receipt, exact: true });

  const assertWhose = async (name, receipt) => {
    const header = section(receipt);
    await boxInViewport(header.getByText(`${name}'s items`, { exact: true }), `${name}'s items`);
    await boxInViewport(header.getByText(receipt, { exact: true }), receipt);
    const status = page.getByTestId('wizard-status');
    await boxInViewport(status.getByText(`${name} owes`, { exact: true }), `${name} owes`);
    assert.match(await status.innerText(), new RegExp(`^${name[0]}\\s`), 'the bar has the avatar');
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
    await scroll();
    await capture('long-names-scrolled');
    await assertWhose(LONG_NAME, LONG_RECEIPT);
    for (const width of [320, 360, 390, 768, 1024, 1180, viewport.width]) {
      await page.setViewportSize({ width, height: viewport.height });
      viewport.width = width;
      await scroll();
      await capture(`long-names-${width}`);
      await assertWhose(LONG_NAME, LONG_RECEIPT);
      await assertHeaderFits(LONG_RECEIPT);
    }
  });

  await step('scroll Dinner for 12 as Alice', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-preset-dinner-for-twelve').click();
    await page.getByRole('button', { name: 'Replace split' }).click();
    await section('Dinner').waitFor();
    await page.getByTestId('claim-all-assigned').waitFor({ state: 'detached' });
    await scroll();
    await capture('alice-scrolled');
    await assertWhose('Alice', 'Dinner');
  });

  await step('change to Bob', async () => {
    if (hasSidePanel) {
      const panel = page.getByRole('complementary');
      await panel.getByRole('button', { name: /Bob/ }).click();
      assert.ok((await page.evaluate(() => window.scrollY)) > 200, 'the page is still scrolled');
    } else {
      await page.getByTestId('wizard-continue-btn').click();
      await scroll();
    }
    await page.waitForTimeout(600);
    await capture('bob-scrolled');
    await assertWhose('Bob', 'Dinner');
    assert.equal(await page.getByText("Alice's items").count(), 0, 'no header names Alice');
  });

  await step('By item shows the receipt name alone', async () => {
    await page.getByRole('radio', { name: 'By item' }).click();
    const heading = section('Dinner').getByRole('heading', { level: 2 });
    assert.equal(await heading.innerText(), 'Dinner');
    assert.equal(await page.getByText(/'s items$/).count(), 0);
  });
}
