# Assign items

The Items step is where a user says who had what. By person, they pick a person and tick what that person had. By item, they open an item and tick everyone who shared it. Shares can be uneven, and whatever is left can be split evenly at the end.

## Sub-features

- `assign-by-person` ticks items for one person, then moves to the next with `Next: <name>`. **Proven by `manual-split` and `test-split-summary`.**
- `assign-active-person` keeps the active person's name and avatar on screen while the list is scrolled, in the sticky receipt header and the bottom bar. **Proven by `items-active-person`.**
- `assign-by-item` opens an item and ticks everyone who shared it. **Not yet driven.**
- `assign-shares` sets an uneven share with the stepper or by typing an amount or percent. **Not yet driven.**
- `assign-split-all` splits every item on one receipt evenly with `Split all evenly`, after a confirm dialog that warns when it replaces earlier choices. **Proven by `confirm-destructive`.**
- `assign-split-leftovers` splits every item still left evenly, after a confirm dialog. **Not yet driven.**
- `assign-totals-currency` shows each person's running total, in the rail and in the bottom bar's `<name> owes`, in the currency the bill totals in. **Proven by `foreign-totals`.**

## How to get to it (user POV)

- From Receipt with at least one priced item, choose the bottom-bar continue button (`Who had what`).
- Loading an example split from the header menu lands here directly.

## Driving it with verify.mjs

Preconditions:

- People and at least one priced item exist, or an example split is loaded.

- **By person.** The rail `getByRole('group', { name: 'Whose items' })` holds one button per person, with the active one `aria-pressed`. Tick an item with `page.getByRole('checkbox', { name: 'Laksa', exact: true }).click()`. The bottom bar reads `Next: <name>` until every item has someone and every person has something, then `See summary`. On the last person it reads `Split N left evenly` when items are still left.
- **Whose items.** Each receipt is `getByRole('region', { name: <receipt> })`. By person, its level 2 heading reads `Alice's items` with the accessible name `Alice's items on <receipt>`, and the receipt's name is the smaller line below. By item, the heading is the receipt's name.
- **By item.** Switch with `page.getByRole('radio', { name: 'By item' }).click()`. Open a row with its `item-claim-toggle-<itemId>` checkbox, tick people, and go on with `item-claim-next-<itemId>`.
- **Shares.** On the active person's item, ticking it opens the stepper and shortcuts on a second line (`claim-item-actions-<itemId>`). One row shows them at a time. On another row, tap the amount (`claim-item-amount-<itemId>`) to open them, and tap it again to type a share.
- **Treat.** With the row's controls open, click `claim-item-treat-<itemId>` (`getByRole('button', { name: 'Alice treats everyone to this' })`). The row then reads `Alice's treat`, and `Only Alice` ends it. On everyone else's screen the item's checkbox is disabled.
- **Split leftovers.** With items left, choose the bottom bar `Split N left evenly`. A dialog lists them in `split-leftovers-list`. Confirming assigns them and the bar moves on.
- **Proof.** `storage()['split:receipt-draft:v1'].receipts[n].items[m].assignment.shares` maps person ids to weights. Map ids to names through `draft.people`.

## Gotchas

- Each receipt section has its own `Split all evenly` button, so pick one with `.first()` or `.last()`. It always opens `Split all items evenly?`; confirm with `Split evenly`.
- Item rows are Radix checkboxes. `getByRole('button', { name: 'Laksa' })` finds nothing.
- The rail and `<name> owes` amounts count up over a moment. Wait for the final figure with `waitForFunction` before asserting on it or citing the screenshot.
- The bottom bar's label changes after each tick. Wait for the label you expect before clicking, as the shipped journeys do with `waitForFunction`.
- An item other people already have in full stays in the list but fades. It is still clickable.
- Uneven shares are set By person only.
- The full-page shot after a step moves the sticky headers. To show a scrolled screen, take `page.screenshot()` of the viewport as `items-active-person` does.
- Loading a fully assigned example split plays `All assigned` over the bottom bar for 1.6 seconds. Wait for `claim-all-assigned` to be detached before reading `<name> owes`.
- `text-wrap: pretty` on `p` in `src/index.css` beats `truncate`, so a `<p>` that must stay on one line wraps. Use a `<span>` or `<div>`.
