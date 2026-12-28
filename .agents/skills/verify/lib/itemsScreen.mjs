import { join } from 'node:path';

/** What the journeys about the Items step's sticky header have in common. */
export function itemsScreen({ page, assert, evidenceDir }) {
  const viewport = page.viewportSize();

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
  const section = (receipt) => page.getByRole('region', { name: receipt, exact: true });

  const assertWhose = async (name, receipt) => {
    const header = section(receipt);
    await boxInViewport(header.getByText(`${name}'s items`, { exact: true }), `${name}'s items`);
    await boxInViewport(header.getByText(receipt, { exact: true }), receipt);
    const status = page.getByTestId('wizard-status');
    await boxInViewport(status.getByText(`${name} owes`, { exact: true }), `${name} owes`);
    assert.match(await status.innerText(), new RegExp(`^${name[0]}\\s`), 'the bar has the avatar');
  };

  return { viewport, capture, boxInViewport, scroll, section, assertWhose };
}
