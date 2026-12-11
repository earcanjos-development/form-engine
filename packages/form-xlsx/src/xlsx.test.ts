import { describe, expect, it } from "vitest";
import { writeXlsx } from "hucre/xlsx";
import {
  cloneTemplateWorkbook,
  invalidateFormulaResults,
  parseCellRef,
  readWorkbook,
  saveWorkbook,
  setCell,
  setFormulaCell,
} from "./xlsx.js";
import type { Sheet, Workbook } from "./xlsx.js";

// The round trip is the real contract: a template's shape (values,
// formulas, number formats, merges, column widths, data validation) must
// survive clone -> patch -> save -> read. The fixture template is
// authored with hucre itself, so no binary lands in git. Authoring never
// writes cached formula results, so a stale cached value is seeded
// through setFormulaCell's recompute hint where a test needs one.

async function templateBytes(): Promise<Uint8Array> {
  return writeXlsx({
    sheets: [
      {
        name: "Planilha",
        columns: [{ width: 18 }, { width: 10 }],
        rows: [
          ["avaliação", { value: 250000, style: { numFmt: "#,##0.00" } }],
          [null, { formula: "B1*2" }],
        ],
        merges: [{ startRow: 2, startCol: 0, endRow: 2, endCol: 1 }],
        dataValidations: [{ type: "list", values: ["x", "y"], range: "A5:A6" }],
      },
    ],
  });
}

function sheetOf(workbook: Workbook, name: string): Sheet {
  const sheet = workbook.sheets.find((s) => s.name === name);
  if (!sheet) throw new Error(`missing sheet: ${name}`);
  return sheet;
}

function cellOf(sheet: Sheet, coord: string) {
  const { row, col } = parseCellRef(coord);
  return sheet.cells?.get(`${row},${col}`);
}

describe("template clone and patch round trip", () => {
  it("keeps the template's shape through the preservation open", async () => {
    const sheet = sheetOf(await cloneTemplateWorkbook(await templateBytes()), "Planilha");

    // the template survived the preservation open (readStyles on)
    expect(cellOf(sheet, "B1")?.value).toBe(250000);
    expect(cellOf(sheet, "B1")?.style?.numFmt).toBe("#,##0.00");
    expect(cellOf(sheet, "B2")?.formula).toBe("B1*2");
    expect(sheet.merges?.length).toBe(1);
    expect(sheet.dataValidations?.length).toBe(1);
    expect(sheet.columns?.[0]?.width).toBe(18);
  });

  it("patches only the input cells and the shape survives the save", async () => {
    const workbook = await cloneTemplateWorkbook(await templateBytes());
    const sheet = sheetOf(workbook, "Planilha");

    // patch like an app does: values in, stale cached formulas out
    setCell(sheet, "B1", 312450.5);
    setCell(sheet, "B2", 42);
    expect(cellOf(sheet, "B1")?.value).toBe(312450.5);
    expect(cellOf(sheet, "B1")?.type).toBe("number");
    expect(cellOf(sheet, "B1")?.style?.numFmt).toBe("#,##0.00");
    expect(cellOf(sheet, "B2")?.formula).toBeUndefined();
    expect(cellOf(sheet, "B2")?.value).toBe(42);

    // save through the preservation write and read back
    const round = await readWorkbook(await saveWorkbook(workbook), { readStyles: true });
    const roundSheet = sheetOf(round, "Planilha");
    expect(cellOf(roundSheet, "B1")?.value).toBe(312450.5);
    expect(cellOf(roundSheet, "B1")?.style?.numFmt).toBe("#,##0.00");
    expect(roundSheet.rows[1]?.[1]).toBe(42);
    expect(cellOf(roundSheet, "B2")?.formula).toBeUndefined();
    expect(roundSheet.rows[0]?.[0]).toBe("avaliação");
    expect(roundSheet.merges?.length).toBe(1);
    expect(roundSheet.dataValidations?.length).toBe(1);
    expect(roundSheet.columns?.[0]?.width).toBe(18);
  });

  it("setCell lands on a cell with no detail entry and infers the type", async () => {
    const workbook = await cloneTemplateWorkbook(await templateBytes());
    const sheet = sheetOf(workbook, "Planilha");
    expect(cellOf(sheet, "A1")).toBeUndefined(); // plain cells carry no entry

    setCell(sheet, "A1", "substituído");
    expect(cellOf(sheet, "A1")?.value).toBe("substituído");
    expect(cellOf(sheet, "A1")?.type).toBe("string");
    expect(sheet.rows[0]?.[0]).toBe("substituído");
    setCell(sheet, "C1", true);
    expect(cellOf(sheet, "C1")?.type).toBe("boolean");
    expect(cellOf(sheet, "C1")?.value).toBe(true);

    // and it survives the save like any patched cell
    const roundSheet = sheetOf(await readWorkbook(await saveWorkbook(workbook)), "Planilha");
    expect(roundSheet.rows[0]?.[0]).toBe("substituído");
    expect(roundSheet.rows[0]?.[2]).toBe(true);
  });

  it("setFormulaCell strips the leading equals and keeps the recompute hint", async () => {
    const workbook = await cloneTemplateWorkbook(await templateBytes());
    const sheet = sheetOf(workbook, "Planilha");
    setFormulaCell(sheet, "C1", "=SUM(B1:B2)", 3);
    expect(cellOf(sheet, "C1")?.formula).toBe("SUM(B1:B2)");
    expect(cellOf(sheet, "C1")?.value).toBe(3);
    expect(cellOf(sheet, "C1")?.formulaResult).toBe(3);
    setFormulaCell(sheet, "C2", "B1*2");
    expect(cellOf(sheet, "C2")?.formula).toBe("B1*2");
    expect(cellOf(sheet, "C2")?.value).toBeNull();

    // a formula written over a styled cell keeps the template's format
    setFormulaCell(sheet, "B1", "=B1*2", 500000);
    expect(cellOf(sheet, "B1")?.style?.numFmt).toBe("#,##0.00");
  });
});

describe("invalidateFormulaResults", () => {
  it("drops cached formula results, keeps formulas and plain cells", async () => {
    const workbook = await cloneTemplateWorkbook(await templateBytes());
    const sheet = sheetOf(workbook, "Planilha");
    setFormulaCell(sheet, "B2", "=B1*2", 500000); // a stale cached result
    expect(cellOf(sheet, "B2")?.value).toBe(500000);

    invalidateFormulaResults(workbook);
    expect(cellOf(sheet, "B2")?.value).toBeNull();
    expect(cellOf(sheet, "B2")?.formulaResult).toBeNull();
    expect(cellOf(sheet, "B2")?.formula).toBe("B1*2");
    expect(cellOf(sheet, "B1")?.value).toBe(250000); // plain cells untouched

    // through the save: the formula survives without its cached result,
    // which makes the workbook carry fullCalcOnLoad — Excel recomputes
    // on open instead of showing stale numbers
    const roundSheet = sheetOf(await readWorkbook(await saveWorkbook(workbook)), "Planilha");
    expect(cellOf(roundSheet, "B2")?.formula).toBe("B1*2");
    expect(cellOf(roundSheet, "B2")?.value).toBeNull();
    expect(cellOf(roundSheet, "B2")?.formulaResult).toBeNull();
  });
});

describe("coordinate helpers", () => {
  it("parseCellRef is 0-based and the re-export reaches the app", () => {
    expect(parseCellRef("C7")).toEqual({ row: 6, col: 2 });
  });
});
