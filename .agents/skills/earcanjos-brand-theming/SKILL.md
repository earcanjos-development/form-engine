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

Published by earcanjos-development/form-engine (framework-free): `@earcanjos/form-core/contrast`.
Their functions and limits are listed in form-engine's `llms.txt` and in each
package's `README.md`: import them, do not write them again. This skill says
why the pattern matters; the package is the code and documents itself.

The token generator stays in the app: it depends on its brand files and build.

## Web platform guidance

Before writing the browser code, check current guidance for CSS custom properties, colour, dark mode and `theme-color` with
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
