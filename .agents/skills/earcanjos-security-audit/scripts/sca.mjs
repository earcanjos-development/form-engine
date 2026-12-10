#!/usr/bin/env node
// Safeguard SCA (earcanjos-security-audit). Installed from
// earcanjos-development/skills: change it there, not here.
//
// The deep security step, metered by the Safeguard plan (the free tier
// scans 100 components a month), so it runs only when someone asks: a
// manual Security workflow run, a workflow that calls security.yml, or by
// hand. Installs the pinned CLI, scans the checkout (--local: no
// integration, Safeguard clones nothing) and fails the step at --fail-on.
// Node stdlib only.
//
//   sca.mjs            ci scan --local --wait --fail-on (from config)
//
// Needs SAFEGUARD_API_KEY in the environment: Safeguard Settings >
// Developer, scopes scans:trigger and scans:read, lockable to one project;
// a repo secret in CI. Locally the CLI signs in once with
// `safeguard login` and has no key, so by hand means installing it and
// running the same "ci scan" line yourself. Config:
// .github/security-audit.json, key "sca": { "failOn": "critical",
// "version": "<CLI release>", "projectId": "" }. An empty version takes
// the latest CLI and the script says so.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { readConfig } from "./audit.mjs";

export const INSTALL_URL = "https://registry.safeguard.sh/cli/safeguard/install";

export function scanArgs({ failOn = "critical", projectId = "" } = {}) {
  return ["ci", "scan", "--local", "--wait", `--fail-on=${failOn}`, ...(projectId ? ["--project-id", projectId] : [])];
}

export function installEnv({ installDir, version = "" } = {}) {
  const env = { ...process.env, SAFEGUARD_INSTALL_DIR: installDir };
  if (version) env.SAFEGUARD_VERSION = version;
  return env;
}

export function installDir(env = process.env) {
  return join(env.RUNNER_TEMP ?? tmpdir(), "safeguard-bin");
}

export function keyError(env = process.env) {
  return env.SAFEGUARD_API_KEY
    ? null
    : "sca.mjs: SAFEGUARD_API_KEY is not set. In CI: add it as a repo secret (Safeguard Settings > Developer, scopes scans:trigger and scans:read). Locally: install the CLI and `safeguard login` instead.";
}

async function main() {
  let config;
  try {
    config = readConfig();
  } catch (err) {
    console.error(`sca.mjs: ${err.message}`);
    return 1;
  }
  const err = keyError();
  if (err) {
    console.error(err);
    return 1;
  }
  if (!config.sca.version) {
    console.log("sca.mjs: sca.version is empty, taking the latest CLI; pin a release to keep runs reproducible.");
  }
  const dir = installDir();
  const env = installEnv({ installDir: dir, version: config.sca.version });
  const install = spawnSync("bash", ["-c", `curl -fsSL ${INSTALL_URL} | bash`], { stdio: "inherit", env });
  if (install.error || install.status !== 0) {
    console.error("sca.mjs: the CLI install failed");
    return 1;
  }
  const scan = spawnSync(join(dir, "safeguard"), scanArgs(config.sca), { stdio: "inherit" });
  return scan.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().then((code) => process.exit(code));
}
