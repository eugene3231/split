export default async function confirmDestructive({ page, step, shot, storage, assert }) {
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const press = (locator) => (touch ? locator.tap() : locator.click());
  const dialog = page.getByRole('alertdialog');
  const skipKeyDialog = () =>
    page
      .getByRole('dialog', { name: 'Gemini API key' })
      .getByRole('button', { name: 'Skip' })
      .click();
  const owners = async () => {
    const draft = (await storage())['split:receipt-draft:v1'];
    const names = Object.fromEntries(draft.people.map((person) => [person.id, person.name]));
    return draft.receipts.map((receipt) =>
      receipt.items.map(
        (item) =>
          `${item.name}: ${Object.keys(item.assignment.shares)
            .map((id) => names[id])
            .join('+')}`,
      ),
    );
  };

  await step('Remove all asks, and Cancel keeps everyone', async () => {
    await page.getByTestId('people-input').fill('Dana, Eli');
    await page.getByTestId('people-add-btn').click();
    await press(page.getByRole('button', { name: 'Remove all' }));
    await dialog.getByRole('heading', { name: 'Remove everyone?' }).waitFor();
    await shot('remove-all-dialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await page.getByTestId('people-list').getByRole('button').count(), 2);
  });

  await step('two receipts with one item each', async () => {
    await page.getByTestId('wizard-continue-btn').click();
    await skipKeyDialog();
    await page.getByPlaceholder('Item name').last().fill('Laksa');
    await page.getByRole('textbox', { name: 'Price' }).last().fill('12.00');
    await press(page.getByTestId('receipt-add-receipt-btn'));
    await skipKeyDialog();
    await page.getByPlaceholder('Item name').last().fill('Kopi');
    await page.getByRole('textbox', { name: 'Price' }).last().fill('3.00');
  });

  await step('Dana takes the Kopi', async () => {
    await page.getByTestId('wizard-continue-btn').click();
    await page.getByRole('checkbox', { name: 'Kopi', exact: true }).click();
    assert.deepEqual(await owners(), [['Laksa: '], ['Kopi: Dana']]);
  });

  await step('Split all evenly asks on a receipt nobody has touched', async () => {
    await press(page.getByRole('button', { name: 'Split all evenly' }).first());
    await dialog.getByRole('heading', { name: 'Split all items evenly?' }).waitFor();
    assert.doesNotMatch(await dialog.innerText(), /replaces/i);
    await shot('split-evenly-untouched-dialog');
    assert.deepEqual(await owners(), [['Laksa: '], ['Kopi: Dana']], 'nothing changes before yes');
    await dialog.getByRole('button', { name: 'Split evenly' }).click();
    assert.deepEqual(await owners(), [['Laksa: Dana+Eli'], ['Kopi: Dana']]);
  });

  await step('Split all evenly warns that it replaces what Dana chose', async () => {
    await press(page.getByRole('button', { name: 'Split all evenly' }).last());
    assert.match(await dialog.innerText(), /replaces who had what/);
    await shot('split-evenly-replace-dialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await owners(), [['Laksa: Dana+Eli'], ['Kopi: Dana']], 'cancel keeps it');
    await press(page.getByRole('button', { name: 'Split all evenly' }).last());
    await dialog.getByRole('button', { name: 'Split evenly' }).click();
    assert.deepEqual(await owners(), [['Laksa: Dana+Eli'], ['Kopi: Dana+Eli']]);
  });

  await step('Remove all, confirmed, empties the split', async () => {
    const mobileNav = page.getByTestId('wizard-step-nav-mobile-people');
    await press(
      (await mobileNav.isVisible()) ? mobileNav : page.getByTestId('wizard-step-nav-people'),
    );
    await press(page.getByRole('button', { name: 'Remove all' }));
    await dialog.getByRole('button', { name: 'Remove all' }).click();
    await page.getByTestId('people-empty-state').waitFor();
    assert.deepEqual(await owners(), [['Laksa: '], ['Kopi: ']]);
  });
}
