import { itemsScreen } from '../lib/itemsScreen.mjs';

/** Whose items are being ticked stays on screen while the Items step is scrolled. */
export default async function itemsActivePerson({ page, step, assert, evidenceDir }) {
  const { viewport, capture, scroll, section, assertWhose } = itemsScreen({
    page,
    assert,
    evidenceDir,
  });
  const hasSidePanel = viewport.width >= 1280;

  await step('load Dinner for 12 over Lunch for 3 and scroll as Alice', async () => {
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-preset-lunch-for-three').click();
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
