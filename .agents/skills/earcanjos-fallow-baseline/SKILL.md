---
name: earcanjos-fallow-baseline
description: Our base for a JavaScript or TypeScript repo with fallow, on top of upstream fallow-setup. It covers the pinned fallow version, the AGENTS.md base structure (with per-repo details on top), and the order that keeps fallow's generated blocks apart from our text. Use when adding fallow to one of our JS or TS repos, when an AGENTS.md is still fallow's empty scaffold, or when check-sources reports fallow tool drift.
---

# Fallow baseline for our TypeScript repos

Upstream `fallow-setup` (written by `fallow agent install`, full copy in
`node_modules/fallow/skills/fallow-setup/`) explains how to set up the tool.
This skill adds our rules on top. Never edit the `fallow*` skills: they
belong to the tool.

## 1. Pin the version

Install fallow as a dev dependency at the **exact** version pinned in
earcanjos-development/skills (`sources/sources.json`, the `pin` on the
`fallow` source). Use no `^` or `~`: `check-sources --all` compares the
string and reports `tool drift`. A range also lets a stale `node_modules`
run an older binary than the one `package.json` names.

```sh
npm i -D --save-exact fallow@<pin>
```

To move the pin, open a PR in the skills repo first, then one PR per consumer.

## 2. AGENTS.md: our base, then fallow's block

`fallow agent install` writes its own scaffold (empty "Project Overview",
"Commands", "Agent Rules" and a task map) only when there is no `AGENTS.md`.
When the file exists, it appends just its marked block
(`<!-- fallow:setup-hooks:start -->` ... `end`) and leaves our text alone.
So the order matters:

1. **New repo, or one with only fallow's scaffold:** write `AGENTS.md` from
   [templates/AGENTS.md](./templates/AGENTS.md), and fill every
   `<!-- fill: ... -->`. Move any real content out of the scaffold. Drop the
   `fallow:agent-install ... authored sha256` header line and the
   `generated:task-matrix` table, which repeats the task map in fallow's block.
2. **Repo with a hand-written AGENTS.md:** keep it. Add only the template
   sections it lacks, with the same heading names.
3. Then run `fallow agent install`. The final section of the file must be
   fallow's marked block.
4. Per-repo details go in the template's sections, never inside a fallow
   marker. A rerun overwrites marked blocks byte for byte.

`CLAUDE.md` stays a pointer (`@AGENTS.md`). Fallow's import in it is the
same line.

## 3. Wire and check

- `fallow agent install` writes the skills, the MCP entry, the AGENTS.md
  block and the commit and push gate (a PreToolUse hook for Claude Code and
  Codex). Commit them all, and `fallow agent status --format json --quiet`
  must show each step `installed`.
- Config: `.fallowrc.json` with `"$schema": "./node_modules/fallow/schema.json"`.
  Start from `fallow recommend --format json --quiet`. Name the entry points
  when fallow reports app files as unused. Keep health thresholds at fallow's
  defaults unless the repo says why in its `AGENTS.md`.
- Add `"ignorePatterns": [".agents/**"]`. The installed skills there are
  vendored code: their scripts export functions for their own tests, so
  once a skill update changes them, the changed-code audit reports those
  exports as new unused code and the pre-push gate blocks the push
  (inquerito-casa, 2026-12-01, after `npm run skills:upgrade`). The skills
  repo tests them.
- Existing findings do not block: the audit gate is `new-only` by default.
  Do not fix old findings in the setup PR. List the counts
  (`fallow dead-code`, `fallow dupes`) in the PR body and clean them up in
  later PRs.
- CI: when the repo runs CI on pull requests, add the changed-code gate from
  upstream `references/ci-gate.md` (`fallow audit --base <base sha>`).
- Tool split: formatter and linter stay as they are. Fallow does repository
  analysis, and `tsc --noEmit` checks types.

## 3b. Keep the MCP server usable by non-Claude agents

`fallow agent install` writes the MCP entry to `.mcp.json` (and
`.cursor/mcp.json`) as `npx --no fallow-mcp`, so the server starts from
`node_modules` for every agent that reads those files. opencode reads
`.mcp.json` through oh-my-openagent's Claude compatibility.

Fallow 3.51.0 and 3.52.0 expose a `symbol_impact` tool whose input schema
has a top-level `oneOf`. Claude accepts it. OpenAI-style providers reject
the whole request, so every opencode turn fails with:

```text
Invalid schema for function 'fallow_symbol_impact': schema must have type
'object' and not have 'oneOf'/'anyOf'/'allOf'/'enum'/'const'/'not' at the
top level.
```

Fallow has no setting to hide one tool, and `.mcp.json` is fallow's file.
So turn the tool off in each agent's own config, once per machine. For
opencode, in `~/.config/opencode/opencode.json`:

```json
"tools": { "fallow_symbol_impact": false }
```

`opencode debug config` must list it. The other fallow tools keep working.
When the skills repo moves the fallow pin, it checks the new version with
`node scripts/check-mcp-schemas.mjs --mcp-json <repo>/.mcp.json` (in
earcanjos-development/skills, run against a repo that installed it).
Drop this step once it prints `0 not portable` for fallow.

## 4. Record it

In the skills repo, the consumer's entry in `sources/consumers.json` gets
`"fallow": { "package": "package.json" }`, in the same PR that adds fallow.
`check-sources --all` then reports when the repo drifts from the pin.

## It's working if

- `AGENTS.md` has our sections first and exactly one fallow task map, the
  one inside fallow's marked block.
- A second `fallow agent install` changes nothing (`git status` is clean).
- `check-sources --all` prints no `tool drift` line for the repo.
- An opencode session in the repo answers without a schema error.
