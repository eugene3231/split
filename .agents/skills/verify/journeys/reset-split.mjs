const DRAFT_KEY = 'split:receipt-draft:v1';

export default async function resetSplit({ page, step, shot, aria, storage, assert }) {
  const dialog = page.getByRole('alertdialog', { name: 'Reset this split?' });

  const assertFitsWidth = async (locator, what) => {
    const box = await locator.boundingBox();
    const width = await page.evaluate(() => window.innerWidth);
    assert.ok(box.x >= 0 && box.x + box.width <= width, `${what} fits in ${width}px`);
  };

  const openDialogFromMenu = async () => {
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-reset-btn').click();
    await dialog.waitFor();
    await assertFitsWidth(dialog, 'the dialog');
  };

  const assertFocusOnMenuButton = () =>
    page.waitForFunction(
      () => document.activeElement?.getAttribute('data-testid') === 'workspace-menu-btn',
    );

  let before;

  await step('load Lunch for 3 and land on Items', async () => {
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-preset-lunch-for-three').click();
    await page.getByTestId('wizard-step-panel').getByText('Truffle Fries').first().waitFor();
    before = (await storage())[DRAFT_KEY];
    assert.deepEqual(
      before.people.map((person) => person.name),
      ['Alice', 'Bob', 'Charlie'],
    );
    assert.equal(before.receipts[0].items.length, 4);
  });

  await step('Reset split is the first menu item', async () => {
    await page.getByTestId('workspace-menu-btn').click();
    const first = page.getByRole('menuitem').first();
    assert.match(await first.innerText(), /Reset split/);
    await assertFitsWidth(page.getByRole('menu'), 'the menu');
    // By keyboard: shot() moves the pointer off the page, which ends a hover highlight.
    await page.keyboard.press('ArrowDown');
    await page.locator('[data-testid="workspace-reset-btn"][data-highlighted]').waitFor();
    await shot('menu-reset-highlighted');
    await aria('menu', page.getByRole('menu'));
  });

  await step('choosing Reset split asks first', async () => {
    await page.getByTestId('workspace-reset-btn').click();
    await dialog.waitFor();
    await assertFitsWidth(dialog, 'the dialog');
    await aria('dialog', dialog);
  });

  await step('Cancel keeps the people, the receipts and the step', async () => {
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await dialog.waitFor({ state: 'detached' });
    await assertFocusOnMenuButton();
    await page.getByTestId('wizard-step-panel').getByText('Truffle Fries').first().waitFor();
    const after = (await storage())[DRAFT_KEY];
    assert.deepEqual(after.people, before.people);
    assert.deepEqual(after.receipts, before.receipts);
  });

  await step('Escape keeps them too', async () => {
    await openDialogFromMenu();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await assertFocusOnMenuButton();
    const after = (await storage())[DRAFT_KEY];
    assert.deepEqual(after.people, before.people);
    assert.deepEqual(after.receipts, before.receipts);
  });

  await step('confirming empties the split and lands on the blank receipt', async () => {
    await openDialogFromMenu();
    await dialog.getByRole('button', { name: 'Reset split' }).click();
    await dialog.waitFor({ state: 'detached' });
    await assertFocusOnMenuButton();
    await page.getByTestId('try-sample-btn').waitFor();
    assert.ok(
      await page.getByTestId('wizard-continue-btn').isDisabled(),
      'nothing on the bill to continue with',
    );

    const after = (await storage())[DRAFT_KEY];
    assert.deepEqual(after.people, []);
    assert.equal(after.receipts.length, 1);
    assert.deepEqual(
      after.receipts[0].items.filter((item) => item.name !== '' || item.amountInput !== ''),
      [],
      'the one receipt left has nothing typed in it',
    );
  });

  await step('the reset survives a reload', async () => {
    await page.reload();
    await page.getByTestId('try-sample-btn').waitFor();
    assert.deepEqual((await storage())[DRAFT_KEY].people, []);
  });
}
