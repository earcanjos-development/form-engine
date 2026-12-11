// node --test: the npm audit step (earcanjos-security-audit).
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFixArgs, evaluate, fixLine, table, vulnerabilities } from "./audit.mjs";

const REPORT = {
  vulnerabilities: {
    "vuln-pkg": {
      name: "vuln-pkg",
      severity: "high",
      via: [{ name: "vuln-pkg", url: "https://github.com/advisories/GHSA-high-1", severity: "high" }, "vuln-pkg"],
      fixAvailable: { name: "vuln-pkg", version: "3.0.0", isSemVerMajor: true },
    },
    "transitive-pkg": {
      name: "transitive-pkg",
      severity: "critical",
      via: [{ name: "transitive-pkg", url: "https://nodesecurity.io/advisories/1001", severity: "critical" }],
      fixAvailable: { name: "direct-parent", version: "2.5.0", isSemVerMajor: false },
    },
    "minor-pkg": {
      name: "minor-pkg",
      severity: "moderate",
      via: [{ name: "minor-pkg", url: "https://github.com/advisories/GHSA-mod-1", severity: "moderate" }],
      fixAvailable: false,
    },
    "allowed-pkg": {
      name: "allowed-pkg",
      severity: "critical",
      via: [{ name: "allowed-pkg", url: "https://github.com/advisories/GHSA-ok-1", severity: "critical" }],
      fixAvailable: false,
    },
    "inrange-pkg": {
      name: "inrange-pkg",
      severity: "high",
      via: [{ name: "inrange-pkg", url: "https://github.com/advisories/GHSA-in-1", severity: "high" }],
      fixAvailable: true,
    },
  },
  metadata: { vulnerabilities: { info: 0, low: 0, moderate: 1, high: 2, critical: 2 } },
};

test("vulnerabilities: ids are the advisory urls only, not via names; fix shapes", () => {
  const vulns = vulnerabilities(REPORT);
  assert.equal(vulns.length, 5);
  const byName = Object.fromEntries(vulns.map((v) => [v.name, v]));
  assert.deepEqual(byName["vuln-pkg"].ids, ["GHSA-high-1"]);
  assert.deepEqual(byName["transitive-pkg"].ids, ["1001"]);
  assert.deepEqual(byName["allowed-pkg"].fix, null);
  assert.deepEqual(byName["vuln-pkg"].fix, { name: "vuln-pkg", version: "3.0.0", semverMajor: true });
  assert.deepEqual(byName["inrange-pkg"].fix, { inRange: true });
});

test("evaluate: threshold high fails high and critical, drops moderate", () => {
  const { findings, ok } = evaluate(vulnerabilities(REPORT), { minSeverity: "high", allow: [] });
  assert.equal(ok, false);
  assert.deepEqual(
    findings.map((f) => `${f.status}:${f.name}`).sort(),
    ["fail:allowed-pkg", "fail:inrange-pkg", "fail:transitive-pkg", "fail:vuln-pkg"],
  );
});

test("evaluate: an allow with a reason covers, without a reason fails, expired fails", () => {
  const vulns = vulnerabilities(REPORT);
  const today = new Date("2026-12-09T00:00:00Z");
  const allowed = evaluate(vulns, {
    minSeverity: "high",
    allow: [{ id: "GHSA-ok-1", reason: "vendored, no fix upstream", expires: "2027-06-01" }],
    today,
  });
  assert.equal(allowed.ok, false); // the other two still fail
  assert.deepEqual(allowed.findings.find((f) => f.name === "allowed-pkg"), {
    name: "allowed-pkg",
    severity: "critical",
    ids: ["GHSA-ok-1"],
    fix: null,
    status: "allowed",
    reason: "vendored, no fix upstream",
  });

  const noReason = evaluate(vulns, { minSeverity: "high", allow: [{ id: "GHSA-ok-1" }], today });
  const entry = noReason.findings.find((f) => f.name === "allowed-pkg");
  assert.equal(entry.status, "fail");
  assert.match(entry.note, /has no reason/);

  const expired = evaluate(vulns, {
    minSeverity: "high",
    allow: [{ id: "GHSA-ok-1", reason: "waiting on upstream", expires: "2026-01-01" }],
    today,
  });
  assert.equal(expired.findings.find((f) => f.name === "allowed-pkg").status, "expired");
});

