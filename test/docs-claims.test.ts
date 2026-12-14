// The state line in HANDOFF.md is the cold-start contract; this test fails
// when its version, package count or test-file count drifts from the tree.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const readJson = <T>(path: string): T => JSON.parse(read(path)) as T;

function countMatching(dir: string, match: (name: string) => boolean): number {
  const full = join(root, dir);
  if (!existsSync(full)) return 0;
  return readdirSync(full, { withFileTypes: true }).reduce((count, entry) => {
    if (entry.isDirectory()) return count + countMatching(`${dir}/${entry.name}`, match);
    return count + (match(entry.name) ? 1 : 0);
  }, 0);
}

const packageDirs = readdirSync(join(root, "packages"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(root, "packages", entry.name, "package.json")))
  .map((entry) => entry.name)
  .sort();
const packages = packageDirs.map((dir) =>
  readJson<{ name: string; version: string }>(`packages/${dir}/package.json`),
);
const manifest = readJson<Record<string, string>>(".release-please-manifest.json");
const testFileCount =
  countMatching("packages", (name) => name.endsWith(".test.ts")) +
  countMatching("test", (name) => name.endsWith(".test.ts"));

const handoff = read("HANDOFF.md");
const state = /\*\*(\d+) tests\*\*\s+in (\d+) test files/.exec(handoff);
const packagesClaim = /all\s+(\d+)\s+`@earcanjos\/\*`\s+packages published at \*\*(\d+\.\d+\.\d+)\*\*/.exec(
  handoff,
);

describe("README lists every package", () => {
  it("names each workspace package", () => {
    const readme = read("README.md");
    for (const pkg of packages) expect(readme).toContain(pkg.name);
  });
});

describe("HANDOFF state line matches the tree", () => {
  it("keeps every package and the manifest on one version", () => {
    const versions = new Set([...packages.map((p) => p.version), ...Object.values(manifest)]);
    expect(versions.size).toBe(1);
  });

  it("states the package count and family version the tree ships", () => {
    expect(packagesClaim, "HANDOFF.md state line must carry the package count and version").not.toBeNull();
    expect(Number(packagesClaim![1])).toBe(packages.length);
    expect(packagesClaim![2]).toBe(packages[0]!.version);
  });

  it("states the number of test files in the suite", () => {
    expect(state, "HANDOFF.md state line must carry the test count and test-file count").not.toBeNull();
    expect(Number(state![2])).toBe(testFileCount);
  });

  it("carries a positive executed test count", () => {
    expect(state, "HANDOFF.md state line must carry the test count").not.toBeNull();
    expect(Number(state![1])).toBeGreaterThan(0);
  });
});
