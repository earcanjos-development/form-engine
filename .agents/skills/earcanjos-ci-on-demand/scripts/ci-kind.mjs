#!/usr/bin/env node
// CI on demand (earcanjos-ci-on-demand). Installed from
// earcanjos-development/skills: change it there, not here.
//
// One place decides what kind of change a branch carries and whether CI runs
// for it. The CI workflow, the release workflow, the git pre-push hook and the
// Claude Code PreToolUse hook all call this file, so they never disagree.
// Node stdlib only.
//
//   classify [path...]   print {kind, mode} for these paths (stdin when none)
//   branch               classify this branch against the default branch
//   pr                   GitHub Actions: classify the PR, label it, set outputs
//   mode <kind>          print the CI mode of a kind: always | on-request
//   gates                print the repo's gates command ("" when none)
//   title <title>        exit 1 unless the PR title is a Conventional Commit
//   hook pre-push        git hook: run the gates when the push needs them
//   hook claude          Claude Code PreToolUse: a PR body needs a CI: line
//
// Config: .github/ci-on-demand.json (see the skill's SKILL.md). Every key is
// optional; with no file the repo gets the "private" budget and no gates.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const CONFIG_PATH = ".github/ci-on-demand.json";
export const KINDS = ["release", "infra", "docs", "code"];
export const CI_LABEL = "ci";
export const NEEDS_CI_LABEL = "needs-ci";

// First match wins, in KINDS order: release, then infra, then docs (only when
// every path is docs), else code.
export const DEFAULT_PATHS = {
  release: [".release-please-manifest.json", "release-please-config.json", "CHANGELOG.md", "**/CHANGELOG.md"],
  infra: [
    ".github/**",
    ".githooks/**",
    ".claude/settings.json",
    ".claude/hooks/**",
    ".agents/skills/*/scripts/**",
    ".agents/skills/*/migrations/**",
    "wrangler*.json",
    "wrangler*.jsonc",
    "**/Dockerfile",
    "Dockerfile",
  ],
  docs: ["docs/**", "**/*.md", ".agents/**", "changelog.d/**", ".changeset/**", "LICENSE"],
};
export const RELEASE_BRANCH = /^release-please--|^changeset-release\//;

// What a budget runs without being asked. "on-request" runs on the `ci` label
// or a manual run only. The `private:*` budgets are for a private repo on a
// plan without branch protection (GitHub Free): nothing can require a check,
// so they have no `ci-result` job (their files: scripts/ci-setup.mjs).
const ON_REQUEST = { release: "on-request", infra: "on-request", docs: "on-request", code: "on-request" };
export const BUDGETS = {
  public: { release: "always", infra: "always", docs: "on-request", code: "on-request" },
  private: ON_REQUEST,
  "private:free": ON_REQUEST,
  "private:minimal": ON_REQUEST,
  "private:medium": { ...ON_REQUEST, release: "always" },
};

// Where the PR title (the squash commit Release Please reads) is checked:
// "github" by the PR title workflow, "local" by `ci-kind.mjs title` and the
// Claude Code hook, for budgets that spend no minute on it.
export const TITLE_CHECK = {
  public: "github",
  private: "github",
  "private:free": "local",
  "private:minimal": "local",
  "private:medium": "github",
};
export const DEFAULT_TITLE_TYPES = ["feat", "fix", "perf", "docs", "style", "refactor", "test", "build", "ci", "chore", "revert"];

// A Conventional Commit PR title: "type: x", "type(scope): x", "type!: x".
export function titleProblem(title, types = DEFAULT_TITLE_TYPES) {
  const m = /^([a-z]+)(\([^()]+\))?!?: \S/.exec(String(title ?? ""));
  if (!m) return `"${title}" is not a Conventional Commit title ("type: what changed")`;
  if (!types.includes(m[1])) return `type "${m[1]}" is not one of ${types.join(", ")}`;
  return null;
}

