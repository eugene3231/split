# Supabase Setup

Groups sync through Supabase. The two env vars below also turn groups on. `groupsEnabled()` in `src/features/group-ledger/config.ts` is the one check:

| Build                     | Without the env vars                                   | With both set                   |
| ------------------------- | ------------------------------------------------------ | ------------------------------- |
| Production (`pnpm build`) | No groups. Every address opens the quick split wizard. | Groups, synced through Supabase |
| Dev server (`pnpm dev`)   | Groups on a fake server kept in `localStorage`         | Groups, synced through Supabase |

On the fake server everything works on one machine: open two browser tabs to act as two phones. The design is in [GROUP-LEDGER.md](GROUP-LEDGER.md).

## 1. Create the project

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard). The free tier is enough. Pick the region nearest your users (Singapore: `ap-southeast-1`).
2. In **Project Settings → API**, copy the **Project URL** and the **anon public** key.

## 2. Turn on sign-in

In **Authentication → Sign In / Providers**:

1. Turn on **Allow anonymous sign-ins**. This is how a friend joins with no account.
2. Leave **Email** on, with **Confirm email** on.

In **Authentication → Emails → Templates**, make both **Magic Link** and **Change Email Address** show the code, because the app asks for the 6-digit code rather than following a link. Add `{{ .Token }}` to each template body, for example:

```html
<p>Your Split code is <strong>{{ .Token }}</strong></p>
```

In **Authentication → URL Configuration**, set **Site URL** to where Split is deployed, and add `http://localhost:5173` under **Redirect URLs** for local development.

Anonymous sign-ins can be abused to create many users. Turn on **Authentication → Attack Protection → CAPTCHA** (Cloudflare Turnstile) before sharing the app widely. The app doesn't send a captcha token yet, so turning it on needs a small change in `src/features/group-ledger/backend/supabaseBackend.ts`.

## 3. Create the tables

The schema, row level security and functions are in `supabase/migrations/`. Either:

- **Dashboard:** open **SQL Editor**, then paste and run each migration file once, oldest first.
- **CLI:** `pnpm dlx supabase login`, `pnpm dlx supabase link --project-ref <ref>`, then `pnpm dlx supabase db push`.

The second migration, `20261229000000_broadcast_pokes.sql`, tells phones about new changes through Realtime broadcast. It adds a policy to `realtime.messages`, a table Realtime makes for itself. If it stops with `relation "realtime.messages" does not exist`, nothing was changed; Supabase asks for a support ticket in that case. It also stops, with `phones would never hear of new changes`, if the role running it may not write to that table.

The third, `20261229140000_carry_change.sql`, puts a small change inside that message and deletes the message in the same step, so Realtime keeps no copy of it. It stops with `may not delete` if the role running it can't.

A poke that fails never fails the save, so nobody sees an error. If friends' expenses only show up after a reload, run this in **SQL Editor**, add an expense, wait ten seconds and run it again:

```sql
select (select count(*) from realtime.messages where event = 'ops')
  + (select coalesce(sum(n_tup_del), 0) from pg_stat_user_tables
     where schemaname = 'realtime' and relname like 'messages%') as pokes;
```

If the number has not grown, the database sends no pokes. **Logs → Postgres** then has a warning that starts with `tell_members` or `WarnSendingBroadcastMessage` and gives the reason.

It needs no project setting. Every channel the app opens is private, so you can also turn off **Allow public access to channels** in **Realtime → Settings**. That disconnects every phone once, and a version of the app from before that migration can no longer open its channels.

Version 3 of the CLI needs `db push --remote`. Without the flag it pushes to a database on your own machine.

## 4. Set the env vars

Locally, copy `.env.example` to `.env.local` and fill it in:

```sh
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

On the host (Netlify or similar), add the same two variables to the build environment and redeploy. That deploy is the one that turns groups on: `/` becomes the home screen, and the wizard moves to `/split` with its draft kept. To turn groups off again, remove the variables and redeploy; groups stay on the server and on each phone. The anon key is meant to be public; row level security is what protects the data.

## 5. Check it

1. `pnpm dev`, open the app, create a group. In the dashboard, **Table Editor → ops** shows a `group.created` row.
2. Copy the invite link, open it in a private window, pick a name. Add an expense in one window; it appears in the other within a second.
3. Turn the network off in one window (DevTools → Network → Offline), add an expense, turn it back on. It syncs.

The same contract tests the fake passes can run against the real project, which checks the functions and row level security for real. It does not cover pokes, so check step 2 above by hand. Use a separate test project, because the tests create groups and anonymous users:

```sh
VITE_CONTRACT_SUPABASE_URL=https://<ref>.supabase.co VITE_CONTRACT_SUPABASE_ANON_KEY=<key> pnpm test backendContract
```

Without those variables the suite runs against the fake and against the migration loaded into an in-process Postgres (PGlite), in `sqlContract.test.ts`.
