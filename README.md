# form-engine

A framework-free questionnaire and form engine in TypeScript: branching and
conditional visibility, answer semantics, media and geolocation helpers, ZIP
import/export, PDF export and spreadsheet template patching. Published to npm
as `@earcanjos/form-*` plus the `@earcanjos/forms` umbrella. It imports no
Vue, React or other UI framework and runs in Node, browser, Deno and Bun.

## Packages

| Package | What it does |
|---|---|
| `@earcanjos/form-types` | Domain types and Zod schemas (survey, question, response, instance, geo point), ISO-date validation |
| `@earcanjos/form-core` | Branching, answers, locale remap, survey files, management and changelog, migration, roles, build identity, contrast, download helpers |
| `@earcanjos/form-media` | Image format sniffing, canvas compression, filename sanitization, camera lifecycle |
| `@earcanjos/form-geo` | Geolocation capture, static OSM map maths, share links, offline tile cache |
| `@earcanjos/form-zip` | Survey ZIP export/import with hostile-archive validation (`fflate`) |
| `@earcanjos/form-pdf` | Survey PDF export with answers, photos and changelog (`jspdf`) |
| `@earcanjos/form-xlsx` | Spreadsheet template cloning and cell patching over `hucre` |
| `@earcanjos/form-pwa` | Build-side (Node/Vite config time): brand file to web app manifest and `vite-plugin-pwa` options |
| `@earcanjos/forms` | Umbrella re-exporting every runtime package; `form-pwa` is intentionally excluded |

## Install and import

```bash
npm install @earcanjos/forms
# or install only what you need
npm install @earcanjos/form-core
```

```ts
// the umbrella
import { getVisibleQuestions, buildResponsePdf } from "@earcanjos/forms";

// or a tree-shakeable subpath
import { getVisibleQuestions } from "@earcanjos/form-core/branching";
```

## TypeScript source vs built output

Every subpath exposes two export conditions: `@earcanjos/source` resolves to
the package's TypeScript source, while `default` resolves to the built
JavaScript in `dist/`. This workspace sets `@earcanjos/source` in
`tsconfig.json` and `vitest.config.ts` so its own tests and builds exercise
source directly. Consumers get the built output by default; a consumer can
opt in to the source condition like the workspace does. A package whose source
sits one directory deeper than its built file keeps one relative import
specifier valid in both modes. See [CONCEPTS.md](CONCEPTS.md#source-condition)
and [packages/README.md](packages/README.md).

## Documentation

- [packages/README.md](packages/README.md) — how the workspace is wired, package
  rules and the publishing flow
- [CONCEPTS.md](CONCEPTS.md) — shared domain vocabulary
- [HANDOFF.md](HANDOFF.md) — current state, traps and open work
- [docs/INDEX.md](docs/INDEX.md) — every hand-written document with its purpose, audience and status
- [docs/PLAN.md](docs/PLAN.md) — the one ranked work file
- [docs/release-runbook.md](docs/release-runbook.md) — release failure cases and diagnosis
- [llms.txt](llms.txt) — package list and every export, for LLM context
- [docs/solutions/](docs/solutions/) — solved-problem notes
