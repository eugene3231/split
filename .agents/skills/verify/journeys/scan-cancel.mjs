// A scan the user has moved on from is stopped, and one that fails can be tried again with the
// same photo. Gemini is answered by page.route, and the three-minute wait is skipped with page.clock.
const GEMINI = 'https://generativelanguage.googleapis.com/**';
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const notDetected = { enabled: false, amount: null, percent: null, confidence: null, source: '' };
const reply = (description) => ({
  candidates: [
    {
      content: {
        parts: [
          {
            text: JSON.stringify({
              items: [{ description, amount: 6.5 }],
              subtotal: 6.5,
              total: 6.5,
              detected: { gst: notDetected, serviceCharge: notDetected },
              warnings: [],
            }),
          },
        ],
      },
    },
  ],
});

export default async function scanCancel({ page, step, assert }) {
  const scan = page.getByTestId('scan-receipt-btn');
  const alert = page.getByRole('alert');
  const upload = (name) =>
    page
      .getByTestId('receipt-file-input')
      .setInputFiles({ name, mimeType: 'image/png', buffer: PHOTO });
  const itemNames = () =>
    page
      .getByPlaceholder('Item name')
      .evaluateAll((inputs) => inputs.map((input) => input.value).filter(Boolean));

  const requests = [];
  const stopped = [];
  page.on('requestfailed', (request) => stopped.push(request.failure().errorText));
  let respond = () => {};
  await page.route(GEMINI, (route) => {
    requests.push(route);
    return respond(route);
  });

  await step('add Dana and save a Gemini key', async () => {
    await page.clock.install();
    await page.getByTestId('people-input').fill('Dana');
    await page.getByTestId('people-add-btn').click();
    await page.getByTestId('wizard-continue-btn').click();
    await page.getByRole('button', { name: 'Add key' }).click();
    const key = page.getByRole('dialog', { name: 'Gemini API key' });
    await key
      .getByRole('textbox', { name: 'API key', exact: true })
      .fill('AIza-verify-not-a-real-key');
    await key.getByRole('button', { name: 'Save' }).click();
    await key.waitFor({ state: 'hidden' });
  });

  const scanWithoutAnswer = async () => {
    const before = requests.length;
    await scan.click();
    await page.getByTestId('scan-shimmer').waitFor();
    while (requests.length === before) await page.waitForTimeout(20);
  };

  await step('picking another photo stops the scan and frees the button', async () => {
    await upload('wrong.png');
    await scanWithoutAnswer();
    stopped.length = 0;
    await upload('right.png');
    await page.getByRole('button', { name: 'Scan receipt' }).waitFor();
    assert.ok(await scan.isEnabled());
    while (!stopped.length) await page.waitForTimeout(20);
    assert.match(stopped.join(), /^[^,]*(abort|cancel)[^,]*$/i, 'one request, stopped by the page');
  });

  await step('a scan with no answer ends after three minutes and says so', async () => {
    await scanWithoutAnswer();
    await page.clock.runFor(179_000);
    assert.equal(await alert.count(), 0, 'still waiting');
    await page.clock.runFor(2000);
    await alert.getByText('Gemini did not answer').waitFor();
  });

  await step('a dropped connection says so', async () => {
    respond = (route) => route.abort('connectionreset');
    await scan.click();
    await alert.getByText('Could not reach Gemini').waitFor();
    assert.deepEqual(await itemNames(), []);
  });

  await step(
    'scanning again needs no new photo, and survives a phone asleep for an hour',
    async () => {
      respond = () => {};
      await scanWithoutAnswer();
      // fastForward runs each due timer once, as a phone does when it wakes.
      await page.clock.fastForward('01:00:00');
      await requests.at(-1).fulfill({ json: reply('Nasi Lemak') });
      await page.getByText('Items filled in. Check them below.').first().waitFor();
      assert.deepEqual(await itemNames(), ['Nasi Lemak']);
      assert.equal(await alert.count(), 0);
    },
  );
}
