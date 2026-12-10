# AGENTS.md

Rules for agents working on this repo. Keep it short. Update it in the same
PR that changes a workflow.

## Project overview

A framework-free questionnaire and form engine (types, branching, answers,
media, geo, ZIP and PDF export), published to npm as `@earcanjos/form-*` plus
the `@earcanjos/forms` umbrella. Extracted from inquerito-casa, which consumes
it. `llms.txt` lists every package and its exports.

- Main entry points: each package's `exports` in `packages/<name>/package.json`
  (`@earcanjos/source` points at the `.ts` source, `default` at `dist/`).
  Fallow reads them from the npm workspace, so `.fallowrc.json` names no entry.
- Important directories: `packages/form-*` (one module each), `packages/forms`
  (umbrella).

## Commands

- Install: `npm ci`
- Build: `npm run build` (`tsc -b packages`, writes every `dist/`)
- Test: `npm test`
- Typecheck: `npm run typecheck`
- Repository analysis: `npm run fallow -- audit --base <ref>` (see the fallow block below)
- All gates: `npm run ci` (typecheck, build, test, fallow audit against
  `origin/main`); the pre-push hook runs it (`.githooks/pre-push`, enabled
  by `npm ci` through `prepare`)
- Skills: `npm run skills:upgrade` (`earcanjos-skills-upgrade`); commit
  `.agents/skills-migrations/`

## Architecture notes

- Module boundaries: no package imports Vue, React or any UI framework. A
  package imports only its own `./` files and its declared `dependencies`,
  never a sibling by path. Relative imports carry `.js` so `dist/` is valid
  Node ESM. A workspace dependency is also a `tsconfig.json` reference.
- Sensitive areas: the public exports of every package (inquerito-casa and
  any npm user depend on them), and `form-zip`'s hostile-archive checks.
- A new package goes in four places: `release-please-config.json`
  (`packages` and `linked-versions`), `.release-please-manifest.json` and the
  publish loop in `release-please.yml`, after its `@earcanjos/*` dependencies.
  `test/release-config.test.ts` checks all four.

## Skills

- `.agents/skills/` and the `.claude/skills/` links come from
  `skills-lock.json`: `npm run skills:restore`. Add one with
  `npm run skills:add -- <source> --skill <name> --rename <prefix>-<name> -y`.
  The prefixes are in `package.json` `config.skillPrefixes`.
- Never edit an installed skill. Extend it with a skill of our own in
  earcanjos-development/skills.
- The `fallow*` skills and the fallow block at the end of this file belong to
  `fallow agent install`. Fallow's version is pinned exactly in
  `package.json`, at the version the skills repo pins
  (`earcanjos-fallow-baseline`).

## Git workflow

- Every change goes through a pull request. Never push to `main`.
- Before a commit: `npm run ci`.
- CI (`earcanjos-ci-on-demand`, budget `public`): `ci.yml` labels each PR
  with its kind and runs `npm run ci` through `checks.yml` on code, infra
  and release PRs; docs-only PRs skip it (the `ci` label asks for it).
  Require only the `ci-result` check. The PR body ends with the `CI:` line
  from `node .agents/skills/earcanjos-ci-on-demand/scripts/ci-kind.mjs branch`.
- Security checks are optional and never auto-triggered
  (`earcanjos-security-audit`, skills ADR 0017): Actions > Security > Run
  workflow, tick `audit` (npm audit behind the threshold and allowlist in
  `.github/security-audit.json`) or `sca` (Safeguard SCA, metered - free
  tier 100 components a month - needs the `SAFEGUARD_API_KEY` secret).
  Locally: `node .agents/skills/earcanjos-security-audit/scripts/audit.mjs
  check` (or `fix`; `--force` is refused). The wiring is guarded by
  `audit-setup.mjs check`.
- Releases (`earcanjos-release-versioning`): Release Please, one shared
  version for every package; see `packages/README.md` Publishing. Never
  edit a version, a `CHANGELOG.md` or the manifest by hand, never push a
  tag, never `npm publish` locally.
- Commits and PRs follow `earcanjos-human-commit` and `earcanjos-human-pr`.
- PRs are squash-merged; the PR title is a Conventional Commit and becomes
  the commit on main.
- After a merge, delete the branch (local and remote).

## Agent rules

- Do not edit: `dist/`, installed skills.
- Always ask before: merging the release PR (it publishes to npm),
  changing or removing a public export, or adding a runtime dependency.

---

<!-- fallow:setup-hooks:start -->
## Fallow checks

Use fallow for code-quality, cleanup, and setup tasks in this repository. Fallow checks the changed code before each `git commit` and `git push`. In Claude Code and Codex, a PreToolUse hook from `fallow agent install` runs this check and blocks the command when the verdict is `fail`. Other agents run the check themselves: `fallow audit --format json --quiet --explain --gate-marker agent`. If the verdict is `fail`, fix the reported findings before you try again. A JSON runtime error such as `{ "error": true, ... }` does not block.

Audit defaults to `gate=new-only`: only findings introduced by the current changeset affect the verdict. Inherited findings on touched files are reported under `attribution` and annotated with `introduced: false`, but do not block the commit. Set `[audit] gate = "all"` in `fallow.toml` to gate every finding in changed files.

For non-skill agents, treat the task map below as the local onboarding source: run the listed fallow command before destructive edits, before commits, and before pull request handoff.

## Fallow task map

| When the agent is about to... | Run |
|---|---|
| delete an "unused" export or file | `fallow dead-code --trace <file>:<export>` |
| prove a TypeScript symbol's exact consumers before refactoring | `fallow dead-code --type-aware --symbol-impact <file>:<export-or-class.method>` |
| find how one module reaches another | `fallow trace --path <from> <to>` (Reports `reachable: false` instead of failing when no import path exists; type-only hops are reported, not skipped.) |
| delete an "unused" dependency | `fallow dead-code --trace-dependency <name>` |
| migrate a dependency | `fallow trace --dependency <name> --sites` (Counts each imported name, follows one hop through project wrappers, and counts each use that it cannot resolve.) |
| commit or open a PR | `fallow audit --base <ref>` |
| read a diff before approving it | `fallow review --base <ref> --brief` (orientation, never gates: deterministic and always exit 0, unlike the audit row) |
| prioritize refactoring | `fallow health --hotspots --targets` |
| ask who owns code | `fallow health --ownership` |
| check untested-but-reachable code | `fallow health --coverage-gaps` |
| improve or check the tests of a change | `fallow mutation --plan --base <ref>` (The plan runs no code. Without `--plan`, the command runs the project tests against each mutant, so ask the user first.) |
| consolidate duplication | `fallow dupes --trace dup:<fingerprint>` |
| find feature flags | `fallow flags` |
| check which architecture rules apply to a file before changing it | `fallow guard <files>` |
| check import cycles, boundaries and policy rules after changing code | `fallow architecture` |
| surface security candidates | `fallow security` |
| understand a finding | `fallow explain <issue-type>` |
| scope a monorepo | `--workspace <glob> / --changed-workspaces <ref>` (global flags, prefix any command) |
<!-- fallow:setup-hooks:end -->
