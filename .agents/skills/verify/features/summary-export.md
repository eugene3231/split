# Summary and export

The Summary step shows what everyone owes, as one card per person or as an overview table. The user can copy a text summary, save or preview a PNG, add a PayNow number so the cards carry QR codes, and switch currency display.

## Sub-features

- `summary-cards` shows each person's total and their item lines By person. **Proven by `test-split-summary`.**
- `summary-copy-text` copies a text summary with every person and the total. **Proven by `test-split-summary`.**
- `summary-save-image` downloads a PNG of the current view. **Proven by `test-split-summary`.**
- `summary-billed-currency` totals a bill in the one currency its billed receipts share. A blank receipt keeps its tab and its place in `All N receipts`, but has no say in the currency. **Proven by `foreign-totals`** (one MYR receipt beside a blank SGD one). Receipts billed in different currencies still total in SGD, with a note saying why. That case is covered by unit tests only.
- `summary-overview` switches to the who-had-what table. **Proven by `foreign-totals`**, which also saves its PNG.
- `summary-detail` switches each card between `Totals`, `Their items`, and `All items`. **Not yet driven.**
- `summary-paynow` adds a PayNow number and shows QR codes on cards and in the PNG. **Not yet driven.**
- `summary-wide-list` shows the "Who owes what" list (`getByRole('navigation', { name: 'Who owes what' })`) beside the cards from 1024px wide, only in By person and only with 5 or more people (`TOTALS_LIST_MIN_PEOPLE` in `SummaryStep.tsx`). `Lunch for 3` never shows it; use `Dinner for 12` or `Bali trip for 5`. **Not yet driven.**

## How to get to it (user POV)

- From Items once every priced item is assigned, choose `See summary` in the bottom bar.
- Choose `Step 4: Summary` in the step nav once it is reachable.

## Driving it with verify.mjs

Preconditions:

- Every priced item is assigned. Load `lunch-for-three` and walk `Next: Bob`, `Next: Charlie`, `See summary`, as `test-split-summary` does.

- **Cards.** `grand-total-card` holds the total (`$61.15` for Lunch for 3). Each card is a level-3 heading with the person's name followed by `Total` and the amount, so assert on `page.getByRole('main').last().ariaSnapshot()`.
- **Copy text.** Run `page.getByTestId('export-copy-text-btn').click()`, then read `navigator.clipboard.readText()` in the page. The run grants clipboard permissions.
- **Save image.** Run `Promise.all([page.waitForEvent('download'), page.getByTestId('export-save-image-btn').click()])` and `download.saveAs(join(evidenceDir, ...))`. Read the saved PNG and compare it with the screen.
- **Overview.** Run `page.getByRole('radio', { name: 'Overview' }).click()`. The table scrolls in `overview-table-scroll`, with the people row in `overview-pinned-people`.
- **Detail.** Run `page.getByRole('radio', { name: 'Totals' }).click()` inside `getByRole('radiogroup', { name: 'Show on each card' })`. Radix gives every single-choice toggle this role.
- **PayNow.** Choose the `PayNow` button on the grand total card and type a number such as `9123 4567`. The card shows `PayNow QR codes ready`.
- **Wide list.** Run with `--viewport desktop`. The `person-total-<personId>` entries appear only there.
- **Proof.** The `summary` ARIA snapshot, `clipboard.txt`, and the downloaded `export-*.png`.

## Gotchas

- `person-total-<id>` exists only at 1024px and wider, with 5 or more people. On `phone`, read totals from the cards.
- Screen and PNG are drawn by separate renderers. A matching screen does not prove the PNG. Read the image. Intended differences are listed in `docs/EXPORT-PARITY.md`.
- The text summary formats a total as `Name: $22.78`, one line per person, after the receipt total.
- To read a PayNow code, decode the `src` of `getByAltText('PayNow QR for <name>')`, which is a PNG of that code alone. A QR reader such as jsQR expects one code in a picture and finds none in the saved image, which has one per person. Crop that to each card first.
- The exported file name carries the date (`split-lunch-08-11-2026.png`), so do not hardcode it.
- A receipt with no priced item, charge or printed total has no say in the currency of the combined total. Its tab stays.
- The grand total card splits the symbol from the amount (`RM\n19.18` in `innerText`). Match on `textContent()`.
- The summary's bottom bar has no `wizard-status`. Read its total from `page.locator('footer').first()`.
