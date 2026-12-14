---
title: "Vendoring a dead npm library into a workspace package — put the module in src/ so one relative specifier reaches both entry modes, and ship vendor/ in files"
date: 2026-12-11
category: architecture-patterns
module: "packages/form-xlsx (vendored SheetJS module and its dual entry modes)"
problem_type: architecture_pattern
component: tooling
severity: medium
applies_when:
  - "a third-party library is abandoned on npm (no releases since 2022, open advisories) and must be vendored from its official CDN tarball instead of declared as a dependency"
  - "an npm-workspaces package must resolve the same import specifier from both source mode (@earcanjos/source) and built mode (dist/), both one directory below the package root"
  - "a vendored dependency lives outside the module's compiled output, so the build must not need a copy step and the package must ship vendor/ in files"
  - "deciding between a root-level module file (sibling convention) and a src/ directory in a workspace package"
  - "updating a vendored library safely: tarball URL plus sha256 checksums and manual update steps recorded in VENDOR.md"
tags:
  - npm
  - vendoring
  - package-structure
  - monorepo
  - typescript
  - sheetjs
  - dual-entry
  - form-xlsx
---

# Vendoring a dead npm library into a workspace package

## Context

Until PR #31, every @earcanjos package got its heavy third-party library the same way: the module source sits at the package root (packages/form-pdf/pdf.ts, packages/form-zip/zip.ts) and the library is a plain npm dependency — jspdf in packages/form-pdf/package.json:32, fflate in packages/form-zip/package.json:30. That pattern assumes the library is alive on npm. SheetJS is not: the npm `xlsx` package stopped at 0.18.5 in 2022 and carries open advisories with no fix coming (packages/form-xlsx/vendor/xlsx/VENDOR.md:5-6); the vendor's official distribution is the cdn.sheetjs.com release tarball (VENDOR.md:8). A `npm install xlsx` would resurrect an abandoned, advisory-carrying package, and copying the library into the consuming app (as the viabilidade app had done, cross-repo) keeps the capability locked out of every other FORM app. The shared spreadsheet-export capability had to become a workspace package without being able to name its library as a dependency — the first package in this repo that must ship its dependency's bytes itself.

## Guidance

When a package's heavy library is dead or abandoned on npm, vendor it inside the package with this exact layout, and do not flatten it to match the siblings:

