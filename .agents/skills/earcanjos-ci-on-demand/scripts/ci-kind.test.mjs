// node --test: the CI on demand decisions (earcanjos-ci-on-demand).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  BUDGETS,
  TITLE_CHECK,
  ciLine,
  claudeVerdict,
  commandTitle,
  titleProblem,
  classify,
  decide,
  globToRegExp,
  hasCiLine,
  labelChanges,
  loadConfig,
  pushRanges,
} from "./ci-kind.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "ci-kind.mjs");
const priv = loadConfig("");
const pub = loadConfig(JSON.stringify({ budget: "public" }));

test("globs: ** crosses folders, * does not", () => {
  assert.ok(globToRegExp("**/*.md").test("README.md"));
  assert.ok(globToRegExp("**/*.md").test("docs/a/b.md"));
  assert.ok(globToRegExp("docs/**").test("docs/a/b.png"));
  assert.ok(!globToRegExp("wrangler*.jsonc").test("sub/wrangler.jsonc"));
  assert.ok(globToRegExp("wrangler*.jsonc").test("wrangler.moura.jsonc"));
  assert.ok(globToRegExp(".agents/skills/*/scripts/**").test(".agents/skills/earcanjos-x/scripts/a.mjs"));
  assert.ok(!globToRegExp("a.b").test("axb"), "dots are literal");
});

test("kinds: docs only when every path is docs", () => {
  assert.equal(classify(["README.md", "docs/x.md", ".agents/handoffs/h.md"], priv).kind, "docs");
  assert.equal(classify(["README.md", "src/app.ts"], priv).kind, "code");
  assert.equal(classify([], priv).kind, "code", "an empty diff is not proof of docs");
});

test("kinds: release beats infra beats docs and code", () => {
  assert.equal(classify(["src/a.ts", ".github/workflows/ci.yml"], priv).kind, "infra");
  assert.equal(classify([".github/workflows/ci.yml", "CHANGELOG.md"], priv).kind, "release");
  assert.equal(classify(["src/a.ts"], priv, { branch: "release-please--branches--main" }).kind, "release");
  assert.equal(classify([".agents/skills/earcanjos-ci-on-demand/scripts/ci-kind.mjs"], priv).kind, "infra");
  assert.equal(classify([".agents/skills/earcanjos-ci-on-demand/SKILL.md"], priv).kind, "docs");
  assert.equal(classify([".agents/skills/earcanjos-x/migrations/0001-a.mjs"], priv).kind, "infra");
  assert.equal(classify([".agents/skills-migrations/x/0001-a"], priv).kind, "docs", "the record of a run is docs");
});

test("budgets: private asks for everything, public always runs release and infra", () => {
  assert.equal(classify(["CHANGELOG.md"], priv).mode, "on-request");
  assert.equal(classify(["CHANGELOG.md"], pub).mode, "always");
  assert.equal(classify([".github/x.yml"], pub).mode, "always");
  assert.equal(classify(["src/a.ts"], pub).mode, "on-request");
});

test("budgets: private:free and private:minimal ask for everything; private:medium always runs release", () => {
  const load = (budget) => loadConfig(JSON.stringify({ budget }));
  for (const b of ["private:free", "private:minimal"]) {
    for (const f of ["CHANGELOG.md", ".github/x.yml", "src/a.ts"]) assert.equal(classify([f], load(b)).mode, "on-request", `${b} ${f}`);
  }
  assert.equal(classify(["CHANGELOG.md"], load("private:medium")).mode, "always");
  assert.equal(classify([".github/x.yml"], load("private:medium")).mode, "on-request");
  for (const b of Object.keys(BUDGETS)) assert.ok(TITLE_CHECK[b], `${b} says where titles are checked`);
});

