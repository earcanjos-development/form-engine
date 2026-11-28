import { describe, expect, it } from "vitest";
import { contrastRatio, flatten, parseColor, relativeLuminance } from "./contrast";

describe("contrast maths", () => {
  it("parses every hex form", () => {
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#000000")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseColor("#0b0b0b33").a).toBeCloseTo(0.2, 1);
    expect(parseColor("#f6f4ee")).toEqual({ r: 246, g: 244, b: 238, a: 1 });
  });

  it("rejects a colour it cannot read rather than guessing", () => {
    expect(() => parseColor("rebeccapurple")).toThrow();
    expect(() => parseColor("#12345")).toThrow();
  });

  it("matches the WCAG reference ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // Documented example: #777 on white is 4.48:1 — just under AA.
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  it("is symmetric", () => {
    expect(contrastRatio("#c6613f", "#ffffff")).toBeCloseTo(
      contrastRatio("#ffffff", "#c6613f"),
      10,
    );
  });

  // Tokens like --bord carry alpha; contrast only means something against what
  // is actually painted.
  it("flattens a translucent colour onto its background", () => {
    const onWhite = flatten(parseColor("#00000080"), parseColor("#ffffff"));
    expect(onWhite.a).toBe(1);
    expect(onWhite.r).toBeGreaterThan(120);
    expect(onWhite.r).toBeLessThan(135);
  });

  it("ranks luminance the way the eye does", () => {
    expect(relativeLuminance(parseColor("#ffffff"))).toBeCloseTo(1, 5);
    expect(relativeLuminance(parseColor("#000000"))).toBeCloseTo(0, 5);
    // Green carries most of the perceived luminance.
    expect(relativeLuminance(parseColor("#00ff00"))).toBeGreaterThan(
      relativeLuminance(parseColor("#ff0000")),
    );
  });
});