- The module source goes at packages/form-xlsx/src/xlsx.ts — one directory below the package root, NOT at the root like form-pdf and form-zip. The vendor bundle goes at packages/form-xlsx/vendor/xlsx/ (xlsx.mjs, xlsx.d.mts, LICENSE, VENDOR.md).
- The single specifier that makes this work is the relative import at src/xlsx.ts:1: `import * as XLSX from "../vendor/xlsx/xlsx.mjs"`. Both entry modes sit exactly one directory below the package root, so `../vendor/xlsx/xlsx.mjs` resolves from both: source mode (package.json exports "." @earcanjos/source → ./src/xlsx.ts, package.json:19) and built mode (default → ./dist/xlsx.js, package.json:21; tsconfig.json:4-5 sets outDir "./dist", rootDir "./src", so src/xlsx.ts compiles to dist/xlsx.js and the relative hop lands on the same vendor directory). A root-level module would compile to dist/xlsx.js emitting `./vendor/xlsx/xlsx.mjs` → dist/vendor/, which does not exist, and would force a build-time copy step of vendor into dist. The tsconfig geometry is what makes one specifier serve both modes; do not "fix" the depth to match the siblings.
- Types come free: TypeScript resolves the sibling xlsx.d.mts for the .mjs import under moduleResolution "bundler" (packages/tsconfig.base.json:10). The vendored types file is the official types/index.d.ts, renamed (VENDOR.md:3-4).
- Tell the static analyzer to leave it alone: .fallowrc.json:5 lists "packages/form-xlsx/vendor/**" in ignorePatterns. Third-party minified code is not ours to analyze. Expect the audit's diff-risk to still warn about the bundle's own eslint-disable comments — that is inherent to vendoring; the verdict stays warn and the gates pass on warn (observed this session).
- Package it: "files" in packages/form-xlsx/package.json:6-12 ships dist, the source module, and vendor. vendor must ship because the built dist/xlsx.js resolves ../vendor/xlsx/xlsx.mjs inside the installed package — verified once with `npm pack --workspace packages/form-xlsx --dry-run` (11 files, vendor/xlsx/* included).
- Record provenance in vendor/xlsx/VENDOR.md: the tarball URL, both sha256 checksums (tarball and xlsx.mjs, VENDOR.md:8-10), and the manual update steps (VENDOR.md:16-25). Updating is manual on purpose because npm does not track this file; the round-trip test (src/xlsx.test.ts) is part of the update checklist.

## Why This Matters

Without the layout explanation, three things go wrong. First, a future "refactor to match the siblings" — moving xlsx.ts to the package root for consistency — silently breaks the built import: dist/xlsx.js would emit a specifier into a dist/vendor/ directory that never exists, and the failure only surfaces in a published install, not in the workspace where the source condition resolves. The deviation is load-bearing. Second, a second vendored package (the next dead library, whatever it is) would redo the whole investigation — tarball discovery, checksum discipline, entry-mode geometry, pack verification — from scratch; the pattern documented here is the replay. Third, without the "dead on npm" framing, the next person reaching for spreadsheet support does the obvious `npm install xlsx` and resurrects an abandoned 0.18.5 package with open advisories that the vendor has never published fixes for.

## When to Apply

- Adding any package whose heavy dependency is dead or abandoned on npm and whose official distribution is a tarball or other non-npm channel.
- Auditing why a vendored package deviates from the sibling layout (src/ depth, vendor/ tree, no library in dependencies) — the deviation is the design, not drift.

Do not apply this pattern to libraries that are alive on npm (form-pdf and form-zip keep normal dependencies, packages/form-pdf/package.json:32 and packages/form-zip/package.json:30); vendoring loses npm's update tracking for no benefit there. The four release-places wiring for any new package — packages/tsconfig.json references, the packages/forms umbrella, llms.txt, release-please-config.json / .release-please-manifest.json / .github/workflows/release-please.yml — is already documented in packages/README.md ("Adding a package") and only partly enforced by test/release-config.test.ts: that test checks the release-please package list, the linked-versions components, the manifest and the publish loop (plus publish order), not packages/tsconfig.json references, the forms umbrella or llms.txt; point readers there rather than repeating it.

## Examples

**Instance status (2026-12-11):** form-xlsx no longer vendors. Its engine is
hucre — alive on npm, MIT, zero-dependency, with an `openXlsx`/`saveXlsx`
preservation path that keeps what SheetJS CE silently dropped (the
viabilidade template's five images; its 3.1 MB uncompressed writes) —
declared as a normal dependency; the vendor/ tree, VENDOR.md and the
fallow ignore entry are gone. The src/ depth stays (still valid in both
entry modes; nothing requires it any more, so a future normalization may
flatten it with the siblings). The pattern below remains the replay for
the next dead-on-npm library; no package in the tree currently needs it.

The one instance in the tree, merged as #31:

- Specifier: packages/form-xlsx/src/xlsx.ts:1 imports `import * as XLSX from "../vendor/xlsx/xlsx.mjs"` — one specifier, resolving from both entry modes because src/xlsx.ts and dist/xlsx.js sit one directory below the package root each (tsconfig.json:4-5: outDir "./dist", rootDir "./src"; package.json:17-23: exports "." maps @earcanjos/source → ./src/xlsx.ts and default → ./dist/xlsx.js).
- Vendor tree: packages/form-xlsx/vendor/xlsx/ holds xlsx.mjs, xlsx.d.mts (the official types/index.d.ts, renamed), LICENSE and VENDOR.md; VENDOR.md records the cdn.sheetjs.com/xlsx-0.20.3 tarball URL and sha256 `8dc73fc3...bb99fe8` for the tarball and `1a0fb062...87b77db` for xlsx.mjs, plus the four-step manual update procedure that re-runs the round-trip test and `npm run ci`.
- Packaging: "files" ships dist, src/*.ts (tests excluded) and vendor (package.json:6-12); `npm pack --workspace packages/form-xlsx --dry-run` reports 11 files including vendor/xlsx/xlsx.mjs, vendor/xlsx/VENDOR.md, vendor/xlsx/LICENSE, vendor/xlsx/xlsx.d.mts and src/xlsx.ts — the installed package can resolve ../vendor/xlsx/xlsx.mjs from dist/xlsx.js.
- Static analysis: .fallowrc.json:5 ignores packages/form-xlsx/vendor/**; the audit still warns on the bundle's eslint-disable comments (verdict warn, gates pass) — inherent to vendoring, not a defect to fix.
- Tests: packages/form-xlsx/src/xlsx.test.ts runs a real read→patch→write→read round trip through the vendored library — cloneTemplateWorkbook reads template bytes with cellStyles on (line 47), setCell patches input cells (lines 58-59), and the re-read of writeWorkbook's output asserts the patched values and surviving shape survive (lines 69-71).
- Cross-checks: the vendored bytes are provenance-checked — the xlsx.mjs sha256 recorded in VENDOR.md, and the copy is byte-identical to the one already vendored in the viabilidade app (cross-repo; recorded as the invariant in VENDOR.md:13-14, asserted this session rather than re-verified against the other repo here).
- Scope cross-references, do not duplicate: the release wiring lives in packages/README.md ("Adding a package"), and the app-facing usage traps (a sheet without !ref serializes empty; style-class metadata survives only a cellStyles read) live in earcanjos-development/skills (skills/web-pwa/xlsx-export/SKILL.md, cross-repo). This learning is the package-structure pattern, not the usage traps.

## Related

- packages/form-xlsx/README.md — the package's own documentation (hucre-backed since the de-vendoring)
- packages/README.md ("Adding a package") — the default flat-shape procedure and the four release places this pattern builds on
- earcanjos-development/skills, skills/web-pwa/xlsx-export/SKILL.md (cross-repo) — the app-facing usage traps this learning deliberately does not repeat
