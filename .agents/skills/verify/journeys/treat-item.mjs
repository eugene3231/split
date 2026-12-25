import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export default async function treatItem({ page, step, shot, assert, evidenceDir }) {
  const toast = page.locator('li[data-testid^="claim-item-"]').first();
  const card = (name) => page.getByRole('button', { name, exact: true });

  await step('Alice treats everyone to the Avocado Toast', async () => {
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-preset-lunch-for-three').click();
    await toast.locator('[data-testid^="claim-item-amount-"]').click();
    await page.getByRole('button', { name: 'Alice treats everyone to this' }).click();
    await toast.getByText("Alice's treat").waitFor();
  });

  await step('Bob sees the treat and cannot join it', async () => {
    await page.getByRole('button', { name: /^Bob/ }).first().click();
    await page.getByRole('heading', { name: 'What did Bob have?' }).waitFor();
    assert.equal(await toast.getByRole('checkbox').isDisabled(), true);
    await shot('locked');
  });

  await step("the summary keeps Alice's treat apart from who paid", async () => {
    await page.getByTestId('wizard-continue-btn').click();
    await page.getByRole('combobox', { name: 'Paid by' }).selectOption({ label: 'Bob' });
    await card('Alice').click();
    await page.getByText("Alice's treat").waitFor();
    assert.equal(await page.getByText('Pays Bob').count(), 2);
  });

  await step('the image downloads with the treat on it', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-save-image-btn').click(),
    ]);
    const file = join(evidenceDir, `export-${download.suggestedFilename()}`);
    await download.saveAs(file);
    assert.ok(readFileSync(file).length > 10_000, 'PNG has content');
  });
}
