---
name: earcanjos-security-audit
description: Two optional security steps for JS/TS repos, from one tested script set that runs the same from a workflow, a called workflow or localhost - npm audit as the cheap gate (severity threshold, an allowlist with reason and expiry, a fix that never breaks semver, overrides suggestions) and Safeguard SCA as the metered deep scan behind a manual tick. Use when wiring security checks into a repo, when npm audit findings need triaging or fixing, or when a pipeline needs a Safeguard step.
---

# Security audit

Two steps, two prices. npm audit reads the lockfile, needs no install and
costs seconds, so it is the cheap gate a repo can run anywhere: a workflow
job, a release, or localhost. Safeguard's SCA is the deep scan - more
than npm's registry advisories - but the plan meters it (the free tier
scans 100 components a month), so it runs only when someone asks. The
rules are code: the same tested scripts decide in every place, so the
workflow and the terminal cannot disagree.

## The steps

| Command | What it does |
|---|---|
| `audit.mjs check` | `npm audit --json`, then the repo's threshold and allowlist; exit 1 on a finding at or above `audit.minSeverity` that no allow entry covers |
| `audit.mjs fix [...]` | `npm audit fix` plus the extra args (in-range fixes only; `--force` is refused), then the same check, printing an `overrides` pin or a parent bump for what remains |
| `sca.mjs` | installs the pinned Safeguard CLI and runs `ci scan --local --wait --fail-on`; the exit code passes through |

The scripts run from the installed skill
(`.agents/skills/earcanjos-security-audit/scripts/`), so `npx skills
update` upgrades every workflow and command that calls them. Node stdlib
only; no dependency to add.

## Config: `.github/security-audit.json`

Start from [templates/security-audit.json](./templates/security-audit.json).
Every key is optional:

- `audit.minSeverity`: `low`, `moderate`, `high` (the default) or
  `critical`.
- `audit.allow`: `[{ "id": "GHSA-...", "reason": "why this is accepted",
  "expires": "2027-06-01" }]` or, for a whole package, `[{ "package":
  "skills", "reason": "...", "expires": "2027-06-01" }]`. An entry without
  a reason never covers; an expired entry stops covering. The id is the
  advisory's GHSA id or npm's numeric id; the check prints them. The
  package form is the only one that can cover a reach-through row — the
  findings npm lists for a package with no advisory of its own, printing
  "-" in the Advisory column: no id exists for those, so name the package.
- `sca.failOn`: `critical` (the default), `high`, `medium` or `low` -
  Safeguard's scale, not npm's.
- `sca.version`: the CLI release to pin; empty takes the latest and the
  script says so.
- `sca.projectId`: when the API key is locked to one project.

## Wiring a repo

`audit-setup.mjs` writes two files, whole, never merged into anything:
the workflow from this skill's template, and the config only when absent
(a repo's threshold and allowlist are its own).

```bash
npm run skills:add -- earcanjos-development/skills --skill security-audit --rename earcanjos-security-audit -y
S=.agents/skills/earcanjos-security-audit/scripts/audit-setup.mjs
node $S plan                 # what would change
node $S apply                # write the missing files
node $S check                # exit 1 on drift or missing files; fits a repo's gates
```

The workflow is `.github/workflows/security.yml`: two jobs gated on
boolean inputs, run by hand (Actions > Security > Run workflow) or
called, `smoke`-style, from any workflow - a release workflow is the
natural caller:

```yaml
  security:
    uses: ./.github/workflows/security.yml
    with:
      audit: true
    secrets: inherit
```

The repo that ships this skill (earcanjos-development/skills) self-hosts:
`apply` writes its workflow with `SCRIPTS:
skills/engineering/security-audit/scripts` instead of the `.agents/skills`
path, and `check` accepts exactly that variant. No repo can mix the two:
a consumer workflow in the source repo, or the self-hosted one in a
consumer repo, is drift.

The `sca` job needs the `SAFEGUARD_API_KEY` repo secret: Safeguard
Settings > Developer, scopes `scans:trigger` and `scans:read`, lockable
to one project. Without it the job fails with that same instruction.

## Triaging and fixing

1. `audit.mjs check` prints every finding at or above the threshold,
   with its advisory ids and the fix that exists.
2. `audit.mjs fix` applies the in-range fixes (`npm audit fix` also
   reinstalls), then reports what remains.
3. Each leftover gets a line: an `overrides` pin for the package itself
   (root `package.json` only; npm cannot override a directly-declared
   package unless the specs match - reference your own declaration with
   `"$dep"` then), a bump of the parent dependency, or "no fix upstream".
   A breaking bump is a person's decision; that is why `--force` is
   refused.
4. What cannot be fixed yet is allowlisted, in the config, with a reason
   and an expiry. The gate fails an allow entry without a reason.

Dependabot does not update `overrides` pins; a person or an agent does.
(Renovate would, if a repo ever wants a bot for it.)

## Rules

- The scripts decide: never re-implement the threshold or the allowlist
  in YAML or a hook.
- `npm audit fix --force` is refused: it can bump semver-major, even
  backwards. Pin with `overrides` instead.
- An allow entry needs a reason and an expiry; the gate enforces both.
- The SCA job never gets an automatic trigger: the plan meters it. A
  manual tick, or a workflow that asks for it.
- `security.yml` is written once from the template; `audit-setup.mjs
  check` reports drift, so a hand edit shows up instead of silently
  winning.
- npm audit needs the registry: keep the check out of offline-only
  flows, and out of the pre-push gates unless every clone is online.

## It's working if

- A manual Security run with `audit` ticked finishes in seconds, with no
  install step.
- `audit.mjs check` exits 1 on a real finding, and the same finding
  passes once an allow entry with a reason and a future expiry covers it.
- `audit.mjs fix --force` is refused, with the `overrides` suggestion.
- The `sca` job without the secret fails with the instruction to add it,
  not with a stack trace.