export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      if (glob[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function matchesAny(path, globs) {
  return globs.some((g) => globToRegExp(g).test(path));
}

export function loadConfig(text) {
  const raw = text ? JSON.parse(text) : {};
  const budget = raw.budget ?? "private";
  if (!BUDGETS[budget]) throw new Error(`budget must be one of ${Object.keys(BUDGETS).join(", ")}, got "${budget}"`);
  const ci = { ...BUDGETS[budget], ...(raw.ci ?? {}) };
  for (const [kind, mode] of Object.entries(ci)) {
    if (!KINDS.includes(kind)) throw new Error(`ci: unknown kind "${kind}"`);
    if (mode !== "always" && mode !== "on-request") throw new Error(`ci.${kind} must be "always" or "on-request"`);
  }
  const paths = { ...DEFAULT_PATHS, ...(raw.paths ?? {}) };
  return {
    budget,
    ci,
    paths,
    gates: raw.gates ?? "",
    prePush: raw.prePush ?? true,
    titleTypes: raw.titleTypes ?? DEFAULT_TITLE_TYPES,
    smoke: raw.smoke ?? { urls: [] },
  };
}

export function readConfig(file = CONFIG_PATH) {
  return loadConfig(existsSync(file) ? readFileSync(file, "utf8") : "");
}

export function classify(files, config, { branch = "" } = {}) {
  const list = files.filter(Boolean);
  let kind;
  if (RELEASE_BRANCH.test(branch) || list.some((f) => matchesAny(f, config.paths.release))) kind = "release";
  else if (list.some((f) => matchesAny(f, config.paths.infra))) kind = "infra";
  else if (list.length > 0 && list.every((f) => matchesAny(f, config.paths.docs))) kind = "docs";
  else kind = "code";
  return { kind, mode: config.ci[kind] };
}

// Whether CI runs for a PR: its kind's mode says always, or someone asked
// (the `ci` label stays on, so every later push runs it too). The answer
// depends only on the commit and the labels, never on which label event
// started the run, so a skipped run can never hide an earlier failure.
export function decide({ kind, mode }, labels = []) {
  const requested = labels.includes(CI_LABEL);
  const run = mode === "always" || requested;
  return { kind, mode, run, needsCi: !run && kind !== "docs" };
}

export function labelChanges(decision, current) {
  const want = new Set([`kind:${decision.kind}`]);
  if (decision.needsCi) want.add(NEEDS_CI_LABEL);
  const managed = (l) => l.startsWith("kind:") || l === NEEDS_CI_LABEL;
  return {
    add: [...want].filter((l) => !current.includes(l)),
    remove: current.filter((l) => managed(l) && !want.has(l)),
  };
}

export function ciLine(decision, gates) {
  if (decision.kind === "docs") return "CI: docs only, no CI run.";
  if (decision.mode === "always") return `CI: ${decision.kind}, runs on GitHub (this repo always runs it for ${decision.kind}).`;
  const local = gates ? `local gates \`${gates}\` ran before the push` : "no local gates configured";
  return `CI: ${decision.kind}, not run on GitHub; ${local}. Add the \`${CI_LABEL}\` label to run it.`;
}

// --- git ------------------------------------------------------------------

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

export function defaultBranchRef() {
  try {
    return git("symbolic-ref", "--short", "refs/remotes/origin/HEAD");
  } catch {
    return "origin/main";
  }
}

export function changedFiles(from, to = "HEAD") {
  const out = git("diff", "--name-only", `${from}...${to}`);
  return out ? out.split("\n") : [];
}

export const ZERO_SHA = /^0+$/;

// git feeds pre-push "<local ref> <local sha> <remote ref> <remote sha>" lines.
export function pushRanges(stdin, base) {
  return stdin
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length === 4 && !ZERO_SHA.test(p[1]))
    .map(([localRef, localSha, , remoteSha]) => ({
      branch: localRef.replace(/^refs\/heads\//, ""),
      from: ZERO_SHA.test(remoteSha) ? base : remoteSha,
      to: localSha,
    }));
}

export function hasCiLine(text) {
  return /^\s*CI:/m.test(String(text ?? ""));
}

// --- Claude Code hook -------------------------------------------------------

const PR_CREATE = /\bgh\s+pr\s+create\b|\bgh\s+api\s+\S*\/pulls\b[^|;&]*-X\s+POST/;

// The flag must stand alone as a token: a leading boundary (^ or whitespace)
// stops `-t` from matching inside words ("dev-tree" once captured "ree" as a
// title from a heredoc and blocked a gh pr create).
const TITLE_ARG =
  /(?:^|\s)(?:--title(?:=|\s)|-t(?:\s|=)|-f\s+"?title=)\s*=?\s*("([^"]*)"|'([^']*)'|(\S+))/;

export function commandTitle(command) {
  const m = TITLE_ARG.exec(command);
  return m ? (m[2] ?? m[3] ?? m[4]) : null;
}

// Returns null to allow, or the reason to block: "title" (only when
// titleTypes is given, i.e. the budget checks titles locally) or "missing"
// (no CI: line).
export function claudeVerdict(input, readFile = (p) => readFileSync(p, "utf8"), { titleTypes } = {}) {
  const command = input?.tool_input?.command ?? "";
  if (!PR_CREATE.test(command)) return null;
  if (titleTypes) {
    const title = commandTitle(command);
    if (title !== null && titleProblem(title, titleTypes)) return "title";
  }
  let text = command;
  const file = /(?:--body-file|-F\s+body=@)\s*=?\s*("([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  if (file) {
    const path = file[2] ?? file[3] ?? file[4];
    try {
      text += `\n${readFile(path)}`;
    } catch {
      return null; // a body file we cannot read is not ours to judge
    }
  }
  return hasCiLine(text) ? null : "missing";
}

// --- GitHub API -------------------------------------------------------------

async function gh(path, { method = "GET", body } = {}) {
  const res = await fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 || res.status === 404 ? null : res.json();
}

async function prFiles(repo, number) {
  const files = [];
  for (let page = 1; page <= 30; page++) {
    const batch = await gh(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`);
    files.push(...(batch ?? []).map((f) => f.filename));
    if (!batch || batch.length < 100) break;
  }
  return files;
}

function output(values) {
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
}

async function runPr(config) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const pr = event.pull_request;
  if (!pr) {
    // A manual run on a branch: the person asked, so run.
    output({ kind: "manual", mode: "on-request", run: "true" });
    return;
  }
  const repo = process.env.GITHUB_REPOSITORY;
  const files = await prFiles(repo, pr.number);
  const labels = pr.labels.map((l) => l.name);
  const decision = decide(classify(files, config, { branch: pr.head.ref }), labels);
  const { add, remove } = labelChanges(decision, labels);
  if (add.length) await gh(`/repos/${repo}/issues/${pr.number}/labels`, { method: "POST", body: { labels: add } });
  for (const l of remove) await gh(`/repos/${repo}/issues/${pr.number}/labels/${encodeURIComponent(l)}`, { method: "DELETE" });
  const suggested = ciLine(decision, config.gates);
  if (!hasCiLine(pr.body)) console.log(`::warning title=No CI: line::The PR body has no line starting with "CI:" (earcanjos-human-pr). Suggested: ${suggested}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${suggested}\n`);
  output({ kind: decision.kind, mode: decision.mode, run: String(decision.run) });
}

// --- CLI --------------------------------------------------------------------

function runGates(config) {
  if (!config.gates) {
    console.error("ci-on-demand: no gates in .github/ci-on-demand.json; nothing to run.");
    return 0;
  }
  console.error(`ci-on-demand: running gates: ${config.gates}`);
  return spawnSync(config.gates, { shell: true, stdio: "inherit" }).status ?? 1;
}

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

async function main([command, ...args]) {
  const config = readConfig();
  switch (command) {
    case "classify": {
      const files = args.length ? args : readStdin().split("\n");
      console.log(JSON.stringify(classify(files, config)));
      return 0;
    }
    case "branch": {
      const branch = git("rev-parse", "--abbrev-ref", "HEAD");
      const decision = decide(classify(changedFiles(defaultBranchRef()), config, { branch }));
      console.log(JSON.stringify({ ...decision, line: ciLine(decision, config.gates) }));
      return 0;
    }
    case "pr":
      await runPr(config);
      return 0;
    case "mode":
      if (!KINDS.includes(args[0])) throw new Error(`mode: kind must be one of ${KINDS.join(", ")}`);
      console.log(config.ci[args[0]]);
      return 0;
    case "gates":
      console.log(config.gates);
      return 0;
    case "title": {
      const problem = titleProblem(args.join(" "), config.titleTypes);
      if (problem) console.error(`ci-on-demand: PR title: ${problem}`);
      return problem ? 1 : 0;
    }
    case "hook":
      if (args[0] === "pre-push") {
        if (process.env.SKIP_GATES === "1") {
          console.error("ci-on-demand: SKIP_GATES=1, gates skipped.");
          return 0;
        }
        if (!config.prePush) return 0;
        const ranges = pushRanges(readStdin(), defaultBranchRef());
        const decisions = ranges.map((r) => classify(changedFiles(r.from, r.to), config, { branch: r.branch }));
        if (decisions.length && decisions.every((d) => d.kind === "docs")) {
          console.error("ci-on-demand: docs only, gates skipped.");
          return 0;
        }
        return decisions.length ? runGates(config) : 0;
      }
      if (args[0] === "claude") {
        const input = JSON.parse(readStdin() || "{}");
        const local = TITLE_CHECK[config.budget] === "local";
        const verdict = claudeVerdict(input, undefined, { titleTypes: local ? config.titleTypes : undefined });
        if (!verdict) return 0;
        if (verdict === "title") {
          console.error(`ci-on-demand: PR title: ${titleProblem(commandTitle(input.tool_input.command), config.titleTypes)}`);
          return 2;
        }
        let hint = "";
        try {
          const branch = git("rev-parse", "--abbrev-ref", "HEAD");
          const decision = decide(classify(changedFiles(defaultBranchRef()), config, { branch }));
          hint = ` For this branch: "${ciLine(decision, config.gates)}"`;
        } catch {}
        console.error(`ci-on-demand: the PR body needs a line starting with "CI:" (earcanjos-human-pr).${hint}`);
        return 2;
      }
      throw new Error("hook: pre-push or claude");
    default:
      console.error("usage: ci-kind.mjs classify|branch|pr|mode <kind>|gates|title <title>|hook pre-push|hook claude");
      return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(`ci-on-demand: ${err.message}`);
      process.exit(1);
    },
  );
}
