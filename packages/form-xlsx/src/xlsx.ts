import { openXlsx, parseCellRef, readXlsx, saveXlsx } from "hucre/xlsx";
import type { Cell, ReadOptions, RoundtripWorkbook, Sheet, Workbook } from "hucre/xlsx";

export { cellRef, parseCellRef } from "hucre/xlsx";
export type {
  Cell,
  CellStyle,
  ReadOptions,
  RoundtripWorkbook,
  Sheet,
  Workbook,
} from "hucre/xlsx";

// Spreadsheet template patching over the hucre engine (npm `hucre`, MIT,
// zero dependencies, TypeScript-native). This module is the thin, typed
// core every FORM app needs around it: clone a styled template through
// hucre's preservation path, patch input cells, drop stale cached
// formula results, save the result back out. DOM glue (fetching the
// template file, triggering the download, reporting errors) stays in the
// app; @earcanjos/form-core's downloadBlob hands the saved bytes to the
// browser.

/** A cell value; setCell infers the cell type from it. */
export type CellValue = number | string | boolean;

function cellTypeOf(value: CellValue): Cell["type"] {
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "string";
}

/**
 * The cells-map entry for a coordinate, created when the cell had none
 * (an unstyled cell reads back with no entry), so the preservation save
 * writes every patched cell from the same place.
 */
function entryFor(sheet: Sheet, coord: string): { row: number; col: number; cell: Cell } {
  const { row, col } = parseCellRef(coord);
  const key = `${row},${col}`;
  const existing = sheet.cells?.get(key);
  const cell: Cell = existing ?? { value: null, type: "empty" };
  if (sheet.cells) sheet.cells.set(key, cell);
  else sheet.cells = new Map([[key, cell]]);
  return { row, col, cell };
}

/** The dense value grid kept in step with a patched entry. */
function gridRow(sheet: Sheet, row: number) {
  return sheet.rows[row] ?? (sheet.rows[row] = []);
}

/**
 * Parses workbook bytes through the authoring read (hucre readXlsx):
 * values, formulas and merges as plain data, no preservation state.
 * Options pass through, so every read mode (readStyles, dates, sheet
 * filtering, input caps) stays available to the app.
 */
export function readWorkbook(
  data: ArrayBuffer | Uint8Array,
  options: ReadOptions = {},
): Promise<Workbook> {
  return readXlsx(data, options);
}

/**
 * The template-clone helper: opens the workbook through hucre's
 * preservation path (openXlsx) with `readStyles: true`, because the save
 * re-serializes the sheets the clone patches, and a cell's format
 * survives that only when it was read. Everything the model covers —
 * number formats, merged cells, column widths, data validation, images,
 * the rest of the template's shape — round trips; parts hucre does not
 * model at all are copied byte-for-byte on save. The returned workbook
 * is the clone the app patches and hands to saveWorkbook.
 */
export function cloneTemplateWorkbook(
  data: ArrayBuffer | Uint8Array,
): Promise<RoundtripWorkbook> {
  return openXlsx(data, { readStyles: true });
}

/**
 * Serializes a patched template clone back to xlsx bytes (hucre saveXlsx).
 * Formula cells without cached results make the file carry
 * `<calcPr fullCalcOnLoad="1"/>`: Excel recomputes on open instead of
 * showing cached numbers.
 */
export function saveWorkbook(workbook: RoundtripWorkbook): Promise<Uint8Array> {
  return saveXlsx(workbook);
}

/**
 * Writes a value into a sheet cell, keeping the cell's format and
 * dropping any stale cached formula: the value replaces whatever the
 * cell held.
 */
export function setCell(sheet: Sheet, coord: string, value: CellValue): void {
  const { row, col, cell } = entryFor(sheet, coord);
  cell.value = value;
  cell.type = cellTypeOf(value);
  delete cell.formula;
  delete cell.formulaResult;
  gridRow(sheet, row)[col] = value;
}

/**
 * Writes a formula cell; the formula's leading "=" is optional. The
 * value, when given, is the recompute hint Excel shows before it
 * recalculates; without one the saved file carries the formula with no
 * cached result and the workbook asks Excel to recalculate on open. The
 * cell's format (when the clone read it) survives.
 */
export function setFormulaCell(
  sheet: Sheet,
  coord: string,
  formula: string,
  value?: CellValue,
): void {
  const { row, col, cell } = entryFor(sheet, coord);
  cell.formula = formula.startsWith("=") ? formula.slice(1) : formula;
  cell.type = "formula";
  if (value !== undefined && value !== null) {
    cell.value = value;
    cell.formulaResult = value;
  } else {
    cell.value = null;
    cell.formulaResult = null;
  }
  gridRow(sheet, row)[col] = value ?? null;
}

/**
 * Drops the cached result of every formula cell in the workbook, so
 * Excel recomputes on open instead of showing the template's stale
 * values. Plain cells and the formulas themselves are untouched.
 */
export function invalidateFormulaResults(workbook: Workbook): void {
  for (const sheet of workbook.sheets) {
    for (const cell of sheet.cells?.values() ?? []) {
      if (cell.formula) {
        cell.value = null;
        cell.formulaResult = null;
      }
    }
  }
}
