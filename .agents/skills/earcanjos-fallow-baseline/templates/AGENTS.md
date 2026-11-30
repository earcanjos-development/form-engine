# AGENTS.md

Rules for agents working on this repo. Keep it short. Update it in the same
PR that changes a workflow.

## Project overview

<!-- fill: what the repo is for, in two or three lines -->

- Main entry points: <!-- fill: files fallow should treat as entries -->
- Important directories: <!-- fill -->

## Commands

- Install: `npm ci`
- Build: <!-- fill -->
- Test: <!-- fill -->
- Typecheck: `tsc --noEmit`
- Repository analysis: `fallow audit --base <ref>` (see the fallow block below)

## Architecture notes

- Module boundaries: <!-- fill -->
- Sensitive areas: <!-- fill: what needs the operator before a change -->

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
- Before a commit: `tsc --noEmit`, the build, the tests, and `fallow audit --base <ref>`.
- Commits and PRs follow `earcanjos-human-commit` and `earcanjos-human-pr`.
- <!-- fill: merge method. With Release Please: "PRs are squash-merged; the
  PR title is conventional and becomes the commit on main. Never edit the
  version or CHANGELOG.md (earcanjos-release-versioning)." -->
- After a merge, delete the branch (local and remote).

## Agent rules

- Do not edit: <!-- fill: generated or vendored paths -->
- Always ask before: <!-- fill -->
- Style: <!-- fill, or remove the line -->
