import { describe, it, expect, beforeEach, vi } from "vitest";
import { captureImage, validateImage, compressImage, decodeImageDimensions } from "./images";
import { ImageAttachment } from "@earcanjos/form-types";

describe("Task #5: Image Capture", () => {
  let mockCanvas: HTMLCanvasElement;

  beforeEach(() => {
    // Create mock canvas for testing
    mockCanvas = document.createElement("canvas");
    mockCanvas.width = 100;
    mockCanvas.height = 100;
  });

  describe("captureImage", () => {
    it("should capture and convert image to base64", async () => {
      const file = new File(["test image data"], "test.jpg", { type: "image/jpeg" });
      const result = await captureImage(file);

      expect(result).toHaveProperty("base64");
      expect(result).toHaveProperty("mimeType");
      expect(result).toHaveProperty("size");
      expect(result.mimeType).toBe("image/jpeg");
    });

    it("should include metadata", async () => {
      const file = new File(["test"], "test.png", { type: "image/png" });
      const result = await captureImage(file);

      expect(result.size).toBe(4); // File size in bytes
      expect(result.base64).toMatch(/^data:image\/png;base64,/);
    });

    it("should handle different image formats", async () => {
      const jpegFile = new File([], "test.jpg", { type: "image/jpeg" });
      const pngFile = new File([], "test.png", { type: "image/png" });

      const jpeg = await captureImage(jpegFile);
      const png = await captureImage(pngFile);

      expect(jpeg.mimeType).toBe("image/jpeg");
      expect(png.mimeType).toBe("image/png");
    });
  });

  describe("validateImage", () => {
    it("should accept valid image files", () => {
      const file = new File([], "test.jpg", { type: "image/jpeg" });
      expect(() => validateImage(file)).not.toThrow();
    });

    it("should reject files over 5MB", () => {
      const largeData = new Uint8Array(6 * 1024 * 1024); // 6MB
      const file = new File([largeData], "large.jpg", { type: "image/jpeg" });

      expect(() => validateImage(file)).toThrow("File too large");
    });

    it("should reject non-image files", () => {
      const file = new File([], "test.txt", { type: "text/plain" });
      expect(() => validateImage(file)).toThrow("Invalid file type");
    });

    it("should accept PNG and JPEG", () => {
      const png = new File([], "test.png", { type: "image/png" });
      const jpeg = new File([], "test.jpg", { type: "image/jpeg" });

      expect(() => validateImage(png)).not.toThrow();
      expect(() => validateImage(jpeg)).not.toThrow();
    });
  });

  describe("compressImage", () => {
    it("should compress image to base64", async () => {
      const file = new File(["test image"], "test.jpg", { type: "image/jpeg" });
      const compressed = await compressImage(file, 0.8);

      expect(compressed).toMatch(/^data:image\/jpeg;base64,/);
    });

    it("should respect quality parameter", async () => {
      const file = new File(["x".repeat(1000)], "test.jpg", { type: "image/jpeg" });

      const highQuality = await compressImage(file, 0.9);
      const lowQuality = await compressImage(file, 0.5);

      // Lower quality = smaller base64
      expect(lowQuality.length).toBeLessThanOrEqual(highQuality.length);
    });
  });

  describe("ImageAttachment", () => {
    it("should create valid ImageAttachment", async () => {
      const file = new File(["test"], "test.jpg", { type: "image/jpeg" });
      const attachment = await captureImage(file);

      const imageAttachment: ImageAttachment = {
        id: "img-1",
        questionId: "q20",
        base64: attachment.base64,
        mimeType: attachment.mimeType,
        timestamp: new Date(),
        size: attachment.size,
      };

      expect(imageAttachment.id).toBeDefined();
      expect(imageAttachment.base64).toBeTruthy();
    });
  });
});

describe("decodeImageDimensions", () => {
  it("returns 4:3 fallback for invalid data URL", async () => {
    const result = await decodeImageDimensions("not-a-data-url");
    expect(result).toEqual({ width: 4, height: 3 });
  });

  it("returns 4:3 fallback for malformed base64", async () => {
    const result = await decodeImageDimensions("data:image/jpeg;base64,!!!invalid!!!");
    expect(result).toEqual({ width: 4, height: 3 });
  });

  // jsdom ships no image decoder: no load or error event ever fires on its
  // own (on vitest <= 3 the error event happened to fire; on 5 nothing
  // does, and the promise would hang). Each test drives the branch it
  // means to cover through a stubbed Image.
  const fakeImage = (behavior: "decode" | "error", width = 1, height = 1) =>
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_url: string) {
        queueMicrotask(() => {
          if (behavior === "decode") {
            this.naturalWidth = width;
            this.naturalHeight = height;
            this.onload?.();
          } else {
            this.onerror?.();
          }
        });
      }
    };

  it("returns 4:3 fallback for empty data URL via the error path", async () => {
    vi.stubGlobal("Image", fakeImage("error"));
    try {
      const result = await decodeImageDimensions("data:image/jpeg;base64,");
      expect(result).toEqual({ width: 4, height: 3 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("accepts a valid image data URL through the load path", async () => {
    vi.stubGlobal("Image", fakeImage("decode", 2, 3));
    try {
      const tinyPng =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      const result = await decodeImageDimensions(tinyPng);
      expect(result).toEqual({ width: 2, height: 3 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns the decoded dimensions for a minimal 1x1 PNG", async () => {
    vi.stubGlobal("Image", fakeImage("decode", 1, 1));
    try {
      const png1x1 =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQABNjN9GQAAAABJRU5ErkJggg==";
      const result = await decodeImageDimensions(png1x1);
      expect(result).toEqual({ width: 1, height: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
