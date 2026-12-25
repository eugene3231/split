import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** One foreign receipt beside a blank one: every total stays in the billed currency, and the
 * blank receipt keeps its tab. */
export default async function foreignTotals({ page, step, aria, save, assert, evidenceDir }) {
  const continueTo = async (label) => {
    await page.waitForFunction(
      (want) =>
        document
          .querySelector('[data-testid="wizard-continue-btn"]')
          ?.textContent?.startsWith(want),
      label,
    );
    await page.getByTestId('wizard-continue-btn').click();
  };
  const saveImage = async (name) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-save-image-btn').click(),
    ]);
    const file = join(evidenceDir, `export-${name}-${download.suggestedFilename()}`);
    await download.saveAs(file);
    const bytes = readFileSync(file);
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG', 'download is a PNG');
    // Width, then height, in the PNG header. Read the image itself for what it says.
    assert.ok(bytes.readUInt32BE(16) > 400 && bytes.readUInt32BE(20) > 200, 'a full-size image');
    assert.ok(bytes.length > 10_000, 'the image is not blank');
  };

  await step('leave Receipt 1 blank and bill Receipt 2 in MYR', async () => {
    // Adding a receipt is offered once the first one has something on it.
    await page.getByPlaceholder('Item name').fill('Typed by mistake');
    await page.getByTestId('receipt-add-receipt-btn').click();
    await page.getByRole('combobox', { name: 'Receipt currency' }).selectOption('MYR');
    await page.getByPlaceholder('Item name').last().fill('Nasi Lemak');
    await page.getByRole('textbox', { name: 'Price' }).last().fill('16');
    await page.getByRole('switch', { name: 'Service Charge' }).click();
    await page.getByRole('switch', { name: 'GST / Tax' }).click();
    await page.getByRole('tab', { name: /Receipt 1/ }).click();
    await page.getByPlaceholder('Item name').fill('');
    await page.getByRole('tab', { name: /Receipt 2/ }).click();
  });

  await step('add Dana and Eli', async () => {
    await continueTo('Add people');
    await page.getByTestId('people-input').fill('Dana, Eli');
    await page.getByTestId('people-add-btn').click();
  });

  await step('Items shows what Dana owes in MYR, in the rail and the bottom bar', async () => {
    await continueTo('Who had what');
    const item = page.getByRole('checkbox', { name: 'Nasi Lemak', exact: true });
    await item.waitFor();
    if ((await item.getAttribute('aria-checked')) !== 'true') await item.click();
    const dana = page
      .getByRole('group', { name: 'Whose items' })
      .first()
      .getByRole('button', { name: /Dana/ });
    // 16.00 plus 10% service charge and 9% GST. Both figures count up to it.
    await page.waitForFunction(
      () =>
        /Dana owes\s*RM19\.18/.test(
          document.querySelector('[data-testid="wizard-status"]').innerText,
        ) && /RM19\.18/.test(document.querySelector('[aria-label="Whose items"]').innerText),
    );
    const rail = await dana.innerText();
    const bar = await page.getByTestId('wizard-status').innerText();
    save('items.txt', `rail: ${rail}\nbar: ${bar}`);
    assert.doesNotMatch(rail, /\$/, 'the rail total is not in SGD');
    assert.doesNotMatch(bar, /\$/, 'the bottom bar total is not in SGD');
    await aria('items');
  });

  await step('the summary totals RM19.18 and keeps both receipt tabs', async () => {
    await continueTo('Next: Eli');
    await continueTo('See summary');
    await page.getByTestId('grand-total-card').waitFor();
    assert.match(await page.getByTestId('grand-total-card').textContent(), /RM19\.18/);
    assert.match(await page.locator('footer').first().textContent(), /Total\s*RM19\.18/);
    const text = await page.getByRole('main').last().innerText();
    assert.doesNotMatch(text, /Totals (in|are converted to) SGD/, 'nothing was converted');
    assert.deepEqual(await page.getByRole('tab').allInnerTexts(), [
      'All 2 receipts',
      'Receipt 1',
      'Receipt 2',
    ]);
    await aria('summary');
  });

  await step('the copied text is in MYR', async () => {
    await page.getByTestId('export-copy-text-btn').click();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    save('clipboard.txt', clipboard);
    assert.match(clipboard, /total: RM19\.18/);
    assert.doesNotMatch(clipboard, /\$/);
  });

  await step('save the By person image', () => saveImage('by-person'));

  await step('the overview totals in MYR and lists both receipts, and saves', async () => {
    await page.getByRole('radio', { name: 'Overview' }).click();
    const table = await page.getByTestId('overview-table-scroll').innerText();
    assert.match(table, /Nasi Lemak/);
    assert.match(table, /Receipt 1 total\s*\$0\.00/, 'the blank receipt is still listed');
    assert.match(table, /Owes\s*of RM19\.18/);
    await saveImage('overview');
  });
}
