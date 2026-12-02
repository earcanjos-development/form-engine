#!/usr/bin/env node
// Next version for a manual release (earcanjos-release-versioning). Installed
// from earcanjos-development/skills: change it there, not here.
//
//   next-version.mjs <patch|minor|major|x.y.z> [manifest] [path]
//
// Prints the version the next release PR should carry: the current version of
// <path> (default ".", else the only entry) in the Release Please manifest
// (default .release-please-manifest.json), bumped. An explicit x.y.z is
// checked and printed as is. Node stdlib only.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function bump(version, how) {
  if (SEMVER.test(how)) return how;
  const m = SEMVER.exec(version);
  if (!m) throw new Error(`current version "${version}" is not x.y.z`);
  const [maj, min, pat] = m.slice(1).map(Number);
  if (how === "major") return `${maj + 1}.0.0`;
  if (how === "minor") return `${maj}.${min + 1}.0`;
  if (how === "patch") return `${maj}.${min}.${pat + 1}`;
  throw new Error(`bump must be patch, minor, major or x.y.z, got "${how}"`);
}

export function currentVersion(manifest, path = ".") {
  if (manifest[path]) return manifest[path];
  const entries = Object.values(manifest);
  if (entries.length === 1) return entries[0];
  throw new Error(`manifest has no "${path}" entry; pass the package path`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [how, file = ".release-please-manifest.json", path = "."] = process.argv.slice(2);
  try {
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    console.log(bump(currentVersion(manifest, path), how));
  } catch (err) {
    console.error(`next-version: ${err.message}`);
    process.exit(1);
  }
}
