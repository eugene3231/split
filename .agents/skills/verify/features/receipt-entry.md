# Receipt entry

The Receipt step is the first screen. It is where a user records what was on the bill: items and prices, charges such as service charge and GST, the receipt's currency, and the printed total to check against. Items can be typed by hand or read from a photo by Gemini.

## Sub-features

- `receipt-items` types item names and prices, and adds more rows. **Proven by `manual-split`.**
- `receipt-charges` turns charges on or off and sets them as a percent or an amount. **Not yet driven.**
- `receipt-currency` changes the receipt currency, and a new receipt starts in the open one's. **Proven by `receipt-tabs`.**
- `receipt-printed-total` enters the printed total and shows the reconciliation notice when it differs. **Not yet driven.**
- `receipt-multi` adds receipts as tabs, removes one that is not open after a confirm dialog, and names each new one uniquely. **Proven by `receipt-tabs`.**
- `receipt-scan` uploads a photo and fills items and charges from Gemini. **Proven by `receipt-scan`.**
- `receipt-scan-next-step` makes scanning the one solid action on the card once a photo is there. Without a key that button reads `Add Gemini key to scan` and opens the key dialog. After a successful scan it drops to an outlined `Scan again`. **Proven by `scan-next-step`.**
- `receipt-scan-replace` asks `Replace this receipt's items?` before a scan over anything it would replace: a named, priced or discounted item, a printed total, rounding, a changed charge, or an earlier scan. An untouched receipt scans straight away. **Proven by `confirm-scan-replace`.**
- `receipt-try-sample` loads Lunch for 3 from a link shown only on a blank split with no saved groups. **Proven by `try-sample`.**

## How to get to it (user POV)

- Open the app. A new split starts here, titled "What's on the bill?".
- From any step, choose `Step 1: Receipt` in the step nav.

## Driving it with verify.mjs

Preconditions:

- None. A fresh run opens here.

- **Type items.** A new receipt starts with one blank row. Fill it with `page.getByPlaceholder('Item name').last().fill('Laksa')` and `page.getByRole('textbox', { name: 'Price' }).last().fill('12.00')`. Add the next row with `page.getByTestId('receipt-add-item-btn').click()`. The Items count beside the heading goes up and the totals panel updates.
- **Charges.** Each charge is a `switch` named after it (for example `Service Charge`, or `Bill discount`). Its value field is named `<label> percent` or `<label> amount`, and `<label> as an amount` and `<label> as a percent` flip the mode. With `Tip` on, `getByRole('radio', { name: '20%' })` and the other presets sit under its field. The tip is left out of `Receipt total` in the panel and the bottom bar.
- **Currency.** Run `page.getByRole('combobox', { name: 'Receipt currency' }).selectOption('IDR')` (a native `select`). Prices re-render with that currency's symbol.
- **Printed total.** Run `page.getByTestId('receipt-total-input').fill('20.00')`. A reconciliation notice appears when it differs from the computed total, and the bottom bar shows `Mismatch` with the gap.
- **Another receipt.** Run `page.getByRole('button', { name: 'Add receipt' }).click()` (`receipt-add-receipt-btn`). A new tab appears in the `Receipts` tab list and opens.
- **Remove a receipt.** Run `page.getByRole('button', { name: 'Remove Receipt 1' })` with `.tap()` on a phone and `.click()` on desktop. The button is named after the receipt and exists only while there are two or more. It opens the `Remove <name>?` dialog; confirm with `Remove receipt`. The open tab is the one with `data-state="active"`.
- **Scan.** Copy `journeys/receipt-scan.mjs`. It answers Gemini with `page.route('https://generativelanguage.googleapis.com/**', …)` and a body `{ candidates: [{ content: { parts: [{ text: JSON.stringify(receipt) }] } }] }`, where `receipt` matches `geminiReceiptSchema` in `src/features/receipt-scanner/logic/gemini-schema.ts`. Open the dialog with `page.getByRole('button', { name: 'Add key' }).click()`, fill `getByRole('textbox', { name: 'API key', exact: true })` with any string and choose `Save`. Upload with `getByTestId('receipt-file-input').setInputFiles({ name, mimeType, buffer })`, then click `scan-receipt-btn`. `scan-shimmer` shows until the route answers, then the item rows hold the scanned items and each detected charge shows `Detected via <source>`.
- **Proof.** `aria('receipt', page.getByTestId('wizard-step-panel'))` and `storage()['split:receipt-draft:v1'].receipts`.

## Gotchas

- While the only receipt is blank, the page has just the scan card, one item row and the sample link. The receipt tabs, `Add receipt` and the charges appear once something is typed or scanned.
- New receipts start with Service Charge and GST switched off, so $15.00 of items totals $15.00. Switching one on fills in 10% or 9%.
- `Add key` is on the scan card only while the receipt has no photo and opened with no priced items. With a photo, `scan-receipt-btn` opens the dialog instead.
- On a touch screen `+ Discount` shows once its row has been used. Focus the item's name or price first.
- On the phone viewport `locator.click()` sends mouse events, not a touch. Use `locator.tap()` to press as a finger does; `receipt-tabs` picks by `navigator.maxTouchPoints`.
- A tab's `innerText` includes the icon names `edit` and `close`. Read the name from the tab's first `span`.
- The Gemini key is stored in `sessionStorage` only, so a fresh run never has one.
- Never scan against the real Gemini API from a journey. It needs the user's key and costs money.
- `getByPlaceholder('AIza…')` and `getByLabel('API key')` both failed in past runs (a typed `…` never matches, and the label also matches the dialog's name). Use the exact textbox name above.
- The draft keeps prices as text in `amountInput` (`'6.50'`), not as numbers.
- `scan-receipt-btn` is one button with four states: `Add Gemini key to scan`, `Scan receipt`, scanning (disabled), and `Scan again`. Match by testid to click it and by name to check which state it is in.
- Scanning a receipt that already holds something opens an `alertdialog`. Choose `Scan and replace` or `Cancel`. Gemini gets no request until it is confirmed.
- Scan state is per receipt, so adding a second receipt gives an untouched one to scan. The confirm covers the active receipt only.
- The note beside the photo, such as `Photo added. Scan it to fill in the items.`, is also in an `sr-only` status line with the file name in front, so `getByText` can match both. Use `.first()` or an exact file name.
- A button's fill changes over a short transition. Poll a colour check, or it can read the old fill.
- Make the fixture's `total` equal subtotal plus its charges, or the reconciliation notice appears.
