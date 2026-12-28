# Agent evals

These evals score the tooling that agents use in this repo: `AGENTS.md`, the rules and skills, the docs, `scripts/`, the ESLint config and `.claude/settings.json`. Each case recreates a mistake that agents made here often. Each run is a real Claude Code session on your signed-in subscription.

## Run them

```bash
node evals/run.mjs                                      # your working tree, every case, 3 runs each
node evals/run.mjs --tooling origin/main,.              # main against your working tree
node evals/run.mjs --case triage-branches --runs 5
```

| Option           | Default | What it does                                                                                 |
| ---------------- | ------- | -------------------------------------------------------------------------------------------- |
| `--tooling`      | `.`     | Versions to score, separated by commas. `.` is your working tree; anything else is a git ref |
| `--case`         | all     | Case names, separated by commas                                                              |
| `--runs`         | `3`     | Runs of each case for each version                                                           |
| `--jobs`         | `4`     | Sessions at a time. Some cases start a browser or run tests, so 6 cores suit about 6         |
| `--model`        | `opus`  | Any model `claude --model` takes                                                             |
| `--effort`       | `high`  | Any level `claude --effort` takes                                                            |
| `--project-only` | off     | Leaves out your own `~/.claude` instructions, plugins and settings                           |

You need Claude Code, `pnpm` and `zsh`. The journey case also needs Chromium: `pnpm exec playwright install chromium`.

## Change something and score it

1. Edit the real file, such as `AGENTS.md` or `.agents/skills/verify/SKILL.md`. Nothing is copied into this folder.
2. Run `node evals/run.mjs --tooling origin/main,.` with the cases it should help.
3. Then run every case, to see what it made worse.

Two runs of the same version differ, so do not trust a gap that one run could close. Raise `--runs` before you decide.

## What a run does

- Copies the app from one pinned commit (`SOURCE` in `lib/fixture.mjs`) and adds the tooling from the version under test. The app stays the same, so only the tooling differs.
- Gives the agent an `origin` that is a folder beside the checkout, and a `gh` that always fails. Nothing is pushed or posted.
- Starts `claude --print` in `auto` permission mode under zsh, with your own `~/.claude` setup and without your account's connectors.
- Grades the transcript and the checkout with plain code. No model judges the result.

Every case also fails a run for these:

- **Shell errors:** the shell dropped, mangled or skipped part of a command.
- **Cut-off output:** a command printed more than Claude Code shows, so the agent saw only the first 2 KB.
- **Full runs:** the agent ran every test, check or journey, which the pre-push hook and CI already do.

A run that hits a usage limit is skipped, not scored.

Transcripts, checkouts and `report.md` stay in `~/.cache/split-runs/runs/<time>/`. Nothing deletes them, so clear that folder yourself now and then.

## Add a case

Add `cases/<name>.mjs`. Its default export has:

- `seen`: the real failure it recreates, and how often it happened. Keep private details out.
- `prompt`: what the user would type. Do not hint at the mistake.
- `setup({ dir, git })`: optional. Changes and commits to the checkout before the agent starts.
- `grade({ dir, git, start, calls, answer })`: returns named checks, each true or false.
- `minutes`: optional time limit, 6 by default.
- `mcpServers(dir)`: optional stand-ins for MCP tools, such as `stubs/pull-requests.mjs`.
