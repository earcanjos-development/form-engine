---
name: earcanjos-ci-on-demand
description: Run CI only when a change needs it or someone asks, from one tested script that git hooks, Claude Code hooks and GitHub workflows share. Classifies a branch as docs, code, infra or release, labels the PR (kind:*, needs-ci), runs the checks on the `ci` label or a manual run, and reports one `ci-result` check that branch protection can require. Use when wiring CI into a repo, when a PR needs a `CI:` line, when build minutes run short, or when adding an optional check (gates, smoke test of production URLs).
---

# CI on demand

CI costs minutes and waiting. It pays when it can catch something the local
gates did not: a clean environment, a release before it ships. So nothing
runs by default unless the repo says so, and anyone can ask for it on any
PR. The rules are code, not prose: the same script decides in the git hook,
the Claude Code hook and the workflow, so they cannot disagree, and its
tests prove the decisions.

## The kinds

`scripts/ci-kind.mjs` reads the changed paths. The first match wins:

| Kind | Paths (defaults) |
|---|---|
| release | `.release-please-manifest.json`, `release-please-config.json`, `CHANGELOG.md`, or a release branch (`release-please--*`, `changeset-release/*`) |
| infra | `.github/**`, `.githooks/**`, `.claude/settings.json`, `.claude/hooks/**`, `.agents/skills/*/scripts/**`, `.agents/skills/*/migrations/**`, `wrangler*.json(c)`, `Dockerfile` |
| docs | every path is `docs/**`, `**/*.md`, `.agents/**`, `changelog.d/**`, `.changeset/**` or `LICENSE` |
| code | anything else |

Each kind has a mode: `always` (CI runs on the PR) or `on-request` (it runs
only on the `ci` label or a manual run). The budget sets the defaults:

| Budget | release | infra | docs | code |
|---|---|---|---|---|
| `public` | always | always | on-request | on-request |
| `private` (default) | on-request | on-request | on-request | on-request |
| `private:free` | on-request | on-request | on-request | on-request |
| `private:minimal` | on-request | on-request | on-request | on-request |
| `private:medium` | always | on-request | on-request | on-request |

Pick the budget from what the repo's GitHub plan allows:

- `public`: a public repo. Actions minutes are free; require `ci-result`.
- `private`: a private repo on a plan with branch protection (Pro, Team).
  Require `ci-result`.
- `private:*`: a private repo on GitHub Free, which refuses branch
  protection and rulesets (HTTP 403). Nothing can require a check, so these
  have no `ci-result` job, and the local pre-push gates are the
  enforcement. All three keep Release Please (about 1 minute per merge).
  Keep the Actions spending limit at $0 (Settings, Billing): GitHub then
  stops jobs instead of billing. Pick the tier by how much of the free
  minutes (2,000 a month on Free) PRs may use; GitHub bills each job as at
  least a minute:

| Tier | Code PR push | Docs PR | PR title checked | Checks on GitHub |
|---|---|---|---|---|
| `private:free` | 0 min (no PR workflow) | 0 min | locally | by hand only |
| `private:minimal` | about 1 min (classify) | 0 min | locally | `ci` label or by hand |
| `private:medium` | about 2 min (classify, PR title) | 0 min | on GitHub | release PRs always; others on the `ci` label |

"Locally" is `ci-kind.mjs title "<title>"`, which the Claude Code hook also
runs on `gh pr create`; it reads the allowed types from `titleTypes` in the
config (default: the Conventional Commits list). `scripts/ci-setup.mjs
detect` asks GitHub which budget fits.

## Config: `.github/ci-on-demand.json`

Start from [templates/ci-on-demand.json](./templates/ci-on-demand.json).
Every key is optional:

- `budget`: `public`, `private`, `private:free`, `private:minimal` or
  `private:medium`.
- `titleTypes`: the PR title types `ci-kind.mjs title` accepts, for the
  tiers that check titles locally.
- `ci`: per-kind mode overrides, e.g. `{"code": "always"}`.
- `paths`: per-kind path globs; a list replaces that kind's defaults.
- `gates`: the one shell command that is "CI" for this repo, run the same way
  by the pre-push hook, the `verify` job and a person
  (`npm run ci`, `scripts/dev/qa.sh --check`).
- `prePush`: `false` turns the pre-push gates off.
- `smoke.urls`: URLs the smoke check calls; an entry is a string or
  `{"url": "...", "contains": "text"}`.

## Wiring a repo

The scripts run from the installed skill
(`.agents/skills/earcanjos-ci-on-demand/scripts/`), so `npx skills update`
upgrades every hook and workflow that calls them. The workflow files and the
hook are copied once by `scripts/ci-setup.mjs`, from the installed skill, in
any repo:

```bash
S=.agents/skills/earcanjos-ci-on-demand/scripts/ci-setup.mjs
node $S detect                     # which budget fits (asks GitHub with gh)
node $S plan --budget private:minimal   # what would change, file by file
node $S apply --budget private:minimal --gates "npm test"
                                   # write it; --force also replaces a changed ci.yml
                                   # and deletes the workflows the budget does not use
node $S check                      # exit 1 when a file is missing, unwanted or drifted
```

