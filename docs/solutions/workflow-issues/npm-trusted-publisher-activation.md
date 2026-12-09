---
title: npm trusted publishing activates only through a first trusted publish — a hand-published first release leaves the config pending until it expires
date: 2026-12-09
category: workflow-issues
module: release pipeline (.github/workflows/release-please.yml publish job)
problem_type: workflow_issue
component: development_workflow
severity: medium
applies_when:
  - publishing a new @earcanjos/* package for the first time
  - diagnosing an E404 on PUT in the publish job
  - re-running a partially failed release wave
tags: [npm, trusted-publishing, oidc, release-please, form-pwa, publish]
---

# npm trusted publishing activates only through a first trusted publish

## Context

The 0.3.0 wave published seven of eight packages and failed on `@earcanjos/form-pwa` with
`E404 Not Found - PUT .../@earcanjos%2fform-pwa`. The trusted-publisher config on npmjs.com
**existed** — created at the L5 wave — but its status read **Expired**. npm validates a
trusted-publisher configuration only when the first publish *through it* succeeds, and an
unvalidated configuration expires within **2 days** of creation, after which it can be
neither used nor edited. form-pwa's 0.2.1 first publish was done **by hand** (trusted
publishing cannot create a package), so nothing ever validated the config: it sat pending
from 2026-12-02 until it expired, and the first automated wave was the first moment the gap
appeared.

## Guidance

- A new package's real sequence is: hand publish once → create the trusted-publisher config
  → **publish through this workflow within 2 days**, or the config dies unused. The publish
  step's own comment stops at "then trust is set from the skills repo" — the activation
  window is the missing half.
- Diagnose by the **publish job's log line, never `npm view` alone**: `+ name@version` is
  the verdict; the metadata index lags minutes behind a fresh publish.
- Recovery from a partial wave is one command and idempotent by design:
  `gh run rerun <run-id> --failed`. The loop's registry-authoritative guard (from #20)
  treats the already-published siblings' "cannot publish over" as a clean skip, so only the
  missing package publishes.
- Re-create an expired config with the exact binding values — repository
  `earcanjos-development/form-engine`, workflow `.github/workflows/release-please.yml`,
  environment `npm` — and on the npm UI, explicitly allow **`npm publish`**: configurations
  created after 2026-09-03 default to `npm stage publish` only.

## Why This Matters

The failure mode is silent at creation time: everything looks wired, and the first
automated publish is the first moment the gap surfaces — mid release wave, with the family
split across versions until someone reads the config's status on npmjs.com.

## When to Apply

- After any hand publish of a new family package
- Before merging a release PR that includes a package never trusted-published before
- On any E404-on-PUT in the publish job

## Examples

2026-12-09: the expired form-pwa config was deleted and re-created (`npm publish` allowed);
`gh run rerun` re-ran the publish job — `+ @earcanjos/form-pwa@0.3.0` published, the seven
siblings logged "already on npm (the registry refused the re-publish)", exit 0. The
inquerito-casa side moved its spec to ^0.3.0 the same day (PR #55 there).

## Related

- inquerito-casa's `DECISIONS.md` D-028 (sibling repo, decision-side account of the wave)
- inquerito-casa's solutions note on the npm publish processing window (sibling repo — the
  log-line rule's origin, the same "trust the registry's own words" family)
