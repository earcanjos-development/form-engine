import { describe, expect, it } from "vitest";
import { toManifest, toPwaOptions, type Brand } from "./pwa.js";

const brand: Brand = {
  id: "test",
  name: "Test Imobiliaria",
  shortName: "Test",
  description: "The fixture brand for the pwa package tests.",
  glyph: "T",
  colors: { brand: "#102a43", bg: "#ffffff" },
  colorsDark: { brand: "#8cb4ff", bg: "#0b1021" },
  shape: { radius: "8px" },
  typography: { fontSans: "system-ui" },
};

describe("toManifest", () => {
  it("maps the brand fields onto the manifest contract", () => {
    const manifest = toManifest(brand);
    expect(manifest.name).toBe(brand.name);
    expect(manifest.short_name).toBe(brand.shortName);
    expect(manifest.description).toBe(brand.description);
    expect(manifest.theme_color).toBe("#102a43");
    expect(manifest.background_color).toBe("#ffffff");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
  });

  it("ships the three PWA icons, one of them maskable", () => {
    const icons = toManifest(brand).icons;
    expect(icons).toHaveLength(3);
    expect(icons.filter((icon) => icon.purpose === "any")).toHaveLength(2);
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });
});

describe("toPwaOptions", () => {
  it("waits for the user before applying an update", () => {
    expect(toPwaOptions(brand).registerType).toBe("prompt");
  });

  it("carries the brand's manifest", () => {
    expect(toPwaOptions(brand).manifest).toEqual(toManifest(brand));
  });

  it("serves the app shell for offline navigations", () => {
    expect(toPwaOptions(brand).workbox.navigateFallback).toBe("index.html");
  });

  it("precaches the shell, assets and data files", () => {
    const patterns = toPwaOptions(brand).workbox.globPatterns;
    expect(patterns.some((pattern) => pattern.includes("html"))).toBe(true);
    expect(patterns.some((pattern) => pattern.includes("json"))).toBe(true);
  });

  it("never precaches node_modules, plus the caller's own exclusions", () => {
    const ignores = toPwaOptions(brand, { globIgnores: ["404.html"] }).workbox.globIgnores;
    expect(ignores).toContain("**/node_modules/**/*");
    expect(ignores).toContain("404.html");
    expect(toPwaOptions(brand).workbox.globIgnores).toEqual(["**/node_modules/**/*"]);
  });
});
