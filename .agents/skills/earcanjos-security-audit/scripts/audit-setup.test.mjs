// node --test: the security workflow setup (earcanjos-security-audit).
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { applyFiles, checkFiles, CONFIG_PATH, plan, WORKFLOW_PATH } from "./audit-setup.mjs";

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "security-audit-repo-"));
  return { dir, workflow: join(dir, WORKFLOW_PATH), config: join(dir, CONFIG_PATH) };
}

function withSkillInstalled(dir) {
  mkdirSync(join(dir, ".agents/skills/earcanjos-security-audit/scripts"), { recursive: true });
  writeFileSync(join(dir, ".agents/skills/earcanjos-security-audit/scripts/audit.mjs"), "// installed\n");
}

test("plan and apply: write both files once, keep an existing config", () => {
  const { dir, workflow, config } = repo();
  try {
    assert.deepEqual(plan(dir).map((r) => `${r.state}:${r.path}`), [`write:${WORKFLOW_PATH}`, `write:${CONFIG_PATH}`]);
    assert.equal(applyFiles(dir).length, 2);
    assert.match(readFileSync(workflow, "utf8"), /name: Security/);
    assert.deepEqual(plan(dir).map((r) => r.state), ["keep", "keep"]);
    assert.equal(applyFiles(dir).length, 0);

    writeFileSync(config, JSON.stringify({ audit: { minSeverity: "critical" } }));
    applyFiles(dir);
    assert.equal(JSON.parse(readFileSync(config, "utf8")).audit.minSeverity, "critical");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check: passes when everything matches, fails on drift, never replaces a hand edit", () => {
  const { dir, workflow } = repo();
  try {
    withSkillInstalled(dir);
    applyFiles(dir);
    assert.deepEqual(checkFiles(dir), []);

    writeFileSync(workflow, "name: HandEdited\n");
    assert.match(checkFiles(dir).join("\n"), /drifted/);
    applyFiles(dir);
    assert.match(readFileSync(workflow, "utf8"), /HandEdited/);

    rmSync(workflow);
    assert.match(checkFiles(dir).join("\n"), /missing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check: the skill must be installed, or it says how", () => {
  const { dir } = repo();
  try {
    applyFiles(dir);
    const problems = checkFiles(dir);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /skills:add/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
