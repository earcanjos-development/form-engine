import { describe, expect, it } from "vitest";
import * as XLSX from "../vendor/xlsx/xlsx.mjs";
import type { WorkBook, WorkSheet } from "./xlsx.js";
import {
  cloneTemplateWorkbook,
  decodeCell,
  encodeRange,
  invalidateFormulaResults,
  newWorkbook,
  readWorkbook,
  setCell,
  setFormulaCell,
  writeWorkbook,
} from "./xlsx.js";

// The round trip is the real contract: a template's shape (values,
// formulas, number formats, merges, column widths) must survive
// clone -> patch -> write -> read. The fixture template is generated with
// the vendored library itself, so no binary lands in git.

function templateBytes(): Uint8Array {
  const workbook = XLSX.utils.book_new();
  const sheet: WorkSheet = {};
  sheet["A1"] = { t: "s", v: "avaliação" };
  sheet["B1"] = { t: "n", v: 250000, z: "#,##0.00" };
  sheet["B2"] = { t: "n", f: "B1*2", v: 500000 };
  sheet["!cols"] = [{ wch: 18 }];
  sheet["!merges"] = [{ s: { r: 2, c: 0 }, e: { r: 2, c: 1 } }];
  // the writer honors !ref; a sheet without it serializes empty (viabilidade
  // sets ws['!ref'] by hand for the same reason)
  sheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 2, c: 1 } });
  XLSX.utils.book_append_sheet(workbook, sheet, "Planilha");
  const out = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  if (out instanceof Uint8Array) return out;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  throw new Error("xlsx.write returned an unexpected type");
}

function sheetOf(workbook: WorkBook, name: string): WorkSheet {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error(`missing sheet: ${name}`);
  return sheet;
}

describe("template clone and patch round trip", () => {
  it("keeps the template's shape while the patch changes only the input cells", () => {
    const workbook = cloneTemplateWorkbook(templateBytes());
    const sheet = sheetOf(workbook, "Planilha");

    // the template survived the read
    expect(sheet["B1"]?.v).toBe(250000);
    expect(sheet["B2"]?.f).toBe("B1*2");
    expect(sheet["B1"]?.z).toBe("#,##0.00");
    expect(sheet["!cols"]).toBeTruthy();
    expect(sheet["!merges"]).toBeTruthy();

    // patch like an app does: values in, stale cached formulas out
    setCell(sheet, "B1", 312450.5);
    setCell(sheet, "B2", 42);
    expect(sheet["B1"]?.v).toBe(312450.5);
    expect(sheet["B1"]?.t).toBe("n");
    expect(sheet["B1"]?.z).toBe("#,##0.00");
    expect(sheet["B2"]?.f).toBeUndefined();
    expect(sheet["B2"]?.v).toBe(42);

    // write and read back through the same core; style-class metadata
    // (!cols, !merges) only repopulates on a cellStyles read, which is how
    // a template-carrying file is re-opened
    const round = readWorkbook(writeWorkbook(workbook), { cellStyles: true });
    const roundSheet = sheetOf(round, "Planilha");
    expect(roundSheet["B1"]?.v).toBe(312450.5);
    expect(roundSheet["B2"]?.v).toBe(42);
    expect(roundSheet["B2"]?.f).toBeUndefined();
    expect(roundSheet["A1"]?.v).toBe("avaliação");
    expect(roundSheet["!cols"]).toBeTruthy();
    expect(roundSheet["!merges"]).toBeTruthy();
  });

  it("setCell infers the type and keeps the cell's other properties", () => {
    const sheet: WorkSheet = {};
    sheet["A1"] = { t: "n", v: 1, z: "#,##0" };
    setCell(sheet, "A1", "substituído");
    expect(sheet["A1"]?.t).toBe("s");
    expect(sheet["A1"]?.v).toBe("substituído");
    expect(sheet["A1"]?.z).toBe("#,##0");
    setCell(sheet, "B1", true);
    expect(sheet["B1"]?.t).toBe("b");
    expect(sheet["B1"]?.v).toBe(true);
  });

  it("setFormulaCell strips the leading equals and keeps the recompute hint", () => {
    const sheet: WorkSheet = {};
    setFormulaCell(sheet, "A1", "=SUM(B1:B2)", 3);
    expect(sheet["A1"]?.f).toBe("SUM(B1:B2)");
    expect(sheet["A1"]?.v).toBe(3);
    expect(sheet["A1"]?.t).toBe("n");
    setFormulaCell(sheet, "A2", "B1*2");
    expect(sheet["A2"]?.f).toBe("B1*2");
    expect(sheet["A2"]?.v).toBeUndefined();
  });
});

describe("invalidateFormulaResults", () => {
  it("drops cached formula values, keeps formulas and plain cells", () => {
    const workbook = cloneTemplateWorkbook(templateBytes());
    const sheet = sheetOf(workbook, "Planilha");
    expect(sheet["B2"]?.v).toBe(500000);
    invalidateFormulaResults(workbook);
    expect(sheet["B2"]?.v).toBeUndefined();
    expect(sheet["B2"]?.f).toBe("B1*2");
    expect(sheet["B1"]?.v).toBe(250000);
    expect(sheet["!cols"]).toBeTruthy();
  });
});

describe("coordinate and workbook helpers", () => {
  it("decodeCell and encodeRange round trip", () => {
    expect(decodeCell("C7")).toEqual({ c: 2, r: 6 });
    expect(encodeRange({ s: { r: 0, c: 0 }, e: { r: 6, c: 2 } })).toBe("A1:C7");
  });

  it("newWorkbook starts empty", () => {
    const workbook = newWorkbook();
    expect(workbook.SheetNames).toEqual([]);
    expect(workbook.Sheets).toEqual({});
  });

  it("writeWorkbook returns bytes that read back", () => {
    const workbook = newWorkbook();
    const sheet: WorkSheet = {};
    setCell(sheet, "A1", "campo");
    sheet["!ref"] = encodeRange({ s: { c: 0, r: 0 }, e: { c: 0, r: 0 } });
    workbook.Sheets["Dados"] = sheet;
    workbook.SheetNames.push("Dados");
    const bytes = writeWorkbook(workbook);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
    const round = readWorkbook(bytes);
    expect(sheetOf(round, "Dados")["A1"]?.v).toBe("campo");
  });
});