`apply` keeps every other key of an existing config, sets
`core.hooksPath` in this clone, and never replaces `checks.yml` or
`pr-title.yml` once written (they hold the stack's setup steps and the
repo's title types). `check` fits in a repo's gates
or pre-push, so a hand edit or a stale template shows up. Every command
takes `--dir <repo>`.

| Template | Goes to | Does |
|---|---|---|
| [templates/workflows/ci.yml](./templates/workflows/ci.yml) | `.github/workflows/ci.yml` (`private`, `public`) | classify and label every PR, run `checks` when needed, report `ci-result` |
| [templates/workflows/ci-minimal.yml](./templates/workflows/ci-minimal.yml) | `.github/workflows/ci.yml` (`private:minimal`, `private:medium`) | the same without `ci-result`; docs-only PRs skip it |
| [templates/workflows/pr-title.yml](./templates/workflows/pr-title.yml) | `.github/workflows/pr-title.yml` (`public`, `private`, `private:medium`) | the PR title is a Conventional Commit (`release-versioning`) |
| [templates/workflows/checks.yml](./templates/workflows/checks.yml) | `.github/workflows/checks.yml` | the optional checks, one parallel job each, run by hand or called |
| [templates/githooks/pre-push](./templates/githooks/pre-push) | `.githooks/pre-push` | the gates before a push, skipped for docs only |
| [templates/claude/settings.json](./templates/claude/settings.json) | merge into `.claude/settings.json` | Claude Code extra: blocks `gh pr create` without a `CI:` line before the PR exists |

Then:

1. `ci-setup.mjs apply --budget <budget> --gates "<cmd>"` (above) writes
   `.github/ci-on-demand.json`, the workflows and the hook.
2. Edit the setup steps of the `verify` job in `checks.yml` for the stack
   (Node by default).
3. Enable the git hook in every other clone: `git config core.hooksPath .githooks`
   (Node repos: a `"prepare"` script does it on `npm install`). A repo that
   already has a hook manager calls the same command from its pre-push.
4. Remove PR triggers from older workflows that ran the gates on every PR or
   on every push to `main`. A merged PR was already checked; the release
   checks what ships (`release-versioning`).
5. Branch protection, when the plan has it (`private`, `public`): require
   `ci-result` only. `release-versioning` ships the ruleset
   (`templates/main-ruleset.json`) and the token the release workflow then
   needs. On a `private:*` tier there is nothing to require.
6. A repo whose test runner finds `*.test.mjs` files (Vitest, Jest): exclude
   `.agents/**` and `.claude/**`. The skills ship `node:test` files, and the
   skills CLI links each installed skill into `.claude/skills/`
   (inquerito-casa, 2026-12-01: four "No test suite found" failures).

## Asking for CI

- On a PR: add the `ci` label. The checks run now and on every later push
  until the label is removed.
- On any branch, or a chosen set of checks: Actions, **Checks**, Run
  workflow, tick `verify`, `smoke`, or both.
- Locally: `node .agents/skills/earcanjos-ci-on-demand/scripts/ci-kind.mjs branch`
  prints this branch's kind, mode and the `CI:` line for the PR body.

## Adding a check

One boolean input in both input lists of `checks.yml` and one job gated on
it. It then runs in parallel with the others, by hand or from any workflow
that calls `checks.yml` with that input. `smoke` is the model: release or
deploy workflows call it after a deploy.

## Every agent, not only Claude

The git hook and the workflows are the enforcement: they run for Claude
Code, opencode, Codex, Cursor and people alike. The PR workflow also warns
when a PR body has no `CI:` line, whoever opened it. The Claude Code hook
only catches it earlier. Another agent's hook may call
`ci-kind.mjs hook claude` the same way (it reads the command from
`tool_input.command` on stdin and exits 2 to block).

## Rules

- Classification lives in `ci-kind.mjs` only. Change the defaults there,
  with a test, and per repo in the config. Never re-implement it in YAML.
- No `[skip ci]` in titles or commits: it also skips Release Please, and the
  kind already decides.
- `paths-ignore` on `ci.yml` only in repos without required checks: a
  skipped workflow reports no check, and a required one then blocks the
  merge.
- The decision depends only on the commit and its labels. Do not add rules
  based on the triggering event: a later skipped run would hide an earlier
  failure from branch protection.
- Each PR push costs about two billed minutes (classify and `ci-result`)
  when the checks are skipped. The `private:*` tiers cost less: see the
  tier table.

## It's working if

- A docs-only PR gets `kind:docs`, no `needs-ci`, and a green `ci-result`
  without the checks running.
- A code PR in a private repo gets `needs-ci`; adding `ci` runs the checks
  and removes `needs-ci`.
- `git push` of a docs-only branch prints "docs only, gates skipped".
- `gh pr create` without a `CI:` line is blocked in Claude Code, with the
  suggested line in the message.
- `ci-setup.mjs check` prints "matches budget <budget>".
