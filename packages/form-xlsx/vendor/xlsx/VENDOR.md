# Vendored SheetJS 0.20.3

`xlsx.mjs` and `xlsx.d.mts` (the official `types/index.d.ts`) come from the
SheetJS release tarball, the vendor's official distribution since the npm
`xlsx` package was abandoned (last npm release 0.18.5, 2022; it carries
GHSA-4r6h-8v6p-xvw6 and GHSA-5pgg-2g8v-p4x9 with no fix coming).

- Source: https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
- Tarball sha256: `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8`
- `xlsx.mjs` sha256: `1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db`
- License: Apache 2.0 ([LICENSE](./LICENSE))
- Imported by `src/xlsx.ts` as `import * as XLSX from '../vendor/xlsx/xlsx.mjs'`
- viabilidade vendors the same bytes (`src/vendor/xlsx/`); the two copies
  stay byte-identical or the swap PR was not done.

## Updating (manual, on purpose)

npm does not track this file. To take a new SheetJS release:

1. Download the new tarball from cdn.sheetjs.com and record its sha256 here.
2. Replace `xlsx.mjs` and regenerate `xlsx.d.mts` from its `types/index.d.ts`.
3. Re-run the round-trip verification: read template bytes, patch a cell,
   write, re-read, compare (`src/xlsx.test.ts` does exactly this).
4. `npm run ci` (typecheck + build + tests + fallow audit) and a manual
   export + import round trip in the app that consumes the template.

Check for releases at https://docs.sheetjs.com/releases .
