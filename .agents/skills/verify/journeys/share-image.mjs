import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Chromium on Linux has no share sheet, so this stands in for one that refuses the first tap. */
function installShareSheet() {
  window.sharedFiles = [];
  let taps = 0;
  navigator.canShare = (data) => data.files?.[0]?.type === 'image/png';
  navigator.share = async ({ files }) => {
    taps += 1;
    if (taps === 1) throw new DOMException('Needs a fresh tap', 'NotAllowedError');
    window.sharedFiles.push(...files);
  };
}

export default async function shareImage({ page, step, assert, evidenceDir }) {
  const share = page.getByTestId('export-share-image-btn');

  await step('open the summary of Lunch for 3 where images can be shared', async () => {
    await page.evaluate(installShareSheet);
    await page.getByTestId('workspace-menu-btn').click();
    await page.getByTestId('workspace-preset-lunch-for-three').click();
    await page.getByTestId('wizard-continue-btn').click();
    await share.waitFor();
    assert.match(await share.innerText(), /Share$/);
  });

  await step('a tap the browser finds too old asks for one more', async () => {
    await share.click();
    await page.getByRole('button', { name: 'Tap to share' }).waitFor();
  });

  await step('the next tap shares the PNG', async () => {
    await share.click();
    await page.getByRole('button', { name: 'Share', exact: true }).waitFor();
    const { name, bytes } = await page.evaluate(async () => {
      const [file] = window.sharedFiles;
      return { name: file.name, bytes: [...new Uint8Array(await file.arrayBuffer())] };
    });
    assert.match(name, /^split-lunch-.*\.png$/);
    assert.equal(Buffer.from(bytes.slice(1, 4)).toString(), 'PNG');
    writeFileSync(join(evidenceDir, `shared-${name}`), Buffer.from(bytes));
  });

  await step('save image is still offered', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-save-image-btn').click(),
    ]);
    assert.match(download.suggestedFilename(), /^split-lunch-.*\.png$/);
  });
}
