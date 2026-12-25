import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export default async function whoPaid({ page, step, shot, save, storage, assert, evidenceDir }) {
  const total = page.getByTestId('grand-total-card');
  const payer = page.getByRole('combobox', { name: 'Paid by' });

  await step('open the summary of Lunch for 3', async () => {
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-preset-lunch-for-three').click();
    await page.getByTestId('wizard-continue-btn').click();
    await total.waitFor();
    assert.equal(await page.getByText('Pays Alice').count(), 0);
  });

  await step('choose Alice as the payer', async () => {
    await payer.selectOption({ label: 'Alice' });
    await page.getByText('Own share').waitFor();
    assert.equal(await page.getByText('Pays Alice').count(), 2, 'Bob and Charlie pay Alice');
  });

  await step('add her PayNow number, and Bob gets a code', async () => {
    await page.getByRole('button', { name: 'PayNow', exact: true }).click();
    await page.getByLabel("Alice's PayNow number").fill('91234567');
    await page.getByLabel('PayNow QR codes ready').waitFor();
    await page.getByRole('button', { name: 'Bob', exact: true }).click();
    await page.getByAltText('PayNow QR for Bob').waitFor();
    await page.getByRole('button', { name: 'Alice', exact: true }).click();
    await page.getByText('Avocado Toast').waitFor();
    assert.equal(await page.getByAltText('PayNow QR for Alice').count(), 0, 'Alice owes nobody');
    await shot('paynow');
  });

  await step('the copied text says who pays whom', async () => {
    await page.getByTestId('export-copy-text-btn').click();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    save('clipboard.txt', clipboard);
    assert.match(clipboard, /paid by Alice/);
    assert.match(clipboard, /Bob pays Alice \$26\.38/);
  });

  await step('save both images, which name the payer', async () => {
    for (const view of ['Table', 'By person']) {
      await page.getByRole('radio', { name: view }).click();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('export-save-image-btn').click(),
      ]);
      const file = join(evidenceDir, `export-${download.suggestedFilename()}`);
      await download.saveAs(file);
      assert.ok(readFileSync(file).length > 10_000, 'PNG has content');
    }
  });

  await step('a different payer starts without her number', async () => {
    await payer.selectOption({ label: 'Bob' });
    assert.equal(await page.getByLabel("Bob's PayNow number").inputValue(), '');
    const draft = (await storage())['split:receipt-draft:v1'];
    assert.equal(draft.people.find((person) => person.id === draft.payerId)?.name, 'Bob');
    assert.equal(draft.payerMobile, '');
  });
}
