---
name: earcanjos-release-versioning
description: Version and release a repo with a deferred bump, so parallel PRs never conflict on the version file or CHANGELOG. Use when wiring versioning or releases into a repo in any language (Node, Python, Go, Rust, Java, PHP, Ruby, plain files), writing a PR title in a repo that releases from Conventional Commits, or when a Release PR shows nothing or the wrong version.
---

# Release versioning: bump once, in the release PR

One rule prevents the conflict storm: **no feature PR edits the version or
the changelog.** Both are generated. The bump happens once, in one release
PR, from the history since the last tag.

## The model

1. A feature PR carries code and a Conventional Commits title. Nothing else.
2. On each push to the default branch, the release tool opens or updates a
   single release PR. It reads the conventional commits since the last tag,
   bumps the version and writes `CHANGELOG.md`.
3. Merging the release PR is the human gate: it creates the tag and the
   release, and can trigger publish or deploy.

| Commit or PR title | Bump |
|---|---|
| `feat:` / `feat(scope):` | minor |
| `fix:` / `perf:` | patch |
| `feat!:` / `fix!:` / a `BREAKING CHANGE:` footer | major |
| `docs:` `chore:` `refactor:` `test:` `ci:` `build:` `style:` `revert:` | none (still listed) |

While the version is below 1.0.0, set `"bump-minor-pre-major": true` in
`release-please-config.json` (manifest mode; it is not an action input) so a
breaking change bumps the minor version, not the major. Without a previous
release, Release Please proposes 1.0.0. To keep the current version line, use
manifest mode and set `.release-please-manifest.json` to today's version, or
set the `release-as` input for one release.

## The merge method decides what gets read

The release tool reads **commit subjects on the default branch**:

- **Squash merge:** the PR title becomes the subject. Validate PR titles and
  commit messages on the branch stay free. This is the easiest fit with
  `human-commit`. Set the repo to squash only, with the PR title as the
  default subject.
- **Merge commit:** the `Merge pull request ...` subject is ignored and every
  branch commit is read, so each commit subject needs a conventional prefix.
  Validating the PR title alone does nothing.
- **Rebase merge:** the same as merge commit, minus the merge commit.

Pick one per repo and write it in its `AGENTS.md`. "Nothing got released" is
almost always a merge method that does not match the check.

In such a repo, `human-pr` and `human-commit` still apply. Only the first
word changes: `feat: add offline export`, not `Add offline export`.

## Choose the tool by stack

| Stack | Version lives in | Tool |
|---|---|---|
| Node, one package | `package.json` | Release Please, `release-type: node` |
| Node monorepo publishing packages that depend on each other | each `package.json` | Release Please manifest mode with the `node-workspace` plugin |
| Python package | `pyproject.toml` (`[project] version`), `setup.py`/`setup.cfg`, `<pkg>/__init__.py` | Release Please, `release-type: python` |
| Python, version set dynamically (hatch-vcs, setuptools-scm) | the git tag | Release Please, `release-type: simple`: the tag is the version |
| Python app or script repo, no package | `pyproject.toml` or `version.txt` | `python` or `simple`, plus `extra-files` for any other place the version appears |
| Go | the git tag only | Release Please, `release-type: go` |
| Rust | `Cargo.toml` (crate or workspace) | Release Please, `release-type: rust` |
| Java | `pom.xml` | Release Please, `release-type: maven` |
| PHP / Ruby / Dart / Elixir / Helm | `composer.json` / `version.rb` / `pubspec.yaml` / `mix.exs` / `Chart.yaml` | Release Please, `php` / `ruby` / `dart` / `elixir` / `helm` |
| Anything else (Bash, docs, mixed) | `version.txt` | Release Please, `release-type: simple` |
| Several packages in one repo, any languages | each package | Release Please manifest mode: `release-please-config.json` + `.release-please-manifest.json`, one entry per path, each with its own `release-type` |

A version string anywhere else (a constant in code, a README badge, a Docker
label) goes in `extra-files`, with an `x-release-please-version` comment on
that line. Do not keep a second copy by hand.

Our repos, public and private, all use Release Please (ADR 0013 in
earcanjos-development/skills), so every repo releases the same way.
Alternatives, for repos outside ours where Release Please does not fit:

- **No human gate wanted:** semantic-release (Node), or
  python-semantic-release (Python). Each push releases straight away. Still
  no per-PR conflicts.
- **No CI bot at all, any language:** Commitizen (`cz bump` writes the
  version, changelog and tag locally; `cz check` validates messages).