test("titles: Conventional Commits with the repo's types", () => {
  assert.equal(titleProblem("feat: add x"), null);
  assert.equal(titleProblem("fix(cli)!: drop y"), null);
  assert.match(titleProblem("Add x"), /not a Conventional Commit/);
  assert.match(titleProblem("feat:x"), /not a Conventional Commit/);
  assert.match(titleProblem("wip: x"), /not one of/);
  assert.match(titleProblem("style: x", ["feat", "fix"]), /not one of feat, fix/);
  assert.equal(commandTitle('gh pr create --title "feat: a b" --body x'), "feat: a b");
  assert.equal(commandTitle("gh api repos/o/r/pulls -X POST -f title='fix: c' -F body=@f"), "fix: c");
  assert.equal(commandTitle("gh pr create --fill"), null);
  assert.equal(commandTitle('gh pr create -t "fix: w" --body x'), "fix: w");
  // Regression (rollout-14): "-t" inside a word is not a flag. A heredoc
  // listing "dev-tree" once captured "ree" as the title and blocked the PR.
  assert.equal(commandTitle("gh pr create --body-file /tmp/pr.md && git -C repo worktree remove dev-tree"), null);
  assert.equal(commandTitle('gh pr create --body "x && git worktree remove sub-tree-path"'), null);
  assert.equal(commandTitle("gh pr create --title=fix:equals-form --body x"), "fix:equals-form");
});

test("config: overrides per kind, custom paths, bad values fail loudly", () => {
  const c = loadConfig(JSON.stringify({ ci: { code: "always" }, paths: { docs: ["notes/**"] }, gates: "npm run ci" }));
  assert.equal(classify(["src/a.ts"], c).mode, "always");
  assert.equal(classify(["README.md"], c).kind, "code", "paths replace the default list of that kind");
  assert.equal(classify(["notes/a.txt"], c).kind, "docs");
  assert.throws(() => loadConfig('{"budget":"huge"}'), /budget/);
  assert.throws(() => loadConfig('{"ci":{"code":"sometimes"}}'), /always/);
  assert.throws(() => loadConfig('{"ci":{"tests":"always"}}'), /unknown kind/);
});

test("decide: the ci label runs it; needs-ci marks what did not run", () => {
  const code = classify(["src/a.ts"], priv);
  assert.deepEqual(decide(code, []), { kind: "code", mode: "on-request", run: false, needsCi: true });
  assert.equal(decide(code, ["ci"]).run, true);
  assert.equal(decide(code, ["ci"]).needsCi, false);
  assert.equal(decide(classify(["docs/a.md"], priv), []).needsCi, false, "docs never need CI");
  assert.equal(decide(classify(["CHANGELOG.md"], pub), []).run, true);
});

test("decide: the same commit and labels always give the same answer", () => {
  // Any other label event must not turn a run into a skip (that would hide a failure).
  const code = classify(["src/a.ts"], priv);
  assert.deepEqual(decide(code, ["ci", "bug"]), decide(code, ["ci"]));
});

test("labels: one kind label, needs-ci follows the decision, others untouched", () => {
  const d = decide(classify(["src/a.ts"], priv), []);
  assert.deepEqual(labelChanges(d, ["kind:docs", "bug"]), { add: ["kind:code", "needs-ci"], remove: ["kind:docs"] });
  const ran = decide(classify(["src/a.ts"], priv), ["ci"]);
  assert.deepEqual(labelChanges(ran, ["ci", "kind:code", "needs-ci"]), { add: [], remove: ["needs-ci"] });
});

test("ci line: says what ran and how to ask", () => {
  assert.match(ciLine(decide(classify(["docs/a.md"], priv)), ""), /^CI: docs only/);
  assert.match(ciLine(decide(classify(["src/a.ts"], priv)), "npm run ci"), /not run on GitHub; local gates `npm run ci`.*`ci` label/);
  assert.match(ciLine(decide(classify(["CHANGELOG.md"], pub)), ""), /runs on GitHub/);
});

test("pre-push: new branches diff from the base, deletes are ignored", () => {
  const z = "0".repeat(40);
  const stdin = [
    `refs/heads/feat/x aaa refs/heads/feat/x ${z}`,
    `refs/heads/fix/y bbb refs/heads/fix/y ccc`,
    `(delete) ${z} refs/heads/old ddd`,
  ].join("\n");
  assert.deepEqual(pushRanges(stdin, "origin/main"), [
    { branch: "feat/x", from: "origin/main", to: "aaa" },
    { branch: "fix/y", from: "ccc", to: "bbb" },
  ]);
});

