# packages/ — the reusable modules, as real packages

Each `psa-*` directory **is the source** of one framework-agnostic module. The app consumes them
exactly as it consumes `zod` or `fflate` — `import { buildResponseZip } from "@psa/zip"` — and
nothing in `src/` holds a copy. Decided 2026-09-24 (D-019), replacing the generated-mirror setup
of D-017/D-018.

## How it is wired

- **npm workspaces.** The root `package.json` has `"workspaces": ["packages/*"]` and lists each
  `@psa/*` it imports under `dependencies`. `npm install` symlinks `node_modules/@psa/<name>` →
  `packages/psa-<name>`. Run `npm install` after cloning or after adding a package.
- **Two entry points per package**, chosen by export condition:

  | Condition | Resolves to | Who uses it |
  |---|---|---|
  | `@psa/source` | `./<module>.ts` | this workspace — Vite, Vitest, `vue-tsc` and `brand:preview` all set the condition, so editing a package needs **no build step** |
  | `types` / `default` | `./dist/<module>.d.ts` / `.js` | anyone else — another repo, plain Node, a registry install |

- **`npm run build:packages`** (`tsc -b packages`) emits every `dist/` in dependency order via
  project references. CI runs it, so a package that would not build for an outside consumer
  fails the pipeline. `dist/` is gitignored.
- **Config-time code gets `dist/`.** `vite.config.ts`, `vitest.config.ts` and
  `scripts/build-info.ts` are bundled by Vite's config loader before any export condition
  applies, so they resolve `dist/`. `postinstall` and the `pre{dev,build,test,preview}` hooks
  run `build:packages` (≈0.3 s when nothing changed) so it always exists and is current (D-020).
- **Tests sit beside each module** and run in the root suite (`npm test`), which provides jsdom
  and the canvas shims some of them need. They are the only copy of each module's tests.

## Rules — enforced by `tests/packages.test.ts`

1. A package imports only `./` files of its own, its declared `dependencies`, `node:*` (tests
   only) and `vitest`. Never `@/…` and never `../psa-…` — either only resolves inside this repo.
2. A package never imports Vue. Same rule as `src/core/`.
3. Every workspace dependency is also a `tsconfig.json` reference, or `tsc -b` builds out of order.
4. No file in `src/core/` shares a name with a package module, and `src/types/` does not exist —
   the mirrors do not come back.
5. The app reaches a package by name (`@psa/zip`), never by path (`../packages/…`).
6. Relative imports inside a published module carry `.js` (`./models.js`) so `dist/` is valid
   Node ESM, not only bundler-resolvable.

App-specific checks stay in the app: the brand contrast audit over `brands/*.json` lives in
`tests/brand-contrast.test.ts`, not in `@psa/contrast`.

## Adding a package

1. `packages/psa-<name>/` with `<name>.ts`, `<name>.test.ts`, `README.md`, and a `package.json` +
   `tsconfig.json` copied from a sibling (adjust `name`, `exports`, `dependencies`, `references`).
2. Add it to `packages/tsconfig.json` `references`.
3. Add `"@psa/<name>": "^0.1.0"` to the root `dependencies` if the app imports it, then
   `npm install`.
4. All gates, plus `npm run build:packages`.

## Using a package in another repo

Until something is published, pick one:

| Way | How | When |
|---|---|---|
| **Local path** | `npm install ../inquerito-casa/packages/psa-zip` (writes `"file:…"`) | both repos on one machine; edits show up live |
| **Tarball** | `npm run build:packages && npm pack -w @psa/zip` → `npm install ./psa-zip-0.1.0.tgz` | a frozen copy to hand over or commit |
| **Registry** (later) | `npm publish -w @psa/zip --access public` (npm) or with a GitHub Packages `.npmrc` | when a second repo depends on it for real |

A package's `@psa/*` dependencies have to be installed alongside it (by the same method) until
they come from a registry. Outside this workspace the consumer gets `dist/`, so build first.

Publishing is one command per package because the layout already is the published layout.
Before the first publish: decide whether the `@psa` scope stays (it means property-survey-app;
kept for now by owner call 2026-09-24) and that the scope is registered on the target registry.

## Package map

| Package | Depends on | What it solves |
|---|---|---|
| `@psa/types` | `@psa/iso-date`, `zod` | shared domain types + Zod schemas; subpaths `/models`, `/instance`, `/schemas` |
| `@psa/iso-date` | — | `YYYY-MM-DD` validation — a leaf, extracted to break the schemas↔answers cycle |
| `@psa/branching` | `@psa/types` | visible-question engine |
| `@psa/answers` | `@psa/types` | answered-semantics, required validation, stable snapshots |
| `@psa/locale-answers` | `@psa/types` | option-index remap across locales |
| `@psa/geo` | `@psa/types` | GPS wrapper, static-map maths, share links |
| `@psa/image-format` | — | magic-byte detection of JPEG/PNG/WebP |
| `@psa/filename` | — | cross-platform safe download-filename sanitization, and `displayFilename` for showing an untrusted name in plain-text UI |
| `@psa/images` | `@psa/types`, `@psa/image-format` | canvas compression + byte accounting |
| `@psa/contrast` | — | WCAG AA contrast maths for JSON palettes |
| `@psa/tile-cache` | — | offline OSM tile memory (Cache API) |
| `@psa/survey-files` | `@psa/types` | survey-set identity, URL construction, safe path helpers |
| `@psa/build-identity` | — | sha256 per file, survey-set / brand / release roll-ups, canonical JSON — WebCrypto, Node and browser |
| `@psa/zip` | `@psa/types`, `@psa/image-format`, `@psa/filename`, `fflate` | survey ZIP export/import with hostile-archive validation |
