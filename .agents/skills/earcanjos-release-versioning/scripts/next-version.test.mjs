// node --test: next version for a manual release (earcanjos-release-versioning).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { bump, currentVersion } from "./next-version.mjs";

test("bump: patch, minor and major reset the lower parts", () => {
  assert.equal(bump("0.7.3", "patch"), "0.7.4");
  assert.equal(bump("0.7.3", "minor"), "0.8.0");
  assert.equal(bump("0.7.3", "major"), "1.0.0", "a pressed major button means 1.0.0, even before 1.0");
  assert.equal(bump("1.9.9", "minor"), "1.10.0");
});

test("bump: an explicit version passes through, nonsense fails", () => {
  assert.equal(bump("0.7.3", "2.0.0"), "2.0.0");
  assert.throws(() => bump("0.7.3", "huge"), /patch, minor, major/);
  assert.throws(() => bump("v0.7", "patch"), /not x.y.z/);
});

test("currentVersion: root entry, the only entry, or a named path", () => {
  assert.equal(currentVersion({ ".": "1.0.1" }), "1.0.1");
  assert.equal(currentVersion({ web: "2.0.0" }), "2.0.0");
  assert.equal(currentVersion({ web: "2.0.0", api: "1.0.0" }, "api"), "1.0.0");
  assert.throws(() => currentVersion({ web: "2.0.0", api: "1.0.0" }), /no "\." entry/);
});

test("cli: reads the manifest file", () => {
  const dir = mkdtempSync(join(tmpdir(), "next-version-"));
  const file = join(dir, "m.json");
  writeFileSync(file, '{".": "1.0.1"}');
  const script = join(dirname(fileURLToPath(import.meta.url)), "next-version.mjs");
  assert.equal(execFileSync("node", [script, "minor", file], { encoding: "utf8" }).trim(), "1.1.0");
});
