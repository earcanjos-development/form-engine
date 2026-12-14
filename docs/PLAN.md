# PLAN — form-engine work

One ranked work file: Now, Next, Later. Every item carries its catalog ID from
the adversarial review v2 (2026-12-14, `adversarial-review-v2-2026-12-14/form-engine`,
FE-IDs) so the ranking is reviewable without restating the catalogue prose.
Close a row in the same PR that lands it.

State lives in [`HANDOFF.md`](../HANDOFF.md); the verified state line there is
checked against `packages/*/package.json` and the test files by
`test/docs-claims.test.ts`.

## Now

| ID | Work | Function |
|---|---|---|
| FE-079 | Configure fallow architecture boundaries (the package DAG and the no-UI / no-sibling-path rules) | Makes the architecture "0 violations" measured instead of vacuous |
| FE-005 | Add a publish-readiness preflight using `npm trust list` | Turns the manual trust check into a repeatable gate before a release |
| FE-014 | Add the D1 same-commit rule to `AGENTS.md` and install the docs-hygiene skill | Keeps docs and the tree from drifting apart after this wave |
| FE-016 | Correct `llms.txt`'s Node/Deno/Bun and `downloadFn` claims | Removes the two false public-contract claims |
| FE-050 | Fix the umbrella comment in `packages/forms/index.ts` that advertises unexported subpaths | Removes an import path that resolves `ERR_PACKAGE_PATH_NOT_EXPORTED` |

## Next

| ID | Work | Function |
|---|---|---|
| FE-017 | Complete `packages/README.md`'s package map with the `form-pwa` row and its umbrella exception | One package map with no silent gap |
| FE-021 | Record the forced-release reason rule and the inferred 0.4.0 rationale | Makes forced bumps a documented decision |
| FE-060 | Extend `test/release-config.test.ts` to tsconfig references, umbrella exports and `llms.txt` | Enforces the other three of the four package places |
| FE-071 | Add coverage configuration (with the `@vitest/coverage-v8` provider declared in the tooling change) | Real coverage for fallow CRAP instead of estimates |
| FE-027 | Add a `tsconfig.test.json` that typechecks the tests | Catches type errors invisible to Vitest's transform |

## Later

| ID | Work | Function |
|---|---|---|
| FE-015 | Split the vendoring learning into the timeless pattern and a dated history box | Keeps the pattern reusable after the form-xlsx de-vendoring |
| FE-062 | Document the active `main` ruleset and the `release-as` bypass (dated) | Makes branch-protection behaviour discoverable |
| FE-054 | Resolve the `form-core` → `form-media` dependency inversion | Removes the one backwards package edge |
| FE-041 | Expose a `visibleAnswersOnce` step for `pruneHiddenAnswers` | Lets callers reuse the visible-set computation |
| FE-073 | Add a real xlsx template fixture with images and styles | Pins the hucre round-trip to a realistic workbook |

Decision-gated work is not scheduled here until the operator answers the
corresponding `Q-FE-*` questions.
