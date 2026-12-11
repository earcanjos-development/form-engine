#!/usr/bin/env node
// Security audit setup (earcanjos-security-audit). Installed from
// earcanjos-development/skills: change it there, not here.
//
// Wires a repo up with the optional security workflow. Two files, both
// written whole, never merged into anything: .github/workflows/security.yml
// from this skill's template (a hand edit shows up in check), and
// .github/security-audit.json when the repo has none (an existing config is
// kept as-is: it holds the repo's threshold, allowlist and CLI pin). Node
// stdlib only.
//
//   audit-setup.mjs plan [--dir <repo>]    what would change, file by file
//   audit-setup.mjs apply [--dir <repo>]   write the missing files
//   audit-setup.mjs check [--dir <repo>]   exit 1 when a file is missing or
//                                          the workflow drifted from the
//                                          template
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WORKFLOW_PATH = ".github/workflows/security.yml";
export const CONFIG_PATH = ".github/security-audit.json";

const templateDir = fileURLToPath(new URL("../templates", import.meta.url));
const workflowTemplate = () => readFileSync(join(templateDir, "workflows/security.yml"), "utf8");
const configTemplate = () => readFileSync(join(templateDir, "security-audit.json"), "utf8");
// The repo that ships this skill (earcanjos-development/skills) self-hosts it:
// its workflow runs the scripts from its own tree instead of an install.
const INSTALLED_SCRIPTS = "SCRIPTS: .agents/skills/earcanjos-security-audit/scripts";
const SELF_HOSTED_SCRIPTS = "SCRIPTS: skills/engineering/security-audit/scripts";
const selfHostedTemplate = () => workflowTemplate().replace(INSTALLED_SCRIPTS, SELF_HOSTED_SCRIPTS);
const isSelfHosted = (dir) => existsSync(join(dir, "skills/engineering/security-audit/scripts/audit.mjs"));
// Mode-exclusive: a repo accepts exactly one variant - the scripts' source
// path when it ships the skill, the install path when it consumes it.
const workflowMatches = (dir, content) =>
  isSelfHosted(dir) ? content === selfHostedTemplate() : content === workflowTemplate();

export function plan(dir) {
  const rows = [];
  const workflow = join(dir, WORKFLOW_PATH);
  rows.push({
    path: WORKFLOW_PATH,
    state: !existsSync(workflow)
      ? "write"
      : workflowMatches(dir, readFileSync(workflow, "utf8"))
        ? "keep"
        : "drift",
  });
  const config = join(dir, CONFIG_PATH);
  rows.push({ path: CONFIG_PATH, state: existsSync(config) ? "keep" : "write" });
  return rows;
}

export function applyFiles(dir) {
  const done = [];
  for (const row of plan(dir)) {
    if (row.state === "keep") continue;
    if (row.state === "drift") {
      done.push(`${row.path}: differs from the template, kept as-is (delete it and re-run apply to replace)`);
      continue;
    }
    const target = join(dir, row.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(
      target,
      row.path === WORKFLOW_PATH ? (isSelfHosted(dir) ? selfHostedTemplate() : workflowTemplate()) : configTemplate(),
    );
    done.push(`${row.path}: written`);
  }
  return done;
}

export function checkFiles(dir) {
  const problems = plan(dir)
    .filter((row) => row.state !== "keep")
    .map((row) => (row.state === "write" ? `${row.path}: missing (run audit-setup.mjs apply)` : `${row.path}: drifted from the template (a hand edit; delete it and re-run apply)`));
  if (
    !existsSync(join(dir, ".agents/skills/earcanjos-security-audit/scripts/audit.mjs")) &&
    !isSelfHosted(dir)
  ) {
    problems.push("the skill is not installed: npm run skills:add -- earcanjos-development/skills --skill security-audit --rename earcanjos-security-audit -y");
  }
  return problems;
}

async function main(args) {
  const flag = args.findIndex((a) => a === "--dir");
  const dir = flag >= 0 ? args[flag + 1] : ".";
  const [command] = args;
  if (command === "plan") {
    for (const row of plan(dir)) console.log(`${row.state.padEnd(5)} ${row.path}`);
    return 0;
  }
  if (command === "apply") {
    for (const line of applyFiles(dir)) console.log(line);
    return 0;
  }
  if (command === "check") {
    const problems = checkFiles(dir);
    for (const problem of problems) console.error(`audit-setup.mjs: ${problem}`);
    console.log(problems.length ? `${problems.length} problem(s)` : "matches the template");
    return problems.length ? 1 : 0;
  }
  console.error("usage: audit-setup.mjs plan|apply|check [--dir <repo>]");
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