Workflows, config and per-language files are in
[references/github.md](./references/github.md),
[references/python.md](./references/python.md),
[references/gitlab-bitbucket.md](./references/gitlab-bitbucket.md) and, for
packages published to npm, [references/npm.md](./references/npm.md).

## Releasing: when, which version, and checks

Start from [templates/release-please.yml](./templates/release-please.yml)
(manifest mode). It needs the skill's
[scripts/next-version.mjs](./scripts/next-version.mjs) and, for the checks,
`ci-on-demand` (its `checks.yml` and `.github/ci-on-demand.json`).

- **When:** the release PR stays open and collects every merged PR. Merge
  it when you want a release; leave it open to batch more. Skipping a minor
  release costs nothing.
- **Which version:** Actions, Release Please, Run workflow, `bump` =
  `patch`, `minor` or `major`. It pushes an empty commit to `main` with a
  `Release-As: x.y.z` footer (computed from the manifest), and the release
  PR takes that version. `auto` keeps the version from the commit titles.
- **Checks:** when the release PR merges, the tag and GitHub release come
  first, then the checks run only if the repo's mode for the `release`
  kind is `always` (`ci-on-demand`: default for public repos), then the
  deploy. To check before merging, run the Checks workflow on the release
  PR's branch.
- **Protected `main`:** the Release-As push and the release PR need a
  `RELEASE_TOKEN` secret (fine-grained PAT or app token, contents and pull
  requests write, allowed to bypass). Without protection `GITHUB_TOKEN` is
  enough. The ruleset, the token and how to test both:
  [references/github.md](./references/github.md), "Protect `main`".

## Rules

- Never edit the version or `CHANGELOG.md` by hand, and never in a feature PR.
- Pin each action to its current major version, and check upstream before
  copying one: release-please-action v5 and action-semantic-pull-request v6
  were current on 2026-11-29.
- On GitHub, the bot needs "Allow GitHub Actions to create and approve pull
  requests" (Settings, Actions, General) and `contents: write` +
  `pull-requests: write` on the workflow.
- A tag pushed by `GITHUB_TOKEN` does not start other workflows. If publish or
  deploy runs on `release: published` or on tags, run it in the same workflow,
  gated on the `release_created` output, or give the action a PAT or an app
  token.
- If title validation feels too strict, make it a warning, and accept that
  non-conventional commits produce no release. Write that trade-off in
  `AGENTS.md`.

## Rolling it out

1. Land the release config first, then let the bot open its first release PR.
   If a release PR from an older config is open, close it before merging a
   config change. If it ships anyway, set `.release-please-manifest.json` to
   the version it shipped (inquerito-casa, 2026-11-29: release 1.0.0 merged
   while the manifest still said 0.0.1).
2. `bootstrap-sha` is read only until the first release exists. After that the
   last release tag is the starting point.
   - A monorepo's releases are tagged `<component>-vX.Y.Z`; older hand-made
     `vX.Y.Z` tags do not count, so the first run starts from
     `bootstrap-sha`. Set it to the commit of the last release made before
     adoption, and the manifest to that release's version.
   - If a release is still made the old way while the adoption PR is open,
     move both to that release before merging (form-engine, 2026-12-02: 0.2.0
     was tagged by hand during its adoption PR; left as it was, the first
     release PR would have proposed 0.2.0 again).
   - Check before merging, against the adoption branch:
     `npx release-please@17 release-pr --dry-run --token "$(gh auth token)"
     --repo-url <owner>/<repo> --target-branch <branch>`. It prints the PR it
     would open: the versions, the changelog per package and, with
     `node-workspace`, the dependency ranges it bumps. Right after
     adoption it should open nothing, or only what is unreleased.
3. Check the repo setting before the first `feat:` or `fix:` lands:
   `gh api repos/{owner}/{repo}/actions/permissions/workflow` must show
   `"can_approve_pull_request_reviews": true`. Without it the job still passes
   while there is nothing to release ("No user facing commits found"), then
   fails on the first real release.

## Reading a run

- `No user facing commits found since ... - skipping`: only `chore`, `docs` or
  `ci` commits landed, so no release PR is due. This is fine.
- Release PR opened, but no checks ran on it: a PR opened with
  `GITHUB_TOKEN` starts no `pull_request` workflows. Run the Checks workflow
  on its branch when you want them, or set `RELEASE_TOKEN` so the PR starts
  the PR workflows.
- `bump` run failed on `git push`: `main` is protected; add `RELEASE_TOKEN`.
- Release created but `checks` skipped although the mode is `always`: a job
  after an optional one (`release-as`) needs `!cancelled()` in its `if`, or
  the skipped job upstream skips it too.
- A release PR with the wrong version: check the manifest against the last
  tag, then the merge method (see above).
