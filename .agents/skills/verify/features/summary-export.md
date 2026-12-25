# Summary and export

The Summary step shows what everyone owes, as one card per person or as a table. The user can copy a text summary, save or preview a PNG, add a PayNow number so the cards carry QR codes, and switch currency display.

## Sub-features

- `summary-cards` shows each person's total By person. A tap on a card opens it to their items and PayNow code. **Proven by `test-split-summary`.**
- `summary-copy-text` copies a text summary with every person and the total. **Proven by `test-split-summary`.**
- `summary-share-image` hands the PNG to another app from the bottom bar, where the browser can share images. Elsewhere the bottom bar saves it. **Proven by `share-image`**, with a stand-in for the share sheet. A real phone's sheet is not driven.
- `summary-save-image` downloads a PNG of the current view. **Proven by `test-split-summary`.**
- `summary-billed-currency` totals a bill in the one currency its billed receipts share. A blank receipt keeps its tab and its place in `All N receipts`, but has no say in the currency. **Proven by `foreign-totals`** (one MYR receipt beside a blank SGD one). Receipts billed in different currencies still total in SGD, with a note saying why. That case is covered by unit tests only.
- `summary-overview` switches to the who-had-what table. **Proven by `foreign-totals`**, which also saves its PNG.
- `summary-payer` names who paid, so the other cards say `Pays Alice` and hers says `Own share`. **Proven by `who-paid`.**
- `summary-paynow` adds the payer's PayNow number and shows QR codes on the other cards and in the PNG. **Proven by `who-paid`.**

## How to get to it (user POV)

- From Items once every priced item is assigned, choose `See summary` in the bottom bar.
- Choose `Step 4: Summary` in the step nav once it is reachable.

## Driving it with verify.mjs

Preconditions:

- Every priced item is assigned. Load `lunch-for-three` and choose `See summary`, as `test-split-summary` does.

- **Cards.** `grand-total-card` holds the total (`$61.15` for Lunch for 3). Each card is a level-3 heading with the person's name followed by `Total` and the amount, so assert on `page.getByRole('main').last().ariaSnapshot()`.
- **Copy text.** Run `page.getByTestId('export-copy-text-btn').click()`, then read `navigator.clipboard.readText()` in the page. The run grants clipboard permissions.
- **Share.** `export-share-image-btn` is there only when `navigator.canShare` accepts a PNG, which Chromium on Linux does not. Copy the stand-in from `share-image`.
- **Save image.** Run `Promise.all([page.waitForEvent('download'), page.getByTestId('export-save-image-btn').click()])` and `download.saveAs(join(evidenceDir, ...))`. Read the saved PNG and compare it with the screen.
- **Open a card.** Run `page.getByRole('button', { name: 'Bob', exact: true }).click()`. Cards start closed, so item names are not on the page before that. The PNG always lists them.
- **Table.** Run `page.getByRole('radio', { name: 'Table' }).click()`. The table scrolls in `overview-table-scroll`, with the people row in `overview-pinned-people`.
- **Who paid.** Run `page.getByRole('combobox', { name: 'Paid by' }).selectOption({ label: 'Alice' })`. Changing to another payer clears the PayNow number, which was the first one's.
- **PayNow.** Choose the `PayNow` button on the grand total card and type a number such as `9123 4567`. The card shows `PayNow QR codes ready`, and each opened card ends with its code.
- **Proof.** The `summary` ARIA snapshot, `clipboard.txt`, and the downloaded `export-*.png`.

## Gotchas

- Screen and PNG are drawn by separate renderers. A matching screen does not prove the PNG. Read the image. Intended differences are listed in `docs/EXPORT-PARITY.md`.
- The text summary formats a total as `Name: $22.78`, one line per person, after the receipt total. Once someone paid it reads `Bob pays Alice $26.38`.
- The exported file name carries the date (`split-lunch-08-11-2026.png`), so do not hardcode it.
- A receipt with no priced item, charge or printed total has no say in the currency of the combined total. Its tab stays.
- The grand total card splits the symbol from the amount (`RM\n19.18` in `innerText`). Match on `textContent()`.
- The summary's bottom bar has no `wizard-status`. Read its total from `page.locator('footer').first()`.
