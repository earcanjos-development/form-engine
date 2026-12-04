// Every package in packages/ must be released and published the same way.
// Adding a package means editing four places by hand (release-please-config.json
// packages and linked-versions, .release-please-manifest.json, and the publish
// loop in .github/workflows/release-please.yml). This test fails when one is
// missed, or when the publish loop would publish a package before one of its
// @earcanjos/* dependencies.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));

type Pkg = {
  dir: string;
  name: string;
  version: string;
  deps: string[];
};

const packages: Pkg[] = readdirSync(join(root, "packages"), { withFileTypes: true })
  .filter((e) => e.isDirectory() && existsSync(join(root, "packages", e.name, "package.json")))
  .map((e) => {
    const p = readJson(`packages/${e.name}/package.json`);
    const all = { ...p.dependencies, ...p.peerDependencies, ...p.optionalDependencies };
    return {
      dir: e.name,
      name: p.name,
      version: p.version,
      deps: Object.keys(all).filter((d) => d.startsWith("@earcanjos/")),
    };
  });

const config = readJson("release-please-config.json");
const manifest = readJson(".release-please-manifest.json");
const linked = config.plugins.find((p: { type: string }) => p.type === "linked-versions");

const workflow = readFileSync(join(root, ".github/workflows/release-please.yml"), "utf8");
const loop = workflow.match(/for dir in ([^;]+); do/);
const publishOrder = loop ? loop[1].trim().split(/\s+/) : [];

const dirs = packages.map((p) => p.dir).sort();
const sorted = (xs: Iterable<string>) => [...xs].sort();

describe("release config covers every package", () => {
  it("finds the packages and the publish loop", () => {
    expect(packages.length).toBeGreaterThan(0);
    expect(loop, "no `for dir in ...; do` loop in release-please.yml").not.toBeNull();
  });

  it("release-please-config.json packages", () => {
    const keys = Object.keys(config.packages).map((k) => k.replace(/^packages\//, ""));
    expect(sorted(keys)).toEqual(dirs);
    for (const dir of dirs) {
      expect(config.packages[`packages/${dir}`].component, `component of packages/${dir}`).toBe(dir);
    }
  });

  it("linked-versions components", () => {
    expect(linked, "no linked-versions plugin").toBeDefined();
    expect(sorted(linked.components)).toEqual(dirs);
  });

  it(".release-please-manifest.json", () => {
    const keys = Object.keys(manifest).map((k) => k.replace(/^packages\//, ""));
    expect(sorted(keys)).toEqual(dirs);
  });

  it("the publish loop in release-please.yml", () => {
    expect(sorted(publishOrder)).toEqual(dirs);
    expect(new Set(publishOrder).size, "a package appears twice in the loop").toBe(publishOrder.length);
  });
});

describe("versions stay linked", () => {
  it("every package.json and manifest entry has the same version", () => {
    const versions = new Set([
      ...packages.map((p) => p.version),
      ...Object.values(manifest as Record<string, string>),
    ]);
    expect([...versions]).toHaveLength(1);
  });
});

describe("publish order", () => {
  it("publishes each package after its @earcanjos/* dependencies", () => {
    const dirOf = new Map(packages.map((p) => [p.name, p.dir]));
    const position = new Map(publishOrder.map((d, i) => [d, i]));
    const late: string[] = [];
    for (const pkg of packages) {
      for (const dep of pkg.deps) {
        const depDir = dirOf.get(dep);
        expect(depDir, `${pkg.name} depends on ${dep}, which is not in packages/`).toBeDefined();
        if (position.get(depDir!)! > position.get(pkg.dir)!) late.push(`${depDir} before ${pkg.dir}`);
      }
    }
    expect(late, "move these earlier in the publish loop").toEqual([]);
  });
});
