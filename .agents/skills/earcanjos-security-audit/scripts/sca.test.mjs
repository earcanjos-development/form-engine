// node --test: the Safeguard SCA step (earcanjos-security-audit).
import assert from "node:assert/strict";
import { test } from "node:test";
import { installDir, installEnv, keyError, scanArgs } from "./sca.mjs";
import { readConfig } from "./audit.mjs";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("scanArgs: local scan, wait, fail-on, project only when set", () => {
  assert.deepEqual(scanArgs({ failOn: "critical" }), [
    "ci",
    "scan",
    "--local",
    "--wait",
    "--fail-on=critical",
  ]);
  assert.deepEqual(scanArgs({ failOn: "high", projectId: "proj-7" }), [
    "ci",
    "scan",
    "--local",
    "--wait",
    "--fail-on=high",
    "--project-id",
    "proj-7",
  ]);
});

test("installEnv: install dir and optional version pin", () => {
  const env = installEnv({ installDir: "/tmp/sb", version: "1.2.3" });
  assert.equal(env.SAFEGUARD_INSTALL_DIR, "/tmp/sb");
  assert.equal(env.SAFEGUARD_VERSION, "1.2.3");
  assert.equal(installEnv({ installDir: "/tmp/sb" }).SAFEGUARD_VERSION, undefined);
});

test("installDir: the runner temp when set, the system temp locally", () => {
  assert.equal(installDir({ RUNNER_TEMP: "/home/runner/work/_temp" }), "/home/runner/work/_temp/safeguard-bin");
  assert.match(installDir({}), /safeguard-bin$/);
});

test("keyError: the missing-key message tells both CI and local routes", () => {
  assert.equal(keyError({ SAFEGUARD_API_KEY: "k" }), null);
  const message = keyError({});
  assert.match(message, /SAFEGUARD_API_KEY/);
  assert.match(message, /repo secret/);
  assert.match(message, /safeguard login/);
});

test("readConfig: defaults, merge and validation", () => {
  const dir = mkdtempSync(join(tmpdir(), "sca-config-"));
  const file = join(dir, "security-audit.json");
  assert.deepEqual(readConfig(file), {
    audit: { minSeverity: "high", allow: [] },
    sca: { failOn: "critical", version: "", projectId: "" },
  });
  writeFileSync(file, JSON.stringify({ audit: { minSeverity: "moderate" }, sca: { failOn: "high", version: "1.0.0" } }));
  assert.deepEqual(readConfig(file), {
    audit: { minSeverity: "moderate", allow: [] },
    sca: { failOn: "high", version: "1.0.0", projectId: "" },
  });
  writeFileSync(file, JSON.stringify({ audit: { minSeverity: "urgent" } }));
  assert.throws(() => readConfig(file), /audit.minSeverity/);
  writeFileSync(file, JSON.stringify({ sca: { failOn: "severe" } }));
  assert.throws(() => readConfig(file), /sca.failOn/);
});
