# packages/ — the published modules

Each directory here is the source of one npm package in the `@earcanjos`
scope, framework-free (no Vue, React or other UI framework). Apps install
them like any dependency (`npm install @earcanjos/form-core`) and import a
subpath (`@earcanjos/form-core/branching`). `llms.txt` at the repo root
lists every package's exports; each package's own `README.md` has its API
reference.

The code came out of inquerito-casa, which now imports these packages from
npm instead of holding a copy.

## How it is wired

- **npm workspaces.** The root `package.json` has
  `"workspaces": ["packages/*"]`, so `npm install` links
  `node_modules/@earcanjos/<name>` to `packages/<name>`. Run `npm install`
  after cloning or after adding a package.
- **Two entry points per subpath**, chosen by export condition:

  | Condition | Resolves to | Who uses it |
  |---|---|---|
  | `@earcanjos/source` | `./<module>.ts` | this workspace (`tsconfig.base.json` `customConditions`, `vitest.config.ts`), and apps that set the condition to develop against the source |
  | `types` / `default` | `./dist/<module>.d.ts` / `.js` | everyone else: another repo, plain Node, a registry install |

- **`npm run build`** (`tsc -b packages`) writes every `dist/` in dependency
  order through the project references in `packages/tsconfig.json`. `dist/`
  is gitignored and published.
- **Tests sit beside each module** (`<module>.test.ts`) and run in the root
  suite (`npm test`, Vitest with jsdom).

## Rules

1. A package imports only its own `./` files and its declared
   `dependencies`. Never a sibling by path (`../form-core/...`).
2. No package imports a UI framework.
3. Every workspace dependency is also a `tsconfig.json` reference, or
   `tsc -b` builds out of order.
4. Relative imports carry `.js` (`./models.js`), so `dist/` is valid Node
   ESM, not only bundler-resolvable.
5. A changed or removed export is a breaking change for every app that
   imports it. Ask first (see `AGENTS.md`).

No test here enforces these yet. `fallow audit` (before each commit and in
CI) reports unused or unresolved imports and circular dependencies.

App-specific checks stay in the app. For example, the brand contrast audit
over an app's brand files lives in that app; this repo ships only the
contrast maths (`@earcanjos/form-core/contrast`).

## Adding a package

1. `packages/form-<name>/` with `<name>.ts`, `<name>.test.ts`, `README.md`,
   and a `package.json` and `tsconfig.json` copied from a sibling. Adjust
   `name`, `exports`, `dependencies` and `references`.
2. Add it to `packages/tsconfig.json` `references`, and to the umbrella
   (`packages/forms`: `index.ts` and its `dependencies`).
3. Add it to `llms.txt`, and to `release-please-config.json` (`packages`
   and the `linked-versions` components), `.release-please-manifest.json`
   (the current shared version) and the publish order in
   `.github/workflows/release-please.yml`.
4. Run `npm run typecheck`, `npm run build`, `npm test` and
   `npm run fallow -- audit --base main`.

## Publishing

All packages share one version and publish only from CI, never by hand —
except a package new to npm, which cannot be created by trusted publishing
and is published once by hand before CI takes over (step 3):

1. Merged PRs pile up in one Release Please PR ("chore: release main").
   Its version comes from the PR titles (`feat:` minor, `fix:` patch while
   below 1.0); Actions > Release Please > Run workflow > `bump` forces one.
2. Merging it tags each package (`form-core-vX.Y.Z`, ...), creates the
   GitHub releases and the per-package `CHANGELOG.md`, runs the gates, then
   `npm publish` for every package, dependencies first, with provenance
   (npm trusted publishing, `.github/workflows/release-please.yml`).
3. A package new to npm cannot be created by trusted publishing. After its
   first release PR merges, the publish job fails for it with that message:
   publish it once by hand (`npm publish --workspace packages/<name>
   --provenance=false`), add it to `sources/npm-packages.json` in
   earcanjos-development/skills, run `node scripts/npm-trust.mjs --apply`
   there, then re-run the job (it skips versions already on npm). That trust
   setup is **unvalidated** until a publish through this workflow succeeds,
   and npm expires it **within 2 days** if none does, so the hand publish, the
   trust setup and a real release have to fit in that window
   ([the learning](../docs/solutions/workflow-issues/npm-trusted-publisher-activation.md)).

Ask before merging the release PR (see `AGENTS.md`). When a release fails,
see [the release runbook](../docs/release-runbook.md).

## Package map

| Package | Depends on | What it solves |
|---|---|---|
| `@earcanjos/form-types` | `zod` | domain types and Zod schemas (survey, question, response, instance, geo point), ISO-date validation |
| `@earcanjos/form-core` | `form-types`, `form-media` | branching, answers, locale remap, survey files, management and changelog, migration, roles, build identity, contrast, export helpers |
| `@earcanjos/form-media` | `form-types` | image format sniffing, canvas compression and byte accounting, filename sanitization, download helpers |
| `@earcanjos/form-geo` | `form-types` | geolocation capture, static OSM map maths, share links, offline tile cache |
| `@earcanjos/form-zip` | `form-types`, `form-media`, `fflate` | survey ZIP export and import with hostile-archive validation |
| `@earcanjos/form-pdf` | `form-types`, `form-core`, `form-media`, `form-geo`, `jspdf` | survey PDF export: answers, photos, changelog |
| `@earcanjos/form-xlsx` | `hucre` | spreadsheet template cloning and cell patching with the template's shape intact |
| `@earcanjos/forms` | every runtime package above | umbrella that re-exports every runtime module except the build-side `form-pwa` |
