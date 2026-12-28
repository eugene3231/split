# Group sync model

A TLA+ model of how group changes travel between phones: each tab's sync engine, the phone's `localStorage` that its tabs share, and the server's rules. TLC checks every order of steps within the bounds below. Run it with `pnpm formal:sync`. How to use it while changing the code: [.agents/skills/sync-engine-model/SKILL.md](../../.agents/skills/sync-engine-model/SKILL.md).

## Properties

| Name                  | In plain words                                                                                            | Harm if broken                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `ServerOrder`         | `group.created` is seq 1.                                                                                 | The fold ignores what comes before `group.created`, so a friend's first expense is lost. |
| `ExactlyOnce`         | No op is in the server log twice.                                                                         | An expense retried after a lost reply is counted twice.                                  |
| `ConfirmedIsPrefix`   | A phone's confirmed log is the server's log from seq 1 with no gaps.                                      | Phones fold different logs and show different balances.                                  |
| `NothingDropped`      | A submitted op is on the server or still queued on its phone, unless the server rejected it.              | An expense typed offline disappears.                                                     |
| `OwnChangesStored`    | A submitted op is in its phone's outbox or stored log, never only in memory (one tab).                    | Reloading a full phone hides your own expense until the next sync.                       |
| `QuietMeansConverged` | When no engine has anything left to do, every phone holds the server's whole log and has an empty outbox. | A phone sits "synced" while missing friends' expenses, or its own.                       |
| `Delivered`           | Every op the server can take reaches it (temporal).                                                       | An expense never leaves the phone.                                                       |
| `Converges`           | Once people stop editing, every phone ends up holding the server's log (temporal).                        | Friends see different balances for good.                                                 |

On a phone with no room for the log, "holds" means that every open tab shows it, and an op may stay queued after it reaches the server.

`QuietMeansConverged` is the checkable core of `Converges` at the larger bounds: liveness checking is about 25 times slower in TLC, so the temporal properties run only in `Liveness` and `FullReload`. `Quiet` cannot see a run that loops for ever; they can.

## Models and bounds

| Model         | What it holds                                                                                                               | Faults                                                                 | Distinct states | Time |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------- | ---- |
| `TwoTabs`     | Ana's phone with two tabs of the group open; ops `created`, `a1`; a friend outside the model writes `f1` at any time.       | none                                                                   | 6.4 M           | 60 m |
| `TwoPhones`   | Ana and Ben, one tab each; Ben's `bTooBig` is rejected; Ben may open the link before the group exists.                      | 2 lost requests/replies, failed pushes or pokes with no `seq`, 1 crash | 8.2 M           | 41 m |
| `Liveness`    | Ana (`created`, `a1`) and Ben (`b1`), one tab each, weak fairness for every engine.                                         | 1 fault, 1 crash                                                       | 0.91 M          | 74 m |
| `FullReload`  | Ana, one tab, on a phone with no room for the confirmed log until something frees it (`created`, `a1`, friend op `f1`).     | 1 fault, 1 crash                                                       | 0.02 M          | 1 m  |
| `FullTwoTabs` | Ana, two tabs, on a phone with room for one confirmed op until something frees the rest (`created`, friend ops `f1`, `f2`). | none                                                                   | 3.0 M           | 30 m |

`PUSH_BATCH_SIZE` is 2 and `PULL_PAGE_SIZE` is 1 in every model, so multi-batch pushes and multi-page pulls happen. Times are from one or two workers on a busy 6-core server. The smaller models before pokes carried a `seq` took under 2 minutes each on a 10-core laptop. The two tabs in `TwoTabs` and `FullTwoTabs` are interchangeable, so they count each mirrored pair of states once.

## Assumptions

- Each tab's synchronous JavaScript between two awaits is one step. Two tabs are two processes, so `deviceLog.confirm`'s read of the stored log and its write are two steps: another tab may write in between.
- Every insert pokes every open tab of every member phone, the sender's included, with the op's `seq`. Pokes arrive in any order. Supabase pokes again on every resubscribe, so a dropped socket delays a poke rather than losing it. That poke, and one from an error payload, has no `seq`; the model counts each as a fault.
- A storage write reaches every other open tab of the phone as a `storage` event, in order.
- A locked-out tab (invite opens nothing) is eventually shown again or comes back online.
- Something else may free a full phone's storage at any time, or never. Every open tab then hears of it: another tab as a `storage` event for a removed key, the tab that forgot a group directly. Own ops always fit.
- One user per phone, never switching account; so the `reentering` step never runs.

## Broken variants

`formal/sync/run.sh --variants` checks that each property can fail. Each variant is one change to the code, made in the model by `Variant`:

| Variant                 | The change                                                                                | Fails                 | Counterexample      |
| ----------------------- | ----------------------------------------------------------------------------------------- | --------------------- | ------------------- |
| `no-idempotency`        | `append_ops` inserts an op id it already holds.                                           | `ExactlyOnce`         | 5 states            |
| `create-then-insert`    | `create_group` makes the group and its first op in two transactions.                      | `ServerOrder`         | 8 states            |
| `no-gap-cut`            | `deviceLog.confirm` keeps ops past a gap.                                                 | `ConfirmedIsPrefix`   | 23 states           |
| `drop-on-lost-reply`    | The engine drops a batch whose push reply was lost.                                       | `NothingDropped`      | 7 states            |
| `snapshot-shrink-check` | The engine before e215b90: a tab pulls again only if its last reload showed a longer log. | `QuietMeansConverged` | 40 states           |
| `no-retry-timer`        | A failed run arms no retry timer.                                                         | `Delivered`           | 12 states (a cycle) |
| `ignore-pokes`          | The engine ignores realtime pokes.                                                        | `Converges`           | 24 states (a cycle) |
| `forget-mid-run-poke`   | A poke that lands during a run is not remembered.                                         | `QuietMeansConverged` | 21 states           |
| `forget-overflow`       | The engine before this rule: a log that does not fit is forgotten, not held in memory.    | `QuietMeansConverged` | 9 states            |
| `never-store-again`     | A log that did not fit is not stored when room is freed.                                  | `QuietMeansConverged` | 11 states           |
| `retire-in-memory`      | An own op leaves the outbox although the log that holds it is only in memory.             | `OwnChangesStored`    | 9 states            |

A tab that keeps its in-memory log after another tab wrote the stored one is not a variant: a later pull always repairs it, so no property fails. `deviceLog.test.ts` covers that rule by example, and `deviceLog.properties.test.ts` for random steps of two tabs.

## Not covered

Op contents and the fold, sessions and account switches (`reentering`), the unreadable-op reread, a phone too full to store its own ops (`unstored`), `forgetGroup`, retry wait lengths, more than two tabs or two phones, more than three ops per model.
