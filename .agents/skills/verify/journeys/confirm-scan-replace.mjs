// A scan over entered items asks first. Cancel sends nothing to Gemini and changes nothing;
// confirm sends one request. Gemini is answered by page.route.
const GEMINI = 'https://generativelanguage.googleapis.com/**';
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const notDetected = { enabled: false, amount: null, percent: null, confidence: null, source: '' };
const SCANNED = {
  items: [{ description: 'Nasi Lemak', amount: 6.5 }],
  subtotal: 6.5,
  total: 6.5,
  detected: { gst: notDetected, serviceCharge: notDetected },
  warnings: [],
};

export default async function confirmScanReplace({ page, step, shot, aria, storage, assert }) {
  const scan = page.getByTestId('scan-receipt-btn');
  const dialog = page.getByRole('alertdialog', { name: "Replace this receipt's items?" });
  const upload = () =>
    page
      .getByTestId('receipt-file-input')
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PHOTO });
  const savedItems = async () => {
    const draft = (await storage())['split:receipt-draft:v1'];
    const active = draft.receipts.find((receipt) => receipt.id === draft.activeReceiptId);
    return active.items;
  };
  const itemNames = async () => (await savedItems()).map((item) => item.name);
  const waitForRow = (name) =>
    page.waitForFunction(
      (wanted) =>
        [...document.querySelectorAll('input[placeholder="Item name"]')].some(
          (input) => input.value === wanted,
        ),
      name,
    );

  let requests = 0;
  let fail = false;
  await page.route(GEMINI, async (route) => {
    requests += 1;
    if (fail) return route.fulfill({ status: 503, json: { error: { message: 'busy' } } });
    return route.fulfill({
      json: { candidates: [{ content: { parts: [{ text: JSON.stringify(SCANNED) }] } }] },
    });
  });

  await step('save a Gemini key', async () => {
    await page.getByRole('button', { name: 'Add key' }).click();
    const key = page.getByRole('dialog', { name: 'Gemini API key' });
    await key
      .getByRole('textbox', { name: 'API key', exact: true })
      .fill('AIza-verify-not-a-real-key');
    await key.getByRole('button', { name: 'Save' }).click();
    await key.waitFor({ state: 'hidden' });
  });

  await step('an untouched receipt scans straight away', async () => {
    await upload();
    await scan.click();
    await waitForRow('Nasi Lemak');
    assert.equal(await page.getByRole('alertdialog').count(), 0);
    assert.equal(requests, 1);
  });

  await step('a second receipt has an item Dana had', async () => {
    await page.getByTestId('receipt-add-receipt-btn').click();
    await page.getByPlaceholder('Item name').last().fill('Typed by hand');
    await page.getByRole('textbox', { name: 'Price' }).last().fill('12.00');
    await page.getByTestId('wizard-continue-btn').click();
    await page.getByTestId('people-input').fill('Dana');
    await page.getByTestId('people-add-btn').click();
    await page.getByTestId('wizard-continue-btn').click();
    for (const name of ['Nasi Lemak', 'Typed by hand']) {
      await page.getByRole('checkbox', { name }).click();
    }
    // Items, then People, then the receipt.
    await page.getByTestId('wizard-back-btn').click();
    await page.getByTestId('people-input').waitFor();
    await page.getByTestId('wizard-back-btn').click();
    await waitForRow('Typed by hand');
  });

  await step('scanning over it asks first', async () => {
    await upload();
    await scan.click();
    await dialog.waitFor();
    const text = await dialog.innerText();
    assert.match(text, /items, charges, rounding and printed total/);
    assert.match(text, /who had what/);
    assert.match(text, /Nothing changes unless the scan succeeds/);
    await aria('confirm', dialog);
    await shot('confirm-dialog');
  });

  await step('Cancel sends nothing and keeps everything', async () => {
    const before = await savedItems();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);
    assert.equal(requests, 1, 'no request on cancel');
    assert.deepEqual(await savedItems(), before);
    assert.equal(Object.keys(before[0].assignment.shares).length, 1, 'Dana still has it');
  });

  await step('a confirmed scan that fails keeps everything', async () => {
    const before = await savedItems();
    fail = true;
    await scan.click();
    await dialog.getByRole('button', { name: 'Scan and replace' }).click();
    await page.locator('p.text-error').waitFor();
    assert.deepEqual(await savedItems(), before);
    fail = false;
  });

  await step('a confirmed scan sends one request and replaces the items', async () => {
    const before = requests;
    await scan.click();
    await dialog.getByRole('button', { name: 'Scan and replace' }).click();
    await waitForRow('Nasi Lemak');
    assert.equal(await page.getByRole('alertdialog').count(), 0);
    assert.equal(requests - before, 1, 'one request on confirm');
    await page.waitForTimeout(300);
    assert.deepEqual(await itemNames(), ['Nasi Lemak']);
    assert.deepEqual((await savedItems())[0].assignment.shares, {});
  });

  await step('scanning again over a scan asks first', async () => {
    const before = requests;
    await scan.click();
    await dialog.waitFor();
    assert.equal(requests, before);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });
}
