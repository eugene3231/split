# Groups

A group is a running tab between friends. Each friend adds what they paid from their own phone, and the group page shows who owes whom. Groups are on in the dev server, which runs them on a fake server in `localStorage`. A production build has them only with the Supabase env vars set (see [SUPABASE.md](../../../../docs/SUPABASE.md)).

## Sub-features

- `group-create`, `group-join`, `group-expense`, `group-offline`, `group-receipt`, `group-settle`, `group-activity`. **Proven by `group-two-phones`.**
- `group-long-list` keeps the place in a list longer than its first draw: on Back, when a friend's change arrives, when a sheet opens and when the phone turns. **Proven by `group-long-list`.**
- `group-off` shows the wizard at every address in a production build without the env vars. **Not yet driven**, because the kit runs the dev server. `src/App.test.tsx` covers it.
- `group-conflict` flags two offline edits of one expense in Activity and offers a restore. **Not yet driven.**
- `group-paynow` shows a PayNow code beside a payment. **Not yet driven.**
- `group-account` signs in with an email code, which is `000000` on the fake server. **Not yet driven.**

## How to get to it (user POV)

- Open `/`, the home screen, and choose `New group`. The kit opens at `/split`, so go to `url` first.
- Open an invite link, `/join#<code>`, on another phone.

## Driving it with verify.mjs

- **Two phones.** Open a second tab with `page.context().newPage()` and name each phone in its address: `?phone=ana`, and `/join?phone=ben#<code>`. Don't use `profile()`: it has its own `localStorage`, so it can't reach the same fake server.
- **No signal.** Click the `Online` switch in the chip at the bottom left, or open the page with `?offline`.
- **Proof.** Check the `Your balance` region on both tabs. Neither tab needs a reload to see the other's change.

## Gotchas

- `shot(name, page)` takes the second tab. `step` always shoots the first one.
- Uncaught errors on a tab the journey opened itself are not counted. Listen for `pageerror` on it.
