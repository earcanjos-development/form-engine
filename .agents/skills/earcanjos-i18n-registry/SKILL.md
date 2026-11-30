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

In a JS or TS app, import these from the published packages (earcanjos-development/form-engine, framework-free) instead of writing them again. The package is the code; this skill is the why. Each subpath import pulls in only that module.

- `@earcanjos/form-core/survey-files`: `surveyFileForLocale`, `surveyFileFor` (content file names from the locale suffix)

The registry, `t()` and the orphan test stay in the app: they depend on its message files.
