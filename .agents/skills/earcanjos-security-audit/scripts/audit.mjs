#!/usr/bin/env node
// Security audit (earcanjos-security-audit). Installed from
// earcanjos-development/skills: change it there, not here.
//
// The cheap security step: npm audit behind a severity threshold and an
// allowlist, plus a fix that never breaks semver on its own. npm audit
// reads the lockfile, so the check needs no install and costs seconds.
// Node stdlib only.
//
//   audit.mjs check [--min-severity low|moderate|high|critical]
//                          exit 1 when a vulnerability at or above the
//                          threshold is not allowlisted
//   audit.mjs fix [...]    npm audit fix with the extra args (e.g.
//                          --package-lock-only), then a check and a
//                          suggestion for what remains. --force is refused:
//                          a breaking bump is pinned with overrides, by a
//                          person, not by a script.
//
// Config: .github/security-audit.json, key "audit" (the skill's SKILL.md):
//   { "audit": { "minSeverity": "high", "allow": [
//       { "id": "GHSA-...", "reason": "...", "expires": "2027-06-01" },
//       { "package": "skills", "reason": "...", "expires": "2027-06-01" } ] } }
// An entry matches by advisory id or by package name. The package form
// covers the rows npm reports with no advisory of their own (the
// reach-through rows that print "-" in the Advisory column), which no id
// can match.
// Every key is optional; with no file the threshold is "high" and nothing
// is allowlisted. GITHUB_STEP_SUMMARY, when set, gets the same table.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

export const CONFIG_PATH = ".github/security-audit.json";
export const SEVERITY_ORDER = { info: -1, low: 0, moderate: 1, high: 2, critical: 3 };
export const DEFAULT_CONFIG = {
  audit: { minSeverity: "high", allow: [] },
  sca: { failOn: "critical", version: "", projectId: "" },
};

export function readConfig(file = CONFIG_PATH) {
  const raw = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const config = {
    audit: { ...DEFAULT_CONFIG.audit, ...raw.audit },
    sca: { ...DEFAULT_CONFIG.sca, ...raw.sca },
  };
  if (!(config.audit.minSeverity in SEVERITY_ORDER) || config.audit.minSeverity === "info") {
    throw new Error(`audit.minSeverity must be low, moderate, high or critical, not "${config.audit.minSeverity}"`);
  }
  if (!["critical", "high", "medium", "low"].includes(config.sca.failOn)) {
    throw new Error(`sca.failOn must be critical, high, medium or low, not "${config.sca.failOn}"`);
  }
  return config;
}

function idFromUrl(url) {
  try {
    return basename(new URL(url).pathname);
  } catch {
    return "";
  }
}

// npm audit --json has one entry per package, with "via" mixing advisory
// objects and the names of packages the advisory reaches through. An
// advisory's id is its url basename (a GHSA id or npm's numeric id);
// via.name is the package's own name, not an id. fixAvailable is true for
// an in-range lockfile bump, an object for a change to make, false when
// nothing can be done.
export function vulnerabilities(report) {
  return Object.values(report.vulnerabilities ?? {}).map((v) => ({
    name: v.name,
    severity: v.severity,
    ids: [
      ...new Set(
        (v.via ?? []).flatMap((via) => (typeof via === "string" ? [] : [idFromUrl(via.url ?? "")])).filter(Boolean),
      ),
    ],
    fix:
      v.fixAvailable === true
        ? { inRange: true }
        : v.fixAvailable && v.fixAvailable.name && v.fixAvailable.version
          ? {
              name: v.fixAvailable.name,
              version: v.fixAvailable.version,
              semverMajor: Boolean(v.fixAvailable.isSemVerMajor),
            }
          : null,
  }));
}

// A finding is a vulnerability at or above the threshold. It passes only
// when an allowlist entry covers it — by advisory id or by package name —
// carries a reason, and has not expired. Anything else fails the gate.
export function evaluate(vulns, { minSeverity = "high", allow = [], today = new Date() } = {}) {
  const threshold = SEVERITY_ORDER[minSeverity];
  const findings = [];
  for (const v of vulns) {
    if (SEVERITY_ORDER[v.severity] < threshold) continue;
    const entry = (allow ?? []).find(
      (a) => (a?.id && v.ids.includes(a.id)) || (a?.package && a.package === v.name),
    );
    if (!entry) findings.push({ ...v, status: "fail" });
    else if (!entry.reason) findings.push({ ...v, status: "fail", note: `allow ${entry.id ?? entry.package} has no reason` });
    else if (entry.expires && new Date(entry.expires) < today) findings.push({ ...v, status: "expired", expires: entry.expires });
    else findings.push({ ...v, status: "allowed", reason: entry.reason });
  }
  return { findings, ok: findings.every((f) => f.status === "allowed") };
}

