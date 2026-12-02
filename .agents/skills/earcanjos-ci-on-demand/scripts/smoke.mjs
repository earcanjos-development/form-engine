#!/usr/bin/env node
// Smoke check (earcanjos-ci-on-demand). Installed from
// earcanjos-development/skills: change it there, not here.
//
// Checks that each URL answers, for after a deploy or on demand. Node stdlib
// only.
//
//   smoke.mjs [url...]   the URLs given, else "smoke.urls" in
//                        .github/ci-on-demand.json
//
// A URL entry is a string, or {"url": "...", "contains": "text"} when the page
// must also contain some text. A check passes on a status below 400 (redirects
// are followed). Each URL gets SMOKE_ATTEMPTS tries (default 3),
// SMOKE_DELAY_MS apart (default 5000), SMOKE_TIMEOUT_MS each (default 10000).
// Writes a table to GITHUB_STEP_SUMMARY when set. Exit 1 if any URL fails.
import { appendFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { readConfig } from "./ci-kind.mjs";

export function normalize(entries) {
  return entries.map((e) => (typeof e === "string" ? { url: e } : e)).filter((e) => e?.url);
}

export async function checkOnce({ url, contains }, timeoutMs) {
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    const body = contains ? await res.text() : "";
    if (res.status >= 400) return { ok: false, detail: `HTTP ${res.status}` };
    if (contains && !body.includes(contains)) return { ok: false, detail: `HTTP ${res.status}, "${contains}" not found` };
    return { ok: true, detail: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, detail: err.name === "TimeoutError" ? `no answer in ${timeoutMs} ms` : err.message };
  }
}

export async function check(target, { attempts = 3, delayMs = 5000, timeoutMs = 10000 } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    last = await checkOnce(target, timeoutMs);
    if (last.ok) return { ...target, ...last, attempts: i };
    if (i < attempts) await new Promise((r) => setTimeout(r, delayMs));
  }
  return { ...target, ...last, attempts };
}

export function table(results) {
  const rows = results.map((r) => `| ${r.ok ? "ok" : "FAIL"} | ${r.url} | ${r.detail} | ${r.attempts} |`);
  return ["| Result | URL | Detail | Tries |", "|---|---|---|---|", ...rows].join("\n");
}

async function main(args) {
  const targets = normalize(args.length ? args : readConfig().smoke.urls ?? []);
  if (!targets.length) {
    console.error("smoke: no URLs (pass them, or set smoke.urls in .github/ci-on-demand.json)");
    return 1;
  }
  const env = process.env;
  const opts = {
    attempts: Number(env.SMOKE_ATTEMPTS ?? 3),
    delayMs: Number(env.SMOKE_DELAY_MS ?? 5000),
    timeoutMs: Number(env.SMOKE_TIMEOUT_MS ?? 10000),
  };
  const results = await Promise.all(targets.map((t) => check(t, opts)));
  const out = table(results);
  console.log(out);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### Smoke check\n\n${out}\n`);
  return results.every((r) => r.ok) ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
