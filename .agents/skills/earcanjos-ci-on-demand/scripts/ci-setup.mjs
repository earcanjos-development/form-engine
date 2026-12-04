#!/usr/bin/env node
// CI on demand (earcanjos-ci-on-demand): set a repo up for a budget from the
// skill's templates, and check it stays that way. Installed from
// earcanjos-development/skills: change it there, not here. Node stdlib only.
//
//   detect [owner/repo]          suggest a budget from GitHub (needs the gh CLI)
//   plan [--budget b]            what apply would do, file by file
//   apply [--budget b] [--force] [--gates "cmd"]
//                                write the config's budget and the budget's
//                                files; --force also replaces managed files
//                                that differ and deletes workflows the budget
//                                does not use
//   check                        exit 1 when a file is missing, unwanted, or a
//                                managed one differs from the budget's template
//
// Every command takes --dir <repo> (default: the current folder). The budget
// defaults to the one in .github/ci-on-demand.json, else "private".
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BUDGETS, CONFIG_PATH } from "./ci-kind.mjs";

export const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");

// What each budget wires. `from` maps a budget to its template; null means
// the budget must not have the file. `managed` files must match the template
// (check); the others are written once and then belong to the repo
// (checks.yml holds the stack's setup steps, pr-title.yml its types).
const FULL_CI = "workflows/ci.yml";
const MINIMAL_CI = "workflows/ci-minimal.yml";
const PR_TITLE = "workflows/pr-title.yml";
export const FILES = [
  {
    to: ".github/workflows/ci.yml",
    from: { public: FULL_CI, private: FULL_CI, "private:free": null, "private:minimal": MINIMAL_CI, "private:medium": MINIMAL_CI },
    managed: true,
  },
  {
    to: ".github/workflows/pr-title.yml",
    from: { public: PR_TITLE, private: PR_TITLE, "private:free": null, "private:minimal": null, "private:medium": PR_TITLE },
    managed: false,
  },
  { to: ".github/workflows/checks.yml", from: "workflows/checks.yml", managed: false },
  { to: ".githooks/pre-push", from: "githooks/pre-push", managed: true, executable: true },
];

// What a budget means beyond the CI modes, printed by plan and detect.
const NO_PROTECTION = "private repo on a plan without branch protection (GitHub Free); local pre-push gates enforce, Release Please on merge (about 1 min), Actions spending limit $0";
export const BUDGET_NOTES = {
  public: "public repo: Actions minutes are free; release and infra PRs always run CI. Require `ci-result`.",
  private: "private repo on a plan with branch protection: require the `ci-result` check only.",
  "private:free": `${NO_PROTECTION}. No PR workflow: 0 min per PR; PR titles checked locally (ci-kind.mjs title); checks by hand only.`,
  "private:minimal": `${NO_PROTECTION}. About 1 min per code PR push (classify); checks on the \`ci\` label; PR titles checked locally.`,
  "private:medium": `${NO_PROTECTION}. About 2 min per code PR push (classify, PR title); release PRs always run the checks.`,
};

export function templateFor(file, budget) {
  return typeof file.from === "string" ? file.from : file.from[budget];
}

function read(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

export function readRawConfig(dir) {
  const text = read(join(dir, CONFIG_PATH));
  return text ? JSON.parse(text) : null;
}

export function pickBudget(dir, asked) {
  const budget = asked ?? readRawConfig(dir)?.budget ?? "private";
  if (!BUDGETS[budget]) throw new Error(`budget must be one of ${Object.keys(BUDGETS).join(", ")}, got "${budget}"`);
  return budget;
}

// The config with the budget set and every other key kept. A new config
// starts from the template; its example gates are replaced, since a wrong
// gates command fails every push.
export function nextConfig(current, budget, gates) {
  const base = current ?? { ...JSON.parse(readFileSync(join(TEMPLATES, "ci-on-demand.json"), "utf8")), gates: "" };
  const next = { ...base, budget };
  if (gates !== undefined) next.gates = gates;
  return next;
}

// One entry per file: missing | same | differs | kept (repo-owned and
// present) | unwanted (the budget does not use it) | absent (and should be).
export function planFiles(dir, budget) {
  return FILES.map((file) => {
    const template = templateFor(file, budget);
    const have = read(join(dir, file.to));
    if (template === null) return { ...file, want: null, state: have === null ? "absent" : "unwanted" };
    const want = readFileSync(join(TEMPLATES, template), "utf8");
    let state;
    if (have === null) state = "missing";
    else if (!file.managed) state = "kept";
    else state = have === want ? "same" : "differs";
    return { ...file, want, state };
  });
}

export function plan(dir, { budget: asked, gates } = {}) {
  const budget = pickBudget(dir, asked);
  const current = readRawConfig(dir);
  const config = nextConfig(current, budget, gates);
  const configState = current === null ? "missing" : JSON.stringify(current) === JSON.stringify(config) ? "same" : "differs";
  return { budget, config, configState, files: planFiles(dir, budget) };
}

export function apply(dir, options = {}) {
  const p = plan(dir, options);
  const done = [];
  if (p.configState !== "same") {
    mkdirSync(join(dir, dirname(CONFIG_PATH)), { recursive: true });
    writeFileSync(join(dir, CONFIG_PATH), `${JSON.stringify(p.config, null, 2)}\n`);
    done.push(`wrote ${CONFIG_PATH} (budget ${p.budget})`);
  }
  for (const f of p.files) {
    if (f.state === "unwanted") {
      if (options.force) {
        rmSync(join(dir, f.to));
        done.push(`deleted ${f.to}: budget ${p.budget} does not use it`);
      } else done.push(`left ${f.to}: budget ${p.budget} does not use it (--force deletes it)`);
      continue;
    }
    const write = f.state === "missing" || (f.state === "differs" && options.force);
    if (!write) {
      if (f.state === "differs") done.push(`left ${f.to}: differs from the template (--force replaces it)`);
      continue;
    }
    const target = join(dir, f.to);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, f.want);
    if (f.executable) chmodSync(target, 0o755);
    done.push(`wrote ${f.to}`);
  }
  if (existsSync(join(dir, ".git"))) {
    spawnSync("git", ["-C", dir, "config", "core.hooksPath", ".githooks"]);
    done.push("set git config core.hooksPath .githooks (this clone)");
  }
  if (!p.config.gates) done.push(`note: "gates" is empty in ${CONFIG_PATH}; set the repo's one CI command`);
  return { ...p, done };
}

