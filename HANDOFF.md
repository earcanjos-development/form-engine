# HANDOFF — form-engine start here

**Last verified:** 2026-12-14 · `npm run ci` green — typecheck 0 · build 0 · **435 tests**
in 28 test files · fallow audit 0 findings · 4,032 source lines / 5,276 test lines · all
9 `@earcanjos/*` packages published at **0.6.1** with SLSA provenance.

## What this is

A framework-free questionnaire and form engine (types, branching, answers, media, geo, ZIP,
PDF), published to npm as `@earcanjos/form-*` plus the `@earcanjos/forms` umbrella, consumed
by inquerito-casa. Rules live in `AGENTS.md`; `llms.txt` lists every package and its exports.
This file is the state — read it before `AGENTS.md` when resuming.

## Where the history stands

- **#22** — every package in the release config and the publish order, as a test
  (`test/release-config.test.ts`).
- **#23** — the `multi` (multi-select) question type: `form-types` (both duplicated Zod
  enums + tests), `form-core` (a multi selection remaps element-wise by option index in
  `remapAnswersToSurvey`). The app consumed it the same day (inquerito-casa #54).
- **The 0.3.0 wave** — seven packages published clean; **form-pwa 404'd**: its
  trusted-publisher config had *expired*. A config activates only through a first *trusted*
  publish, and form-pwa's 0.2.1 first publish was by hand (trusted publishing cannot create a
  package), so the config sat pending from its creation until npm's 2-day window killed it.
  The owner replaced the config (with `npm publish` allowed), the failed publish job was
  re-run, and the family is fully at 0.3.0. The workflow-side lesson lives at
  `docs/solutions/workflow-issues/npm-trusted-publisher-activation.md`.
- **2026-12-14 trust verification (XR-001)** — `npm trust list @earcanjos/form-xlsx`, run
  2026-12-14 by the operator's session: GitHub trusted publishing (file `release-please.yml`,
  repository `earcanjos-development/form-engine`, environment `npm`), permissions
  **`publish, stage publish`** — allow-publish, not stage-only. The command exposes no creation
  date. This unblocks FE-002 (the trusted provenance patch for the one package still without
  attestations).
- **2026-12-14 form-xlsx provenance (FE-002)** — the release-0.5.1 workflow published all
  nine packages through OIDC; the registry's `dist.attestations` on
  `@earcanjos/form-xlsx@0.5.1` carries `https://slsa.dev/provenance/v1`, so the last package
  without attestations now has provenance. No trust or publish action was left for a local
  branch.

## What is open

Open work is ranked in [docs/PLAN.md](docs/PLAN.md), each row carrying its catalog ID.

- **The docs-honesty port** (owner ask 2026-12-03): `docs/PLAN.md`, `docs/INDEX.md` and the
  claims-tested state line above are in place; the D1 same-commit rule in `AGENTS.md`
  (FE-014) is the remaining piece. The skills repo has no system either.
- **Branching against a `multi` answer is not meaningful yet** — no survey condition
  references one today (verified across every set, in inquerito-casa); array-aware
  predicates are a future decision when a template needs them (recorded there as D-028).

## Traps (verified)

1. **The question-type enum is duplicated twice in form-types** — `surveyQuestionsSchema`
   and `QuestionSchema` each carry the literal. The schema test parses both paths; one
   literal missed is a silent validation gap. It bit once mid-build; the test caught it.
2. **Verify a publish by its log line, never `npm view` alone** — the registry's metadata
   index lags minutes behind a fresh publish (inquerito-casa's
   `docs/solutions/npm-publish-processing-window.md` owns the full account).
3. **No exhaustive switch over question type exists anywhere** — the compiler will not flag
   a new type's call sites. The type-sensitive sites are short: `form-core/locale-answers`
   (the remap), `form-core/answers` (the image required special case), `form-pdf/pdf`
   (arrays already join), `form-core/branching` (predicates compare raw values).
