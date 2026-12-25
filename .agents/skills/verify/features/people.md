# People

The People step is where a user lists everyone sharing the bill. They can add several names at once, remove someone with the × beside their name, and save the list as a named group to reuse later.

## Sub-features

- `people-add` adds one or more people from a comma-separated entry. **Proven by `manual-split`.**
- `people-remove` removes a person with the × beside their name, or everyone with `Remove all` after a confirm dialog. **`Remove all` proven by `confirm-destructive`, the × by `try-sample`.**
- `people-try-sample` loads Lunch for 3 from a link shown only on a blank split with no saved groups. **Proven by `try-sample`.**
- `people-group-save` saves the current people as a named group. **Not yet driven.**
- `people-group-load` loads a saved group back in. **Not yet driven.**

## How to get to it (user POV)

- Open the app. A new split starts on the People step, titled "Who's splitting the bill?".
- From any later step, choose `Back` in the bottom bar, or `Step 1: People` in the step nav.

## Driving it with verify.mjs

Preconditions:

- A fresh run with no people. `people-list` is not on the page.

- **Add.** Type names and submit. Run `page.getByTestId('people-input').fill('Dana, Eli')` and `page.getByTestId('people-add-btn').click()`. `people-list` holds one row per name.
- **Remove one.** Run `page.getByRole('button', { name: 'Remove Dana' }).click()`. The row closes up and is gone from `people-list`.
- **Remove all.** Run `page.getByRole('button', { name: 'Remove all' }).click()`, then confirm with `page.getByRole('alertdialog').getByRole('button', { name: 'Remove all' }).click()`. `people-list` goes away.
- **Save group.** Run `page.getByTestId('save-group-btn').click()`, `page.getByTestId('save-group-name-input').fill('Housemates')`, and `page.getByTestId('save-group-submit').click()`. The `saved-groups` section lists `Housemates`, and `storage()['split:saved-groups:v1']` has it.
- **Load group.** After `Remove all`, run `page.getByTestId('saved-groups').getByRole('button', { name: /Housemates/ }).click()`. The same names are back in `people-list`.
- **Proof.** `aria('people', page.getByTestId('wizard-step-panel'))` and `storage()['split:receipt-draft:v1'].people`.

## Gotchas

- `Remove all` opens the `Remove everyone?` dialog, whose confirm button is also named `Remove all`. Scope the second click to `getByRole('alertdialog')`.
- Tapping a name does nothing. Only the × removes someone.
- `Continue` stays disabled with no people. Asserting the label alone proves nothing.
- Saved groups live in their own key, `split:saved-groups:v1`, and outlive `Reset split`.
