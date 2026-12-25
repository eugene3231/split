// After a photo is added, scanning it is the one loud action on the card, with or without a
// Gemini key. Once the scan has worked, the emphasis goes away. Gemini is answered by page.route.
const GEMINI = 'https://generativelanguage.googleapis.com/**';
const notDetected = { enabled: false, amount: null, percent: null, confidence: null, source: '' };
const SCANNED = {
  items: [{ description: 'Nasi Lemak', amount: 6.5 }],
  subtotal: 6.5,
  total: 6.5,
  detected: { gst: notDetected, serviceCharge: notDetected },
  warnings: [],
};

/** A receipt-shaped picture, so the screenshots show whether the preview can be read. */
async function drawReceipt(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [300, 480];
    const context = canvas.getContext('2d');
    context.fillStyle = '#fffdf5';
    context.fillRect(0, 0, 300, 480);
    context.fillStyle = '#222';
    context.font = '22px monospace';
    const lines = ['   KOPI CORNER', '', 'Nasi Lemak   6.50', 'Teh Tarik    2.20'];
    [...lines, '-----------------', 'TOTAL        8.70'].forEach((line, index) =>
      context.fillText(line, 24, 60 + index * 44),
    );
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

export default async function scanNextStep({ page, step, aria, assert, evidenceDir }) {
  const photo = await drawReceipt(page);
  const input = page.getByTestId('receipt-file-input');
  const scan = page.getByTestId('scan-receipt-btn');
  const upload = (name) => input.setInputFiles({ name, mimeType: 'image/png', buffer: photo });
  const card = page.locator('.surface-card', { has: input });

  // Labels and buttons in the card painted with the primary fill.
  const solidActions = () =>
    card.evaluate((element) => {
      const primary = getComputedStyle(element).getPropertyValue('--color-primary').trim();
      const probe = document.createElement('i');
      probe.style.color = primary;
      element.append(probe);
      const fill = getComputedStyle(probe).color;
      probe.remove();
      return [...element.querySelectorAll('label, button')]
        .filter((action) => getComputedStyle(action).backgroundColor === fill)
        .map((action) => action.innerText.trim().split('\n').at(-1));
    });

  // Polled, because the fills change over a short transition.
  const assertSolidActions = async (expected) => {
    let seen;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      seen = await solidActions();
      if (seen.join() === expected.join()) return;
      await page.waitForTimeout(50);
    }
    assert.deepEqual(seen, expected);
  };

  // In view, with nothing such as the bottom bar painted over any corner of it.
  const assertScanReachable = async () => {
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-testid="scan-receipt-btn"]');
      const box = button.getBoundingClientRect();
      return [box.top + 2, box.bottom - 2].every((y) =>
        [box.left + 20, box.left + box.width / 2, box.right - 20].every((x) =>
          button.contains(document.elementFromPoint(x, y)),
        ),
      );
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.equal(overflow, 0, 'the page does not scroll sideways');
  };

  let answer;
  const requests = [];
  await page.route(GEMINI, async (route) => {
    requests.push(route.request());
    await new Promise((resolve) => (answer = resolve));
    await route.fulfill({
      json: { candidates: [{ content: { parts: [{ text: JSON.stringify(SCANNED) }] } }] },
    });
  });

  await step('add Dana and reach the receipt with no key dialog in the way', async () => {
    await page.getByTestId('people-input').fill('Dana');
    await page.getByTestId('people-add-btn').click();
    await page.getByTestId('wizard-continue-btn').click();
    await page.getByRole('button', { name: 'Add key' }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0, 'the key dialog waits to be asked for');
    // The camera leads on a phone, a file on a computer.
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    await assertSolidActions([coarse ? 'Take photo' : 'Upload']);
  });

  await step('a photo without a key makes adding the key the next step', async () => {
    await upload('r.png');
    await scan.waitFor();
    await assertSolidActions(['Add Gemini key to scan']);
    assert.ok(await scan.isEnabled(), 'the button is not dead');
    await assertScanReachable();
    await page.getByText('Photo added. Scan it to fill in the items.').first().waitFor();
    const preview = await page.getByAltText('Receipt preview').boundingBox();
    assert.ok(preview.height >= 140 && preview.width >= 110, JSON.stringify(preview));
  });

  await step('that button opens the key dialog and the key is saved', async () => {
    await scan.click();
    const dialog = page.getByRole('dialog', { name: 'Gemini API key' });
    await dialog
      .getByRole('textbox', { name: 'API key', exact: true })
      .fill('AIza-verify-not-a-real-key');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await assertSolidActions(['Scan receipt']);
    assert.equal(requests.length, 0);
    await aria('ready-to-scan', card);
  });

  await step('on a short screen a new photo brings the scan button into view', async () => {
    const size = page.viewportSize();
    await page.getByRole('button', { name: 'Remove upload' }).click();
    await page.setViewportSize({ width: size.width, height: 480 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await upload('dinner-with-everyone-after-work-2026-11-30.png');
    await scan.waitFor();
    assert.notEqual(
      await page.evaluate(() => document.activeElement?.dataset.testid),
      'scan-receipt-btn',
      'focus stays where the user left it',
    );
    await assertScanReachable();
    await page.screenshot({ path: `${evidenceDir}/short-screen.png` });
    await page.setViewportSize(size);
  });

  for (const width of [360, 390]) {
    await step(`the card fits a ${width}px phone`, async () => {
      const size = page.viewportSize();
      await page.setViewportSize({ width, height: 740 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await upload(`dinner-${width}.png`);
      await page.getByText(`dinner-${width}.png`, { exact: true }).waitFor();
      await assertScanReachable();
      const box = await scan.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      await page.screenshot({ path: `${evidenceDir}/viewport-${width}.png` });
      await page.setViewportSize(size);
    });
  }

  await step('a successful scan takes the emphasis away', async () => {
    await scan.click();
    await page.getByTestId('scan-shimmer').waitFor();
    while (!answer) await page.waitForTimeout(20);
    answer();
    await page.getByTestId('scan-shimmer').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Scan again' }).waitFor();
    await assertSolidActions([]);
    await page.getByText('Items filled in. Check them below.').first().waitFor();
    assert.equal(requests.length, 1);
  });

  await step('a new photo makes scanning the next step again', async () => {
    await upload('drinks.png');
    await page.getByText('Photo added. Scan it to fill in the items.').first().waitFor();
    await assertSolidActions(['Scan receipt']);
  });
}
