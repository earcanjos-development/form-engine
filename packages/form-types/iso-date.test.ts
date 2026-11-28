import { describe, expect, it } from "vitest";
import { isValidIsoCalendarDate } from "./iso-date";

describe("isValidIsoCalendarDate", () => {
  it("accepts valid dates", () => {
    expect(isValidIsoCalendarDate("2026-09-03")).toBe(true);
    expect(isValidIsoCalendarDate("2000-01-01")).toBe(true);
    expect(isValidIsoCalendarDate("2024-12-31")).toBe(true);
  });

  it("rejects impossible dates", () => {
    expect(isValidIsoCalendarDate("2026-02-31")).toBe(false);
    expect(isValidIsoCalendarDate("2026-00-01")).toBe(false);
    expect(isValidIsoCalendarDate("2026-13-01")).toBe(false);
  });

  it("rejects non-calendar strings", () => {
    expect(isValidIsoCalendarDate("03/09/2026")).toBe(false);
    expect(isValidIsoCalendarDate("2026-9-3")).toBe(false);
    expect(isValidIsoCalendarDate("not-a-date")).toBe(false);
  });
});
