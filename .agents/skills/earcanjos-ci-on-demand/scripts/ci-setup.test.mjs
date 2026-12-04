// node --test: setting a repo up for a CI budget (earcanjos-ci-on-demand).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { BUDGETS } from "./ci-kind.mjs";
import { BUDGET_NOTES, FILES, TEMPLATES, apply, check, detectBudget, parseArgs, plan, templateFor } from "./ci-setup.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "ci-setup.mjs");
const repo = () => mkdtempSync(join(tmpdir(), "ci-setup-"));
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const ciYml = (dir) => readFileSync(join(dir, ".github/workflows/ci.yml"), "utf8");
const has = (dir, path) => existsSync(join(dir, path));
const PR_TITLE = ".github/workflows/pr-title.yml";

test("every budget has notes and a template (or none on purpose) for every file", () => {
  for (const budget of Object.keys(BUDGETS)) {
    assert.ok(BUDGET_NOTES[budget], budget);
    for (const f of FILES) {
      const t = templateFor(f, budget);
      assert.notEqual(t, undefined, `${budget} ${f.to}`);
      if (t !== null) assert.ok(readFileSync(join(TEMPLATES, t), "utf8").length > 0, `${budget} ${f.to}`);
    }
  }
});

test("ci-minimal.yml has no ci-result job and skips docs PRs; ci.yml keeps ci-result", () => {
  const minimal = readFileSync(join(TEMPLATES, "workflows/ci-minimal.yml"), "utf8");
  const full = readFileSync(join(TEMPLATES, "workflows/ci.yml"), "utf8");
  assert.ok(!/^\s+ci-result:/m.test(minimal));
  assert.match(minimal, /^\s+paths-ignore:/m);
  assert.doesNotMatch(minimal, /paths-ignore:.*\.agents/, "skill scripts under .agents are infra, not docs");
  assert.match(full, /^\s+ci-result:/m);
  assert.doesNotMatch(full, /^\s+paths-ignore:/m, "a required check must always report");
});

test("private:free: no PR workflows; checks.yml stays for runs by hand", () => {
  const dir = repo();
  apply(dir, { budget: "private:free" });
  assert.ok(!has(dir, ".github/workflows/ci.yml"));
  assert.ok(!has(dir, PR_TITLE));
  assert.ok(has(dir, ".github/workflows/checks.yml"));
  assert.deepEqual(check(dir).problems, []);
});

test("private:minimal: classify without ci-result, no PR title workflow; check then passes", () => {
  const dir = repo();
  const r = apply(dir, { budget: "private:minimal", gates: "make test" });
  const cfg = readJson(join(dir, ".github/ci-on-demand.json"));
  assert.equal(cfg.budget, "private:minimal");
  assert.equal(cfg.gates, "make test");
  assert.ok(!/ci-result:/.test(ciYml(dir)));
  assert.ok(!has(dir, PR_TITLE), "minimal checks titles locally");
  assert.ok(statSync(join(dir, ".githooks/pre-push")).mode & 0o100, "the hook is executable");
  assert.ok(r.done.some((l) => l.includes("ci.yml")));
  assert.deepEqual(check(dir).problems, []);
});

test("private:medium: classify and the PR title workflow", () => {
  const dir = repo();
  apply(dir, { budget: "private:medium" });
  assert.ok(!/ci-result:/.test(ciYml(dir)));
  assert.match(readFileSync(join(dir, PR_TITLE), "utf8"), /semantic-pr-title/);
});

test("a new config does not inherit the template's example gates", () => {
  const dir = repo();
  apply(dir, { budget: "private" });
  assert.equal(readJson(join(dir, ".github/ci-on-demand.json")).gates, "");
});

