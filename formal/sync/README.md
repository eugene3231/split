# Group sync model

A TLA+ model of how group changes travel between phones: each tab's sync engine, the phone's `localStorage` that its tabs share, and the server's rules. TLC checks every order of steps within the bounds below. Run it with `pnpm formal:sync`. How to use it while changing the code: [.agents/skills/sync-engine-model/SKILL.md](../../.agents/skills/sync-engine-model/SKILL.md).

## Properties

| Name                  | In plain words                                                                                                                       | Harm if broken                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `ServerOrder`         | `group.created` is seq 1.                                                                                                            | The fold ignores what comes before `group.created`, so a friend's first expense is lost. |
| `ExactlyOnce`         | No op is in the server log twice.                                                                                                    | An expense retried after a lost reply is counted twice.                                  |
| `ConfirmedIsPrefix`   | A phone's confirmed log is the server's log from seq 1 with no gaps.                                                                 | Phones fold different logs and show different balances.                                  |
| `StoresNoGap`         | What a tab is about to store starts no later than right after its stored log (`Pokes` only: a second tab can cut the log meanwhile). | A phone throws away a change it was just given, and shows it only after a later message. |
| `NothingDropped`      | A submitted op is on the server or still queued on its phone, unless the server rejected it.                                         | An expense typed offline disappears.                                                     |
| `QuietMeansConverged` | When no engine has anything left to do, every phone holds the server's whole log and has an empty outbox.                            | A phone sits "synced" while missing friends' expenses, or its own.                       |
| `Delivered`           | Every op the server can take reaches it (temporal).                                                                                  | An expense never leaves the phone.                                                       |
| `Converges`           | Once people stop editing, every phone ends up holding the server's log (temporal).                                                   | Friends see different balances for good.                                                 |

`QuietMeansConverged` is the checkable core of `Converges` at the larger bounds: liveness checking is about 25 times slower in TLC, so the temporal properties run only in `Liveness`. `Quiet` cannot see a run that loops for ever; `Liveness` can.

## Models and bounds

| Model          | What it holds                                                                                                         | Faults                                                                  | Distinct states | Time |
| -------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------- | ---- |
| `TwoTabs`      | Ana's phone with two tabs of the group open; ops `created`, `a1`; a friend outside the model writes `f1` at any time. | none                                                                    | 6.5 M           | 27 m |
| `TwoTabsLossy` | Ana's phone with two tabs; op `created`; a friend outside the model writes `f1`, `f2`.                                | 1 as in `TwoPhones`                                                     | 3.6 M           | 12 m |
| `TwoPhones`    | Ana and Ben, one tab each; Ben's `bTooBig` is rejected; Ben may open the link before the group exists.                | 2 lost requests/replies, failed pushes, lost or repeated pokes, 1 crash | 15.9 M          | 40 m |
| `Pokes`        | Ana, one tab; a friend outside the model writes `f1`, `f2`, `f3`, so several pokes wait at once.                      | 2 as in `TwoPhones`, 1 crash                                            | 0.39 M          | 2 m  |
| `Liveness`     | Ana (`created`, `a1`) and Ben (`b1`), one tab each, weak fairness for every engine.                                   | 1 fault, 1 crash                                                        | 1.34 M          | 96 m |

`PUSH_BATCH_SIZE` is 2 and `PULL_PAGE_SIZE` is 1 in every model, so multi-batch pushes and multi-page pulls happen. Times are from one or two workers on a busy 6-core server. The smaller models before pokes carried a `seq` took under 2 minutes each on a 10-core laptop. The two tabs in `TwoTabs` and `TwoTabsLossy` are interchangeable, so each counts each mirrored pair of states once.

## Assumptions

- Each tab's synchronous JavaScript between two awaits is one step. Two tabs are two processes, so `deviceLog.confirm`'s read of the stored log and its write are two steps: another tab may write in between.
- A poke may carry the op at its `seq` or not, and the model tries both each time. The code sends it for a push of one small op; the model also lets it come with the last op of a longer push, which is stricter.
- Every push that adds an op pokes every open tab of every member phone once, the sender's included, with the group's new head. Pokes arrive in any order. The poke for `create_group`'s first op is left out, so the properties hold without it. A poke can be lost or come twice; the model counts each as a fault. The adapter pokes again on every rejoin, so a lost poke is followed, at some later time, by one with no `seq`. A poke that can't be read is the same with no time between.
- A storage write reaches every other open tab of the phone as a `storage` event, in order.
- A locked-out tab (invite opens nothing) is eventually shown again or comes back online.
- One user per phone, never switching account; so the `reentering` step never runs.

## Broken variants

`formal/sync/run.sh --variants` checks that each property can fail. Each variant is one change to the code, made in the model by `Variant`:

| Variant                 | The change                                                                                | Fails                 | Counterexample      |
| ----------------------- | ----------------------------------------------------------------------------------------- | --------------------- | ------------------- |
| `no-idempotency`        | `append_ops` inserts an op id it already holds.                                           | `ExactlyOnce`         | 5 states            |
| `create-then-insert`    | `create_group` makes the group and its first op in two transactions.                      | `ServerOrder`         | 8 states            |
| `no-gap-cut`            | `deviceLog.confirm` keeps ops past a gap.                                                 | `ConfirmedIsPrefix`   | 23 states           |
| `drop-on-lost-reply`    | The engine drops a batch whose push reply was lost.                                       | `NothingDropped`      | 7 states            |
| `snapshot-shrink-check` | The engine before e215b90: a tab pulls again only if its last reload showed a longer log. | `QuietMeansConverged` | 36 states           |
| `no-retry-timer`        | A failed run arms no retry timer.                                                         | `Delivered`           | 12 states (a cycle) |
| `ignore-pokes`          | The engine ignores realtime pokes.                                                        | `Converges`           | 24 states (a cycle) |
| `forget-mid-run-poke`   | A poke that lands during a run is not remembered.                                         | `QuietMeansConverged` | 21 states           |
| `poke-old-head`         | A poke carries the head from before the push.                                             | `QuietMeansConverged` | 23 states           |
| `carry-past-gap`        | An idle engine takes any carried op past its log, not only the next one.                  | `StoresNoGap`         | 12 states           |
| `carry-late-poke`       | An idle engine takes the next op from a poke that came after a newer one.                 | `QuietMeansConverged` | 40 states           |
| `carry-uncounted-pull`  | An idle engine counts only pokes, not pulls, when it judges whether a poke is the newest. | `QuietMeansConverged` | 39 states           |

## Not covered

Op contents and the fold, sessions and account switches (`reentering`), the unreadable-op reread, a phone too full to store the confirmed log or its own ops (`syncMachine.test.ts` checks that a poke does not make it run for ever), `forgetGroup`, retry wait lengths, a run cut short with pages left to pull (`syncMachine.test.ts` checks that the tab then stores no carried op), a closed tab that never opens again (`syncMachine.test.ts` checks that a tab with a change to send runs instead of storing a carried op), more than two tabs or two phones, more than three ops per model.
