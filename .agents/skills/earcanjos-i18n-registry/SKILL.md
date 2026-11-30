---
name: earcanjos-i18n-registry
description: Use when adding i18n to an app without vue-i18n - a single locale registry, one JSON per language, template filename suffixes derived from the registry, and a two-direction orphan guard test.
---

# Registry i18n: adding a language is one JSON file plus one entry

## The registry is the single source

One file declares every locale: `{ code, name, flag, templateSuffix, dir, messages }`. Everything
derives from it - the language switcher renders from the registry, filenames resolve through the
suffix, `<html lang>`/`<html dir>` are set on switch. There is **no** `startsWith("pt")` anywhere;
hardcoded locale checks are the failure mode this design exists to prevent.

## t() with explicit fallback

`t(key, params)`: active locale -> reference locale -> the key itself. Not reactive - components
re-`t()` on a locale-change event; keep the subscription/teardown pair small (one refresh
function per shell).

## The orphan guard

A colocated test enforces, in both directions: every key the code calls `t()` with exists in
every message file, and every key defined is actually asked for. Run it in CI. It catches (a)
a deleted control leaving a dead key behind and (b) a control renamed ahead of its translation.

## Content files follow the registry too

Per-language content files (survey templates, data) carry the locale suffix from the registry;
matching is built from the registry's suffix list, so adding a language never edits a regex.

## In code

Published by earcanjos-development/form-engine (framework-free): `@earcanjos/form-core/survey-files`.
Their functions and limits are listed in form-engine's `llms.txt` and in each
package's `README.md`: import them, do not write them again. This skill says
why the pattern matters; the package is the code and documents itself.

The registry, `t()` and the orphan test stay in the app: they depend on its message files.

## Web platform guidance

Before writing the browser code, check current guidance for `lang` and `dir`, and `Intl` with
`mwg-modern-web-guidance` (GoogleChrome/modern-web-guidance, installed unedited).
When its `npx` search cannot run, `earcanjos-modern-web-guidance-offline` reads
its bundled guides. If either is missing, install them from the project root:

```sh
npm run skills:add -- GoogleChrome/modern-web-guidance --skill modern-web-guidance --rename mwg-modern-web-guidance -y
npm run skills:add -- earcanjos-development/skills --skill modern-web-guidance-offline --rename earcanjos-modern-web-guidance-offline -y
```

Without the `skills:*` scripts, run `DISABLE_TELEMETRY=1 npx skills add` with the
same arguments plus `--agent <agents>`. Both then sit in the project's
`skills-lock.json`, so `skills:restore` brings them back.