test("moving down a tier keeps the config keys; --force replaces ci.yml and deletes unused workflows", () => {
  const dir = repo();
  apply(dir, { budget: "private", gates: "npm test" });
  const cfg = join(dir, ".github/ci-on-demand.json");
  writeFileSync(cfg, JSON.stringify({ ...readJson(cfg), ci: { code: "always" } }));
  const r = apply(dir, { budget: "private:minimal" });
  assert.deepEqual(readJson(cfg), { ...readJson(cfg), budget: "private:minimal", gates: "npm test", ci: { code: "always" } });
  assert.match(ciYml(dir), /ci-result:/, "not replaced without --force");
  assert.ok(has(dir, PR_TITLE), "not deleted without --force");
  assert.ok(r.done.some((l) => l.includes("--force deletes")));
  const problems = check(dir).problems.join("\n");
  assert.match(problems, /ci\.yml: differs \(budget private:minimal/);
  assert.match(problems, /pr-title\.yml: unwanted/);
  apply(dir, { budget: "private:minimal", force: true });
  assert.ok(!/ci-result:/.test(ciYml(dir)));
  assert.ok(!has(dir, PR_TITLE));
  assert.deepEqual(check(dir).problems, []);
});

test("checks.yml and pr-title.yml are the repo's own after the first write", () => {
  const dir = repo();
  apply(dir, { budget: "private:medium" });
  writeFileSync(join(dir, ".github/workflows/checks.yml"), "# edited for a Python stack\n");
  writeFileSync(join(dir, PR_TITLE), "# our types\n");
  apply(dir, { budget: "private:medium", force: true });
  assert.equal(readFileSync(join(dir, ".github/workflows/checks.yml"), "utf8"), "# edited for a Python stack\n");
  assert.equal(readFileSync(join(dir, PR_TITLE), "utf8"), "# our types\n");
  assert.deepEqual(check(dir).problems, []);
});

test("check reports every missing file; plan changes nothing; unknown budgets fail", () => {
  const dir = repo();
  mkdirSync(join(dir, ".github"));
  writeFileSync(join(dir, ".github/ci-on-demand.json"), JSON.stringify({ budget: "private:minimal" }));
  const p = plan(dir);
  assert.equal(p.budget, "private:minimal");
  assert.equal(p.files.find((f) => f.to === ".githooks/pre-push").state, "missing");
  assert.equal(check(dir).problems.length, 3, "ci.yml, checks.yml (ci.yml calls it) and the hook");
  assert.ok(!has(dir, ".githooks"));
  assert.throws(() => plan(dir, { budget: "free" }), /budget must be one of/);
});

test("detect: public, a private:* tier (403 on protection) and private", () => {
  const api = (answers) => (path) => answers[path] ?? { status: 404, body: null };
  const repoInfo = (priv) => ({ "repos/o/r": { status: 200, body: { private: priv, default_branch: "main" } } });
  const noProtection = { ...repoInfo(true), "repos/o/r/branches/main/protection": { status: 403 } };
  assert.equal(detectBudget("o/r", api(repoInfo(false))).budget, "public");
  assert.equal(detectBudget("o/r", api(noProtection)).budget, "private:minimal");
  assert.equal(detectBudget("o/r", api(noProtection), "private:free").budget, "private:free");
  assert.equal(detectBudget("o/r", api({ ...repoInfo(true), "repos/o/r/branches/main/protection": { status: 404 } })).budget, "private");
  assert.throws(() => detectBudget("o/r", api({})), /HTTP 404/);
});

test("args and the CLI: apply then check from another folder", () => {
  assert.deepEqual(parseArgs(["--budget", "private:free", "--force", "x"]), { positional: ["x"], budget: "private:free", force: true });
  const dir = repo();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--dir", dir], { encoding: "utf8" });
  assert.equal(run("check").status, 1);
  assert.equal(run("apply", "--budget", "private:free").status, 0);
  const ok = run("check");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /matches budget private:free/);
  const planned = run("plan").stdout;
  assert.match(planned, /\.github\/workflows\/ci\.yml: absent/);
  assert.match(planned, /No PR workflow: 0 min per PR/);
  assert.equal(run("nope").status, 1);
});
