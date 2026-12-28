// A photo straight from a phone camera goes to Gemini shrunk to 3072 px and the right way up.
// The canvas, the decoder and the encoder are the browser's own. Gemini is answered by page.route.
const GEMINI = 'https://generativelanguage.googleapis.com/**';
const notDetected = { enabled: false, amount: null, percent: null, confidence: null, source: '' };
const SCANNED = {
  items: [{ description: 'Nasi Lemak', amount: 6.5 }],
  subtotal: 6.5,
  total: 6.5,
  detected: { gst: notDetected, serviceCharge: notDetected },
  warnings: [],
};

// EXIF with one entry, "rotate 90 degrees clockwise to view". Phones store upright photos this way.
const ROTATED = Buffer.from(
  'ffe100224578696600004d4d002a000000080001011200030000000100060000000000000000',
  'hex',
);

/** A 12 MP landscape frame with grain, and red along the edge that EXIF turns to the top. */
async function takePhoto(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [4032, 3024];
    const context = canvas.getContext('2d');
    const tile = context.createImageData(256, 256);
    for (let i = 0; i < tile.data.length; i += 1)
      tile.data[i] = i % 4 === 3 ? 255 : Math.random() * 90 + 120;
    for (let x = 0; x < 4032; x += 256)
      for (let y = 0; y < 3024; y += 256) context.putImageData(tile, x, y);
    context.fillStyle = '#f00';
    context.fillRect(0, 0, 300, 3024);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const jpeg = Buffer.from(base64, 'base64');
  return Buffer.concat([jpeg.subarray(0, 2), ROTATED, jpeg.subarray(2)]);
}

const measure = (page, data) =>
  page.evaluate(async (jpeg) => {
    const photo = await createImageBitmap(
      await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob(),
    );
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    [canvas.width, canvas.height] = [photo.width, photo.height];
    context.drawImage(photo, 0, 0);
    const [red, green] = context.getImageData(photo.width / 2, 20, 1, 1).data;
    return { width: photo.width, height: photo.height, isTopRed: red > 200 && green < 60 };
  }, data);

export default async function scanLargePhoto({ page, step, assert }) {
  const photo = await takePhoto(page);
  const sent = [];
  await page.route(GEMINI, async (route) => {
    sent.push(route.request().postDataJSON().contents[0].parts[1].inlineData);
    await route.fulfill({
      json: { candidates: [{ content: { parts: [{ text: JSON.stringify(SCANNED) }] } }] },
    });
  });

  await step('add Dana, then save a Gemini key on the Receipt step', async () => {
    await page.getByTestId('people-input').fill('Dana');
    await page.getByTestId('people-add-btn').click();
    await page.getByTestId('wizard-continue-btn').click();
    await page.getByRole('button', { name: 'Add key' }).click();
    const dialog = page.getByRole('dialog', { name: 'Gemini API key' });
    await dialog
      .getByRole('textbox', { name: 'API key', exact: true })
      .fill('AIza-verify-not-a-real-key');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'hidden' });
  });

  await step('scan a 12 MP photo', async () => {
    await page
      .getByTestId('receipt-file-input')
      .setInputFiles({ name: 'IMG_0042.jpg', mimeType: 'image/jpeg', buffer: photo });
    // The page shows the smaller photo too, so it never holds the full one.
    const preview = page.getByAltText('Receipt preview');
    assert.equal(await preview.evaluate((img) => img.decode().then(() => img.naturalHeight)), 3072);
    await page.getByTestId('scan-receipt-btn').click();
    await page.getByText('Items filled in. Check them below.').first().waitFor();
  });

  await step('Gemini was sent it upright, 3072 px high and under half the bytes', async () => {
    assert.equal(sent.length, 1, 'one Gemini request');
    const [{ mimeType, data }] = sent;
    assert.equal(mimeType, 'image/jpeg');
    assert.deepEqual(await measure(page, data), { width: 2304, height: 3072, isTopRed: true });
    const jpeg = Buffer.from(data, 'base64');
    assert.ok(jpeg.length < photo.length / 2, `${photo.length} to ${jpeg.length} bytes`);
    assert.equal(jpeg.indexOf('Exif'), -1, 'the camera data stays on the phone');
  });
}
