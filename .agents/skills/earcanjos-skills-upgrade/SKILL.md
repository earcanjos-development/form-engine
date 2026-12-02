---
name: earcanjos-skills-upgrade
description: Upgrade a repo's earcanjos skills with one command, npm run skills:upgrade, to the latest main or a named release, stopping at breaking changes until the target is named, and running each skill's migration scripts once. Use when updating the skills in a repo, when a skills release has breaking changes, or when writing a breaking change to a skill (it ships a migration).
---

# Skills upgrade

`npx skills update` moves every skill to its newest commit without saying
what changed or whether anything breaks. This skill wraps it in one command
that reads the history first.

## Using it

Once per repo, in `package.json`:

```json
"skills:upgrade": "node .agents/skills/earcanjos-skills-upgrade/scripts/upgrade.mjs"
```

| Command | Does |
|---|---|
| `npm run skills:upgrade` | every `earcanjos-*` skill to the latest `main` (a repo pinned to releases: the latest release); stops if a skill this repo uses has a breaking change |
| `npm run skills:upgrade 0.10.0` | to that release, pinned (`v0.10.0` and `@0.10.0` work too); `skills update` then keeps the pin |
| `npm run skills:upgrade main` | to the latest `main`, breaking changes accepted, unpinning a pinned repo |
| `npm run skills:upgrade check [target]` | the plan only: commits, breaking changes, migrations to run |

Naming the target is the confirmation; there is no `-y`. An agent that hits
the stop shows the breaking changes and the command to the operator instead
of running it.

A breaking change is a commit on the skills repo whose title has `!` before
the colon (`feat(ci-on-demand)!: ...`) or whose body has a
`BREAKING CHANGE:` line, and that touches a skill this repo installed.

A plain run also stops when the range is too long to check (more than 250
commits), and fails before installing anything when a skill is gone at the
target (renamed or removed: read the release notes, then
`npx skills remove` it). An upgrade never adds new skills; add those with
`npm run skills:add`.

After installing, it runs every migration the installed skills ship that
this repo has not run yet, and records each one as its own file,
`.agents/skills-migrations/<skill>/<NNNN-slug>` (the date and the version),
so two upgrade PRs never conflict on it. Commit them. If a migration fails,
fix the cause and run the same command again: the ones already recorded are
skipped. Then review the diff, run the gates, and open a PR (`human-pr`).

The installed names and agents stay as they are: the script reinstalls each
skill under its lock name, for the agents in `package.json`
`config.skillAgents`.

## Writing a breaking change (in the skills repo)

When a change to a skill needs edits in the repos that use it (a renamed
config key, a moved file, a workflow that must change), it ships:

1. A Conventional Commit PR title with `!`: `feat(ci-on-demand)!: ...`, and
   the what and why under `BREAKING CHANGE:` in the squash body.
2. A migration: `<skill>/migrations/NNNN-<slug>.mjs`, numbered in order,
   Node stdlib only, run from the consumer's repo root. It must:
   - make the edit, or print the manual step when it cannot;
   - be safe to run twice (check before changing, change nothing the second
     time);
   - exit non-zero on failure, so the upgrade stops before recording it.
3. A test next to it, `NNNN-<slug>.test.mjs`, that runs it twice on a
   fixture (`node --test`). The skills repo's `scripts/migrations.test.mjs`
   fails on a migration without a test, a bad name, or a gap in the numbers.

A change that needs no edit in consumers is not breaking: no `!`, no
migration.

## It's working if

- `npm run skills:upgrade check` lists the commits and any breaking changes
  without changing a file.
- A plain upgrade across a breaking change stops and prints the command to
  take it; the named target goes through.
- A new migration runs once, and a file under `.agents/skills-migrations/<skill>/` records it.
