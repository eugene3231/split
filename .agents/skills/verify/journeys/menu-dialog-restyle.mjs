// Opening or closing a menu or dialog must leave the page behind it alone. Radix and its scroll lock
// set inherited properties on the body, and `#page-shield` in src/index.css undoes what that costs.
async function restyledBy(page, act) {
  const browser = page.context().browser();
  await browser.startTracing(page, {
    categories: ['disabled-by-default-devtools.timeline', 'devtools.timeline'],
  });
  await act();
  await page.evaluate(
    () => new Promise((done) => setTimeout(() => requestAnimationFrame(done), 300)),
  );
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
  return traceEvents
    .filter((event) => event.name === 'UpdateLayoutTree')
    .reduce((total, event) => total + (event.args.elementCount ?? 0), 0);
}

export default async function menuDialogRestyle({ page, step, assert }) {
  const menuButton = page.getByTestId('workspace-menu-btn');
  const continueButton = page.getByTestId('wizard-continue-btn');
  const surfaces = {
    menu: { opener: menuButton, layer: page.getByRole('menu') },
    dialog: {
      opener: page.getByRole('button', { name: 'Split all evenly' }).first(),
      layer: page.getByRole('alertdialog'),
    },
  };

  // What a tap on the bottom bar's button would reach.
  const underTheTap = async () => {
    const box = await continueButton.boundingBox();
    return page.evaluate(
      ([x, y]) => (document.elementFromPoint(x, y)?.closest('#root') ? 'page' : 'not the page'),
      [box.x + box.width / 2, box.y + box.height / 2],
    );
  };

  await step('load Dinner for 12', async () => {
    await menuButton.click();
    await page.getByTestId('workspace-preset-dinner-for-twelve').click();
    await continueButton.waitFor();
    assert.equal(await underTheTap(), 'page');
  });

  for (const [name, { opener, layer }] of Object.entries(surfaces)) {
    await step(`the ${name} opens and closes without restyling the page`, async () => {
      const elements = await page.locator('#root *').count();
      // By keyboard, so the last tap's position stays the same and only the layer is measured.
      const open = async () => {
        await opener.focus();
        await page.keyboard.press('Enter');
        await layer.waitFor();
      };
      const close = async () => {
        await page.keyboard.press('Escape');
        await layer.waitFor({ state: 'detached' });
      };
      await open();
      await close();

      const opening = await restyledBy(page, open);
      assert.equal(await underTheTap(), 'not the page', 'the page behind takes no taps');
      const closing = await restyledBy(page, close);
      assert.equal(await underTheTap(), 'page', 'the page takes taps again');

      console.log(`${name}: ${opening} restyled to open, ${closing} to close, of ${elements}`);
      assert.ok(
        opening > 0 && opening < elements / 2,
        `${opening} of ${elements} restyled to open`,
      );
      assert.ok(
        closing > 0 && closing < elements / 2,
        `${closing} of ${elements} restyled to close`,
      );
    });
  }
}