test("claude hook: blocks gh pr create without a CI: line, reads body files", () => {
  const cmd = (command) => ({ tool_input: { command } });
  assert.equal(claudeVerdict(cmd("git push")), null);
  assert.equal(claudeVerdict(cmd('gh pr create --title t --body "Before: x"')), "missing");
  assert.equal(claudeVerdict(cmd('gh pr create --title t --body "x\nCI: docs only, no CI run."')), null);
  const files = { "/tmp/b.md": "Before\n\nCI: code, not run on GitHub.\n", "/tmp/n.md": "Before\n" };
  const read = (p) => files[p];
  assert.equal(claudeVerdict(cmd("gh pr create -t t --body-file /tmp/b.md"), read), null);
  assert.equal(claudeVerdict(cmd("gh pr create -t t --body-file /tmp/n.md"), read), "missing");
  assert.equal(claudeVerdict(cmd("gh api repos/o/r/pulls -X POST -f title=t -F body=@/tmp/n.md"), read), "missing");
  assert.equal(claudeVerdict(cmd("gh pr view 3")), null);
  const local = { titleTypes: ["feat", "fix"] };
  const withCi = 'gh pr create --title "Add x" --body "x\nCI: docs only, no CI run."';
  assert.equal(claudeVerdict(cmd(withCi)), null, "titles are checked only when the budget checks them locally");
  assert.equal(claudeVerdict(cmd(withCi), read, local), "title");
  assert.equal(claudeVerdict(cmd(withCi.replace("Add x", "feat: add x")), read, local), null);
});

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "ci-kind-"));
  const run = (...a) => execFileSync("git", a, { cwd: dir, stdio: "pipe" });
  run("init", "-q", "-b", "main");
  run("config", "user.email", "t@example.com");
  run("config", "user.name", "t");
  writeFileSync(join(dir, "README.md"), "x\n");
  run("add", ".");
  run("commit", "-qm", "init");
  run("update-ref", "refs/remotes/origin/main", "HEAD");
  return { dir, run };
}

test("cli: pre-push skips docs, runs the gates for code", () => {
  const { dir, run } = repo();
  mkdirSync(join(dir, ".github"));
  writeFileSync(join(dir, ".github/ci-on-demand.json"), JSON.stringify({ gates: "echo GATES-RAN && exit 3" }));
  run("add", ".");
  run("commit", "-qm", "config");
  run("update-ref", "refs/remotes/origin/main", "HEAD");
  const push = (sha) => spawnSync("node", [SCRIPT, "hook", "pre-push"], {
    cwd: dir,
    input: `refs/heads/b ${sha} refs/heads/b ${"0".repeat(40)}\n`,
    encoding: "utf8",
  });
  run("switch", "-qc", "b");
  writeFileSync(join(dir, "NOTES.md"), "n\n");
  run("add", ".");
  run("commit", "-qm", "docs");
  const docs = push(execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim());
  assert.equal(docs.status, 0);
  assert.match(docs.stderr, /docs only/);
  writeFileSync(join(dir, "app.js"), "1\n");
  run("add", ".");
  run("commit", "-qm", "code");
  const code = push(execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim());
  assert.equal(code.status, 3, "the gates' exit status blocks the push");
  assert.match(code.stdout, /GATES-RAN/);
});

test("cli: classify and mode read the repo config", () => {
  const { dir } = repo();
  mkdirSync(join(dir, ".github"));
  writeFileSync(join(dir, ".github/ci-on-demand.json"), JSON.stringify({ budget: "public" }));
  const out = (...a) => execFileSync("node", [SCRIPT, ...a], { cwd: dir, encoding: "utf8" }).trim();
  assert.deepEqual(JSON.parse(out("classify", "src/a.ts")), { kind: "code", mode: "on-request" });
  assert.equal(out("mode", "release"), "always");
});

test("hasCiLine: any line starting with CI:, in any agent's PR body", () => {
  assert.equal(hasCiLine("Before\n\nCI: docs only, no CI run."), true);
  assert.equal(hasCiLine("Before\nThe CI: was fine"), false);
  assert.equal(hasCiLine(null), false);
});
