# @earcanjos/form-xlsx

Spreadsheet template patching over [hucre](https://github.com/productdevbook/hucre)
(npm `hucre`, MIT, zero dependencies, TypeScript-native): clone a styled
.xlsx template, patch its input cells, save the result with the template's
shape intact — number formats, merged cells, column widths, data
validation, images. The DOM glue (fetching the template file, triggering
the download, reporting errors) stays in the app;
`@earcanjos/form-core`'s `downloadBlob` hands the saved bytes to the
browser.

## Install

```bash
npm install @earcanjos/form-xlsx
```

## Usage

Clone a template, patch, save:

```ts
import {
  cloneTemplateWorkbook,
  invalidateFormulaResults,
  saveWorkbook,
  setCell,
} from '@earcanjos/form-xlsx';

const workbook = await cloneTemplateWorkbook(templateBytes); // preservation open, styles on
setCell(workbook.sheets[0], 'C7', 312450.5);                 // keeps the cell's format
invalidateFormulaResults(workbook);                          // Excel recomputes on open
const bytes = await saveWorkbook(workbook);                  // unmodeled parts preserved
```

## Exports

### `xlsx`

- `readWorkbook(data, options?)` - authoring read (values, formulas, merges); options pass through
- `cloneTemplateWorkbook(data)` - the preservation open with `readStyles: true`; the clone the app patches
- `saveWorkbook(workbook)` - the preservation save: parts hucre does not model are copied byte-for-byte; formula cells without cached results make the file carry `fullCalcOnLoad`
- `setCell(sheet, coord, value)` - patch a value, keep the cell's format, drop a stale formula
- `setFormulaCell(sheet, coord, formula, value?)` - write a formula cell; the optional value is the recompute hint
- `invalidateFormulaResults(workbook)` - drop every cached formula result; Excel recomputes on open
- `parseCellRef` / `cellRef` - hucre's coordinate helpers (0-based)
- types: `Workbook`, `RoundtripWorkbook`, `Sheet`, `Cell`, `CellStyle`, `ReadOptions`, `CellValue`

## Why hucre

The npm `xlsx` package (SheetJS) is abandoned at 0.18.5 (2022) with open
advisories, and SheetJS CE does not model floating images on read/write
round trips. hucre is alive on npm, MIT, zero-dependency TypeScript, and
its `openXlsx`/`saveXlsx` preservation path copies every part it does not
regenerate byte-for-byte, so a patched template keeps everything the app
did not touch.

## License

MIT. hucre is MIT.
