import { describe, expect, it } from "vitest";
import {
  BUSY_HINT_MAX_ATTEMPTS,
  BUSY_HINT_SAMPLE_BUDGET,
  looksBlackFrame,
  shouldHintBusyCamera,
} from "./camera-health";

// Plain RGBA buffers (length a multiple of 4) stand in for canvas getImageData
// output — jsdom cannot decode or sample real frames, so the decision logic
// is pure.

function rgba(pixels: Array<[number, number, number]>): number[] {
  return pixels.flatMap(([r, g, b]) => [r, g, b, 255]);
}

describe("looksBlackFrame", () => {
  it("passes a healthy frame — varied bright pixels are a picture", () => {
    const pixels = rgba([
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [200, 180, 160],
    ]);
    expect(looksBlackFrame(pixels)).toBe(false);
  });

  it("reads a fully black frame as black", () => {
    const pixels = rgba([
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]);
    expect(looksBlackFrame(pixels)).toBe(true);
  });

  it("reads an all-zero buffer (nothing captured) as black", () => {
    expect(looksBlackFrame(new Uint8ClampedArray(64))).toBe(true);
  });

  it("reads an empty buffer as black", () => {
    expect(looksBlackFrame([])).toBe(true);
  });

  it("tolerates limited-range codec noise around black (BT.601 black ≈ 16)", () => {
    const pixels = rgba([
      [16, 16, 16],
      [18, 15, 17],
      [15, 18, 16],
      [16, 16, 16],
    ]);
    expect(looksBlackFrame(pixels)).toBe(true);
  });

  it("reads a dark-but-visible frame as a picture once any channel passes the tolerance", () => {
    const pixels = rgba([
      [40, 40, 40],
      [35, 35, 35],
      [38, 36, 34],
      [36, 38, 40],
    ]);
    expect(looksBlackFrame(pixels)).toBe(false);
  });
});

describe("shouldHintBusyCamera", () => {
  it("stays silent while the sample budget is still pending", () => {
    // Another attempt could still show a healthy frame — no hint yet.
    expect(shouldHintBusyCamera([true, true, true])).toBe(false);
  });

  it("hints when every sample in the budget is black", () => {
    expect(shouldHintBusyCamera([true, true, true, true])).toBe(true);
  });

  it("hints when more than a budget of black samples have accrued", () => {
    expect(shouldHintBusyCamera([true, true, true, true, true])).toBe(true);
  });

  it("never hints once any sample shows a picture", () => {
    expect(shouldHintBusyCamera([true, true, false, true, true])).toBe(false);
  });

  it("never hints on an empty sample list", () => {
    expect(shouldHintBusyCamera([])).toBe(false);
  });

  it("uses a budget that fits inside the attempt cap", () => {
    // The guard stops sampling once the budget fills; the cap bounds the
    // no-frame-yet retries. Budget must be reachable within the cap.
    expect(BUSY_HINT_SAMPLE_BUDGET).toBeLessThanOrEqual(BUSY_HINT_MAX_ATTEMPTS);
  });
});
