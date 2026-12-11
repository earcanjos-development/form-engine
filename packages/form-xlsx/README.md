# @earcanjos/form-xlsx

Spreadsheet template patching over a vendored SheetJS 0.20.3 (Apache 2.0):
clone a styled .xlsx template, patch its input cells, write the result with
the template's shape intact. The DOM glue (fetching the template file,
wiring buttons, reporting errors) stays in the app.

## Install

```bash
npm install @earcanjos/form-xlsx
```

## Usage

Clone a template, patch, download:

```ts
import {
  cloneTemplateWorkbook,
  setCell,
  invalidateFormulaResults,
  downloadWorkbook,
} from '@earcanjos/form-xlsx';

const workbook = cloneTemplateWorkbook(templateBytes); // cellStyles on
setCell(workbook.Sheets['Planilha'], 'C7', 312450.5);  // keeps the cell's format
invalidateFormulaResults(workbook);                    // Excel recomputes on open
downloadWorkbook(workbook, 'viabilidade.xlsx');
```

## Exports

### `xlsx`

- `newWorkbook` - an empty workbook
- `readWorkbook(data, options?)` - parse bytes, options pass through
- `cloneTemplateWorkbook(data)` - parse with `cellStyles: true`
- `writeWorkbook(workbook, options?)` - serialize to xlsx bytes
- `downloadWorkbook(workbook, filename)` - the browser download
- `setCell(worksheet, coord, value)` - patch a value, keep the cell's other properties, drop stale cached formulas
- `setFormulaCell(worksheet, coord, formula, value?)` - write a formula cell
- `invalidateFormulaResults(workbook)` - drop every cached formula result
- `decodeCell(coord)` / `encodeRange(range)` - coordinate helpers
- types: `WorkBook`, `WorkSheet`, `CellObject`, `CellAddress`, `Range`, `ParsingOptions`, `WritingOptions`, `CellValue`

## Vendored SheetJS

`vendor/xlsx/` holds SheetJS 0.20.3 from the official release tarball: the
npm `xlsx` package is abandoned (0.18.5, 2022) with open advisories, so the
bundle is vendored, checksummed and updated manually.
`vendor/xlsx/VENDOR.md` records the tarball URL, both sha256 checksums and
the update steps.

## License

MIT. The vendored SheetJS is Apache 2.0 ([vendor/xlsx/LICENSE](./vendor/xlsx/LICENSE)).