// What a person can do about a finding npm audit fix could not fix.
export function fixLine(f) {
  if (!f.fix) return `${f.name}: no fix upstream - allowlist with a reason and an expiry, or update the direct dependency`;
  if (f.fix.inRange) return `${f.name}: npm audit fix (an in-range lockfile bump)`;
  const breaking = f.fix.semverMajor ? "breaking" : "semver-compatible";
  return f.fix.name === f.name
    ? `"overrides": { "${f.name}": "${f.fix.version}" }  // ${breaking} pin`
    : `bump "${f.fix.name}" to ${f.fix.version}  // ${breaking}`;
}

export function checkFixArgs(args) {
  if (args.includes("--force")) {
    return "--force is refused: it can bump semver-major. Pin the package with an \"overrides\" entry instead, or update the direct dependency.";
  }
  return null;
}

export function table(findings) {
  const rows = findings.map((f) => {
    const fix = f.fix ? fixLine(f) : "none";
    const note = f.status === "allowed" ? ` (allow: ${f.reason})` : f.note ? ` (${f.note})` : f.expires ? ` (allow expired ${f.expires})` : "";
    return `| ${f.status} | ${f.severity} | ${f.name} | ${f.ids.join(", ") || "-"} | ${fix}${note} |`;
  });
  return ["| Status | Severity | Package | Advisory | Fix |", "|---|---|---|---|---|", ...rows].join("\n");
}

function runAuditJson() {
  const res = spawnSync("npm", ["audit", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  try {
    const report = JSON.parse(res.stdout ?? "");
    return "vulnerabilities" in report ? report : { error: report.error ?? "npm audit reported an error" };
  } catch {
    return { error: (res.stderr || res.stdout || res.error?.message || "npm audit produced no output").toString().trim() };
  }
}

function summarize(findings, minSeverity) {
  const failing = findings.filter((f) => f.status !== "allowed").length;
  const head = `npm audit: ${findings.length} at or above ${minSeverity}, ${failing} failing`;
  const out = failing ? `${head}\n\n${table(findings)}` : head;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Security audit\n\n${out}\n`);
  return out;
}

function checkCmd(args) {
  const flag = args.find((a) => a.startsWith("--min-severity="));
  const minSeverity = flag ? flag.slice("--min-severity=".length) : null;
  if (minSeverity && !(minSeverity in SEVERITY_ORDER)) {
    console.error("audit.mjs: --min-severity must be low, moderate, high or critical");
    return 1;
  }
  let config;
  try {
    config = readConfig();
  } catch (err) {
    console.error(`audit.mjs: ${err.message}`);
    return 1;
  }
  const threshold = minSeverity ?? config.audit.minSeverity;
  const report = runAuditJson();
  if (report.error) {
    console.error(`audit.mjs: ${report.error}`);
    return 1;
  }
  const result = evaluate(vulnerabilities(report), { minSeverity: threshold, allow: config.audit.allow });
  console.log(summarize(result.findings, threshold));
  return result.ok ? 0 : 1;
}

function fixCmd(args) {
  const refused = checkFixArgs(args);
  if (refused) {
    console.error(`audit.mjs: ${refused}`);
    return 1;
  }
  let config;
  try {
    config = readConfig();
  } catch (err) {
    console.error(`audit.mjs: ${err.message}`);
    return 1;
  }
  const res = spawnSync("npm", ["audit", "fix", ...args], { stdio: "inherit" });
  if (res.error || res.status === null) {
    console.error(`audit.mjs: npm audit fix could not run: ${res.error?.message ?? "no status"}`);
    return 1;
  }
  const report = runAuditJson();
  if (report.error) {
    console.error(`audit.mjs: ${report.error}`);
    return 1;
  }
  const result = evaluate(vulnerabilities(report), { minSeverity: config.audit.minSeverity, allow: config.audit.allow });
  console.log(summarize(result.findings, config.audit.minSeverity));
  if (!result.ok) {
    console.log("\nLeftovers, for a person to decide:");
    for (const f of result.findings.filter((x) => x.status !== "allowed")) console.log(`  ${fixLine(f)}`);
  }
  return result.ok ? 0 : 1;
}

async function main([command, ...args]) {
  if (command === "check") return checkCmd(args);
  if (command === "fix") return fixCmd(args);
  console.error("usage: audit.mjs check [--min-severity=high] | audit.mjs fix [...npm audit fix args]");
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
