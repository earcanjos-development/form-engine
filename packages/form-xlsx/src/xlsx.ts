import * as XLSX from "../vendor/xlsx/xlsx.mjs";
import type {
  CellAddress,
  CellObject,
  ParsingOptions,
  Range,
  WorkBook,
  WorkSheet,
  WritingOptions,
} from "../vendor/xlsx/xlsx.mjs";

export type {
  CellAddress,
  CellObject,
  ParsingOptions,
  Range,
  WorkBook,
  WorkSheet,
  WritingOptions,
} from "../vendor/xlsx/xlsx.mjs";

// Spreadsheet template patching over the vendored SheetJS bundle
// (vendor/xlsx/VENDOR.md records the tarball and its checksums). This
// module is the thin, typed core every FORM app needs around it: clone a
// styled template, patch input cells, drop stale cached formula results,
// write the result back out. DOM glue (fetching the template file, wiring
// buttons, reporting errors) stays in the app.

/** A cell value; setCell infers the worksheet type from it. */
export type CellValue = number | string | boolean;

function cellType(value: CellValue | undefined | null): "n" | "s" | "b" {
  if (typeof value === "number") return "n";
  if (typeof value === "boolean") return "b";
  return "s";
}

/** An empty workbook (XLSX.utils.book_new). */
export function newWorkbook(): WorkBook {
  return XLSX.utils.book_new();
}

/**
 * Parses workbook bytes (XLSX.read, type "array"). Options pass through,
 * so a plain read (no cellStyles) and every other parsing mode stay
 * available to the app.
 */
export function readWorkbook(data: ArrayBuffer | Uint8Array, options: ParsingOptions = {}): WorkBook {
  return XLSX.read(data, { type: "array", ...options });
}

/**
 * The template-clone helper: parses a workbook template with cellStyles
 * on, so the template's number formats, merged cells, column widths and
 * the rest of its shape survive the patch-and-write round trip. The
 * returned workbook is the clone the app patches.
 */
export function cloneTemplateWorkbook(data: ArrayBuffer | Uint8Array): WorkBook {
  return XLSX.read(data, { type: "array", cellStyles: true });
}

/** Serializes a workbook to xlsx bytes (XLSX.write, type "array"). */
export function writeWorkbook(workbook: WorkBook, options: WritingOptions = {}): Uint8Array {
  const data = XLSX.write(workbook, { ...options, type: "array" });
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new Error("xlsx.write returned an unexpected type");
}

/**
 * Hands the workbook to the browser's download machinery
 * (XLSX.writeFile). The DOM glue around it (progress, errors) stays in
 * the app.
 */
export function downloadWorkbook(workbook: WorkBook, filename: string): void {
  XLSX.writeFile(workbook, filename);
}

/** Decodes a cell coordinate such as "C7" to its {c, r} address. */
export function decodeCell(coord: string): CellAddress {
  return XLSX.utils.decode_cell(coord);
}

/** Encodes a {s, e} range to its "A1:C7" form. */
export function encodeRange(range: Range): string {
  return XLSX.utils.encode_range(range);
}

/**
 * Writes a value into a worksheet cell, keeping the cell's other
 * properties (number format, style, ...) and dropping any stale cached
 * formula: the value replaces whatever the cell held.
 */
export function setCell(worksheet: WorkSheet, coord: string, value: CellValue): void {
  const previous: CellObject = worksheet[coord] ?? {};
  const cell: CellObject = { ...previous, t: cellType(value), v: value };
  delete cell.f;
  worksheet[coord] = cell;
}

/**
 * Writes a formula cell; the formula's leading "=" is optional. The
 * value, when given, is the recompute hint Excel shows before it
 * recalculates.
 */
export function setFormulaCell(
  worksheet: WorkSheet,
  coord: string,
  formula: string,
  value?: CellValue,
): void {
  const previous: CellObject = worksheet[coord] ?? {};
  const cell: CellObject = {
    ...previous,
    t: cellType(value),
    f: formula.startsWith("=") ? formula.slice(1) : formula,
  };
  if (value !== undefined && value !== null) cell.v = value;
  worksheet[coord] = cell;
}

/**
 * Drops the cached result of every formula cell in the workbook, so
 * Excel recomputes on open instead of showing the template's stale
 * values. Plain cells and the formulas themselves are untouched.
 */
export function invalidateFormulaResults(workbook: WorkBook): void {
  for (const name of workbook.SheetNames) {
    const worksheet = workbook.Sheets[name];
    if (!worksheet) continue;
    for (const coord of Object.keys(worksheet)) {
      if (coord.startsWith("!")) continue;
      const cell: CellObject | undefined = worksheet[coord];
      if (cell && cell.f) delete cell.v;
    }
  }
}