export function check(dir) {
  const budget = pickBudget(dir);
  const problems = planFiles(dir, budget)
    .filter((f) => ["missing", "differs", "unwanted"].includes(f.state))
    .map((f) => `${f.to}: ${f.state} (budget ${budget}${f.want === null ? "" : `, template ${templateFor(f, budget)}`})`);
  return { budget, problems };
}

// --- detect: which budget fits a GitHub repo --------------------------------

// api(path) -> { status, body }. The GitHub answers decide: public repo ->
// public; private and the protection endpoint answers 403 (plan has no
// protection) -> one of the private:* tiers (default private:minimal; the
// caller may name the tier); otherwise private.
export function detectBudget(repo, api, tier = "private:minimal") {
  const info = api(`repos/${repo}`);
  if (info.status !== 200) throw new Error(`repos/${repo}: HTTP ${info.status}`);
  if (!info.body.private) return { budget: "public", reason: "the repo is public" };
  const prot = api(`repos/${repo}/branches/${info.body.default_branch}/protection`);
  if (prot.status === 403) return { budget: tier, reason: "private, and GitHub refuses branch protection on this plan (403); private:free, private:minimal and private:medium all fit" };
  return { budget: "private", reason: `private, branch protection available (HTTP ${prot.status})` };
}

export function ghApi(path) {
  const r = spawnSync("gh", ["api", "--include", path], { encoding: "utf8" });
  if (r.error) throw new Error(`gh CLI not found: ${r.error.message}`);
  const text = r.stdout ?? "";
  const status = Number(/^HTTP\/[\d.]+ (\d+)/.exec(text)?.[1] ?? 0);
  const split = text.search(/\r?\n\r?\n/);
  let body = null;
  try {
    body = JSON.parse(split < 0 ? "" : text.slice(split).trim());
  } catch {}
  return { status, body };
}

export function originRepo(dir) {
  const r = spawnSync("git", ["-C", dir, "remote", "get-url", "origin"], { encoding: "utf8" });
  const m = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?\s*$/.exec(r.stdout ?? "");
  if (!m) throw new Error("no GitHub origin remote; pass owner/repo");
  return m[1];
}

// --- CLI --------------------------------------------------------------------

export function parseArgs(argv) {
  const opts = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--force") opts.force = true;
    else if (a === "--budget" || a === "--dir" || a === "--gates") opts[a.slice(2)] = argv[++i];
    else opts.positional.push(a);
  }
  return opts;
}

function printPlan(p) {
  console.log(`budget: ${p.budget}: ${BUDGET_NOTES[p.budget]}`);
  console.log(`modes: ${Object.entries(BUDGETS[p.budget]).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  console.log(`${CONFIG_PATH}: ${p.configState}`);
  for (const f of p.files) console.log(`${f.to}: ${f.state}${f.managed || f.want === null ? "" : " (repo-owned after the first write)"}`);
}

async function main([command, ...rest]) {
  const opts = parseArgs(rest);
  const dir = opts.dir ?? process.cwd();
  switch (command) {
    case "detect": {
      const repo = opts.positional[0] ?? originRepo(dir);
      const d = detectBudget(repo, ghApi);
      console.log(`${repo}: budget ${d.budget} (${d.reason})`);
      const options = d.budget.startsWith("private:") ? Object.keys(BUDGET_NOTES).filter((b) => b.startsWith("private:")) : [d.budget];
      for (const b of options) console.log(`  ${b}: ${BUDGET_NOTES[b]}`);
      return 0;
    }
    case "plan":
      printPlan(plan(dir, opts));
      return 0;
    case "apply": {
      const r = apply(dir, opts);
      for (const line of r.done) console.log(line);
      if (!r.done.length) console.log(`nothing to do: already on budget ${r.budget}`);
      return 0;
    }
    case "check": {
      const r = check(dir);
      for (const p of r.problems) console.error(`ci-setup: ${p}`);
      if (!r.problems.length) console.log(`ci-setup: matches budget ${r.budget}`);
      return r.problems.length ? 1 : 0;
    }
    default:
      console.error("usage: ci-setup.mjs detect [owner/repo] | plan [--budget b] | apply [--budget b] [--force] [--gates cmd] | check   (all: --dir <repo>)");
      return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(`ci-setup: ${err.message}`);
      process.exit(1);
    },
  );
}