test("fixLine: an overrides pin for the package itself, a bump for the parent", () => {
  const vulns = Object.fromEntries(vulnerabilities(REPORT).map((v) => [v.name, v]));
  assert.equal(fixLine(vulns["vuln-pkg"]), `"overrides": { "vuln-pkg": "3.0.0" }  // breaking pin`);
  assert.equal(fixLine(vulns["transitive-pkg"]), `bump "direct-parent" to 2.5.0  // semver-compatible`);
  assert.equal(fixLine(vulns["inrange-pkg"]), `inrange-pkg: npm audit fix (an in-range lockfile bump)`);
  assert.match(fixLine(vulns["minor-pkg"]), /no fix upstream/);
});

test("checkFixArgs: --force is refused, anything else passes", () => {
  assert.match(checkFixArgs(["--force"]), /overrides/);
  assert.equal(checkFixArgs(["--package-lock-only"]), null);
});

test("table: one row per finding with its status", () => {
  const { findings } = evaluate(vulnerabilities(REPORT), {
    minSeverity: "critical",
    allow: [{ id: "GHSA-ok-1", reason: "ok" }],
  });
  const out = table(findings);
  assert.match(out, /\| Status \| Severity \| Package \| Advisory \| Fix \|/);
  assert.equal(out.split("\n").length, 4); // header, rule, two critical rows
});

// npm reports reach-through rows with a package name in via and no
// advisory object, so their ids are empty and no id entry can ever cover
// them (the real-world case: the "skills" CLI row for its tar chain).
const REACH_REPORT = {
  vulnerabilities: {
    skills: {
      name: "skills",
      severity: "high",
      via: ["tar"],
      fixAvailable: { name: "skills", version: "1.8.0", isSemVerMajor: true },
    },
    tar: {
      name: "tar",
      severity: "high",
      via: [{ name: "tar", url: "https://github.com/advisories/GHSA-tar-1", severity: "high" }],
      fixAvailable: { name: "skills", version: "1.8.0", isSemVerMajor: true },
    },
  },
};

test("evaluate: a package entry covers a reach-through row no id can match", () => {
  const vulns = vulnerabilities(REACH_REPORT);
  assert.deepEqual(vulns.find((v) => v.name === "skills").ids, []);
  const today = new Date("2026-12-10T00:00:00Z");

  const idOnly = evaluate(vulns, {
    minSeverity: "high",
    allow: [{ id: "GHSA-tar-1", reason: "accepted", expires: "2027-06-01" }],
    today,
  });
  assert.equal(idOnly.findings.find((f) => f.name === "tar").status, "allowed");
  assert.equal(idOnly.findings.find((f) => f.name === "skills").status, "fail");

  const byPackage = evaluate(vulns, {
    minSeverity: "high",
    allow: [{ package: "skills", reason: "dev CLI, no fix upstream", expires: "2027-03-10" }],
    today,
  });
  assert.equal(byPackage.findings.find((f) => f.name === "skills").status, "allowed");
  assert.equal(byPackage.findings.find((f) => f.name === "tar").status, "fail");

  const both = evaluate(vulns, {
    minSeverity: "high",
    allow: [
      { package: "skills", reason: "dev CLI, no fix upstream", expires: "2027-03-10" },
      { id: "GHSA-tar-1", reason: "tar via the same accepted CLI", expires: "2027-03-10" },
    ],
    today,
  });
  assert.equal(both.ok, true);

  const noReason = evaluate(vulns, { minSeverity: "high", allow: [{ package: "skills" }], today });
  assert.equal(noReason.findings.find((f) => f.name === "skills").status, "fail");
  assert.match(noReason.findings.find((f) => f.name === "skills").note, /has no reason/);

  const expired = evaluate(vulns, {
    minSeverity: "high",
    allow: [{ package: "skills", reason: "waiting on upstream", expires: "2026-01-01" }],
    today,
  });
  assert.equal(expired.findings.find((f) => f.name === "skills").status, "expired");
});
