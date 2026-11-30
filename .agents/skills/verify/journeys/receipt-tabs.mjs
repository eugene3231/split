export default async function receiptTabs({ page, step, shot, aria, storage, assert }) {
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const press = (locator) => (touch ? locator.tap() : locator.click());
  const tabs = () =>
    page
      .getByRole('tab')
      .evaluateAll((all) =>
        all.map(
          (tab) =>
            tab.querySelector('span').textContent + (tab.dataset.state === 'active' ? '*' : ''),
        ),
      );
  const savedReceipts = async () =>
    (await storage())['split:receipt-draft:v1'].receipts.map(
      (receipt) => `${receipt.name}: ${receipt.items.map((item) => item.name).join('+')}`,
    );
  const skipKeyDialog = () =>
    page
      .getByRole('dialog', { name: 'Gemini API key' })
      .getByRole('button', { name: 'Skip' })
      .click();
  const addReceipt = async (item) => {
    await press(page.getByTestId('receipt-add-receipt-btn'));
    await skipKeyDialog();
    await page.getByPlaceholder('Item name').last().fill(item);
  };

  await step('three receipts, with the second one open', async () => {
    await page.getByTestId('people-input').fill('Dana, Eli');
    await page.getByTestId('people-add-btn').click();
    await page.getByTestId('wizard-continue-btn').click();
    await skipKeyDialog();
    await page.getByPlaceholder('Item name').last().fill('Laksa');
    await addReceipt('Kopi');
    await addReceipt('Satay');
    await press(page.getByRole('tab', { name: /Receipt 2/ }));
    assert.deepEqual(await tabs(), ['Receipt 1', 'Receipt 2*', 'Receipt 3']);
  });

  await step('press X on the first receipt, which is not the open one', async () => {
    await press(page.getByRole('button', { name: 'Remove Receipt 1' }));
    const dialog = page.getByRole('alertdialog', { name: 'Remove Receipt 1?' });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await tabs(), ['Receipt 1', 'Receipt 2*', 'Receipt 3'], 'cancel keeps it');
    await press(page.getByRole('button', { name: 'Remove Receipt 1' }));
    await shot('remove-receipt-dialog');
    await dialog.getByRole('button', { name: 'Remove receipt' }).click();
    await page.getByRole('tab').nth(2).waitFor({ state: 'detached' });
    assert.deepEqual(await tabs(), ['Receipt 2*', 'Receipt 3']);
    assert.deepEqual(await savedReceipts(), ['Receipt 2: Kopi', 'Receipt 3: Satay']);
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute('role')),
      'tab',
      'focus moves to the open tab, not to the page',
    );
    await aria('after-remove', page.getByRole('tablist', { name: 'Receipts' }));
  });

  await step('a new receipt gets a name no other receipt has', async () => {
    await addReceipt('Teh');
    assert.deepEqual(await tabs(), ['Receipt 2', 'Receipt 3', 'Receipt 4*']);
    assert.deepEqual(await savedReceipts(), [
      'Receipt 2: Kopi',
      'Receipt 3: Satay',
      'Receipt 4: Teh',
    ]);
  });

  await step('a new receipt starts in the currency of the open one', async () => {
    const currency = page.getByRole('combobox', { name: 'Receipt currency' });
    await currency.selectOption('MYR');
    await addReceipt('Milo');
    assert.equal(await currency.inputValue(), 'MYR');
    const { receipts } = (await storage())['split:receipt-draft:v1'];
    assert.deepEqual(
      receipts.map((receipt) => receipt.currency),
      ['SGD', 'SGD', 'MYR', 'MYR'],
    );
  });
}
