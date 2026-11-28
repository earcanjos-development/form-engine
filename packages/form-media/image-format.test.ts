import { describe, expect, it } from "vitest";
import { mimeMatchesSniff, sniffImageMime } from "./image-format";

const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46];
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00];
const WEBP_HEAD = [
  0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
];

describe("sniffImageMime", () => {
  it("detects JPEG from the FF D8 FF marker", () => {
    expect(sniffImageMime(new Uint8Array(JPEG_HEAD))).toBe("image/jpeg");
  });

  it("detects PNG from the 8-byte signature", () => {
    expect(sniffImageMime(new Uint8Array(PNG_HEAD))).toBe("image/png");
  });

  it("detects WebP from RIFF....WEBP", () => {
    expect(sniffImageMime(new Uint8Array(WEBP_HEAD))).toBe("image/webp");
  });

  it("returns null for bytes that are not a supported image", () => {
    const notImages: number[][] = [
      [],
      [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], // GIF89a
      [0x4d, 0x5a, 0x90, 0x00], // PE executable ("MZ")
      [0x7f, 0x45, 0x4c, 0x46], // ELF
      [0x25, 0x50, 0x44, 0x46], // "%PDF"
      [0x50, 0x4b, 0x03, 0x04], // empty zip
      ...Array.from("hello world", (ch) => [ch.charCodeAt(0)]),
    ];
    for (const bytes of notImages) {
      expect(sniffImageMime(new Uint8Array(bytes)), JSON.stringify(bytes)).toBeNull();
    }
  });

  it("rejects truncated headers", () => {
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8]))).toBeNull(); // JPEG minus one byte
    expect(sniffImageMime(new Uint8Array(PNG_HEAD.slice(0, 7)))).toBeNull();
    expect(sniffImageMime(new Uint8Array(WEBP_HEAD.slice(0, 11)))).toBeNull();
  });

  it("does not mistake other RIFF containers for WebP", () => {
    const wav = [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45];
    expect(sniffImageMime(new Uint8Array(wav))).toBeNull();
  });

  it("sniffs only the header, so a huge payload costs nothing extra", () => {
    const tail = new Uint8Array(1000);
    const head = new Uint8Array(JPEG_HEAD);
    const combined = new Uint8Array(head.length + tail.length);
    combined.set(head, 0);
    combined.set(tail, head.length);
    expect(sniffImageMime(combined)).toBe("image/jpeg");
  });
});

describe("mimeMatchesSniff", () => {
  it("accepts a declaration that agrees with the bytes", () => {
    expect(mimeMatchesSniff("image/jpeg", "image/jpeg")).toBe(true);
    expect(mimeMatchesSniff("image/png", "image/png")).toBe(true);
    expect(mimeMatchesSniff("image/webp", "image/webp")).toBe(true);
  });

  it("rejects a mismatched declared type", () => {
    expect(mimeMatchesSniff("image/png", "image/jpeg")).toBe(false);
    expect(mimeMatchesSniff("image/jpeg", "image/png")).toBe(false);
    expect(mimeMatchesSniff("image/webp", "image/jpeg")).toBe(false);
  });

  it("treats a silent declaration as a jpeg claim (the caller decides admission)", () => {
    expect(mimeMatchesSniff("", "image/jpeg")).toBe(true);
    expect(mimeMatchesSniff("", "image/png")).toBe(false);
  });

  it("treats a generic declaration as a jpeg claim", () => {
    expect(mimeMatchesSniff("application/octet-stream", "image/jpeg")).toBe(true);
    expect(mimeMatchesSniff("application/octet-stream", "image/png")).toBe(false);
  });

  it("maps an unknown declared image family onto the jpeg claim", () => {
    expect(mimeMatchesSniff("image/gif", "image/jpeg")).toBe(true);
    expect(mimeMatchesSniff("image/gif", "image/png")).toBe(false);
  });
});
