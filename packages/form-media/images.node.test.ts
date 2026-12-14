// @vitest-environment node
import { describe, it, expect } from "vitest";
import { decodeImageDimensions } from "./images";

describe("decodeImageDimensions in Node", () => {
  it("returns the 4:3 fallback when the Image global is missing", async () => {
    expect(typeof URL.createObjectURL).toBe("function");
    expect(typeof Image).toBe("undefined");

    await expect(decodeImageDimensions("data:image/jpeg;base64,")).resolves.toEqual({
      width: 4,
      height: 3,
    });
  });
});
