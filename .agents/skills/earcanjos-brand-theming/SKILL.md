---
name: earcanjos-brand-theming
description: Use when an app must be re-skinned per company from one JSON file - generated CSS tokens, zero colour literals in hand-written CSS, and a WCAG AA contrast audit that fails the build instead of the user.
---

# Brand theming: one JSON per company, no colour literals

## Tokens are generated, never hand-written

`brands/<id>.json` declares every colour, radius and the font stack (light + dark maps). A
generator emits `brand.css` as CSS custom properties. Hand-written CSS contains **no colour
literal** - new semantic colours (a danger red, an ok green) are added to the brand JSONs and the
generator, then consumed as `var(--danger)`.

## The audit is a test

A contrast test loads every brand JSON and checks WCAG AA in both themes (3:1 borders, 4.5:1
body text). **Fix the colour, not the threshold** - the test has already caught real failures.
Regenerate tokens after editing a brand, then re-run.

## Theming without a flash

The generator also rewrites the host page's `theme-color` meta and title, so an installed PWA
matches. App-shell boot markup in the host HTML stays brand-neutral on purpose (it is shared by
every brand build) - do not hardcode a brand colour into shared boot files.

## Specificity coexistence

Generated tokens + a hand-written structural sheet coexist: the structural sheet may contain
`#app button`-style element rules (a legacy specificity hack). Component rules that must win go
next to those rules in the same sheet - `:global(#app) .foo` in a scoped block compiles to a
bare `#app` rule that lands on the app root. See the docs-hygiene skill for how the sheet is
migrated to scoped styles one component at a time.

## In code

In a JS or TS app, import these from the published packages (earcanjos-development/form-engine, framework-free) instead of writing them again. The package is the code; this skill is the why. Each subpath import pulls in only that module.

- `@earcanjos/form-core/contrast`: `contrastRatio`, `meetsContrast`, `AA_NORMAL_TEXT` (4.5), `AA_LARGE_TEXT` (3), `AUDITED_PAIRS` (the token pairs the audit checks)
