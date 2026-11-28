import { describe, expect, it } from "vitest";
import {
  brandHash,
  canonicalJson,
  releaseHash,
  sha256Hex,
  shortHash,
  surveySetHash,
  verifySha256,
} from "./build-identity";

// Identity at four granularities off one tree: a file (H1), a survey set, a
// brand and a release (H2). Pure over their inputs, WebCrypto underneath, so
// the same code runs at build time in Node and at load time in the browser.

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("sha256Hex", () => {
  it("matches the standard test vectors", async () => {
    expect(await sha256Hex("")).toBe(EMPTY_SHA256);
    expect(await sha256Hex("abc")).toBe(ABC_SHA256);
  });

  it("hashes bytes and the equivalent UTF-8 string identically", async () => {
    expect(await sha256Hex(new TextEncoder().encode("Imóvel"))).toBe(await sha256Hex("Imóvel"));
  });
});

describe("verifySha256", () => {
  it("accepts matching bytes, case-insensitively", async () => {
    expect(await verifySha256(new TextEncoder().encode("abc"), ABC_SHA256.toUpperCase())).toBe(
      true,
    );
  });

  it("refuses a single changed byte", async () => {
    expect(await verifySha256(new TextEncoder().encode("abd"), ABC_SHA256)).toBe(false);
  });
});

describe("shortHash", () => {
  it("takes a prefix, 8 by default", () => {
    expect(shortHash(ABC_SHA256)).toBe("ba7816bf");
    expect(shortHash(ABC_SHA256, 12)).toBe("ba7816bf8f01");
  });
});

describe("canonicalJson", () => {
  it("does not depend on key order, at any depth", () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(
      canonicalJson({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }),
    );
  });

  it("keeps array order — order in an array is meaning", () => {
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });
});

describe("surveySetHash", () => {
  const entries = [
    { file: "a.en.json", sha256: "11" },
    { file: "b.en.json", sha256: "22" },
  ];

  it("does not depend on catalog order", async () => {
    expect(await surveySetHash(entries)).toBe(await surveySetHash([...entries].reverse()));
  });

  it("changes when any one file changes", async () => {
    const changed = [entries[0], { ...entries[1], sha256: "23" }];
    expect(await surveySetHash(changed)).not.toBe(await surveySetHash(entries));
  });

  it("changes when a file is renamed, even with the same bytes", async () => {
    const renamed = [entries[0], { ...entries[1], file: "c.en.json" }];
    expect(await surveySetHash(renamed)).not.toBe(await surveySetHash(entries));
  });

  it("refuses an entry with no digest rather than hashing a hole", async () => {
    await expect(surveySetHash([{ file: "x.json", sha256: "" }])).rejects.toThrow(/x\.json/);
  });
});

describe("brandHash and releaseHash", () => {
  const brand = { id: "acme", colors: { brand: "#c6613f" } };

  it("brand identity covers the brand file and its survey set", async () => {
    const base = await brandHash(brand, "set-1");
    expect(await brandHash({ colors: { brand: "#c6613f" }, id: "acme" }, "set-1")).toBe(base);
    expect(await brandHash({ ...brand, colors: { brand: "#000000" } }, "set-1")).not.toBe(base);
    expect(await brandHash(brand, "set-2")).not.toBe(base);
  });

  // Build date is deployment information, not identity: a no-change rebuild
  // must name the same release. There is no date parameter to pass.
  it("release identity is code + brand, and nothing else", async () => {
    const release = await releaseHash("code-1", "brand-1");
    expect(await releaseHash("code-1", "brand-1")).toBe(release);
    expect(await releaseHash("code-2", "brand-1")).not.toBe(release);
    expect(await releaseHash("code-1", "brand-2")).not.toBe(release);
    expect(releaseHash.length).toBe(2);
  });

  it("the separator makes field boundaries unambiguous", async () => {
    expect(await releaseHash("ab", "c")).not.toBe(await releaseHash("a", "bc"));
  });
});
