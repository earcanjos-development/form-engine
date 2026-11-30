---
name: earcanjos-branching-forms
description: Use when forms show or hide questions based on earlier answers - reactive visible-set computation, DOM-removal vs hiding, validation against the visible set, and keeping multi-language option order stable.
---

# Branching forms: compute what the responder sees

## The visible set is a computed, not a DOM state

`visible = computed(() => getVisibleQuestions(survey, answers))` - answering a question
recomputes the set and Vue re-renders. Key questions by id so an unrelated reveal never rebuilds
a field the user is typing in.

## Remove, do not hide

Hidden questions are **removed from the DOM**, not `hidden`. A hidden input still holds a value
and still gets submitted; a removed one is gone. Forced by a test that asserts absence.

## Validate against the visible set only

A required question that branching hid can never be answered - validating against the whole
template makes submission impossible. Validate required+unanswered among the *visible* set,
and remember image-type questions store their answer as attachments, not in the answers map.

## Option order is an API (multi-language forms)

Translating a form means one file per language with the SAME options in the SAME order: answers
round-trip through the option **index** (labels differ, order does not). Reordering one locale's
options silently corrupts answers on language switch - and no test can catch it. Enforce parity
with a template test (same ids, same option counts, same order) and document the rule where
authors will see it.

## Progress that agrees with the screen

Progress bars counting the whole template hover at 70% forever when branching hides half the
questions. Use the visible-set length as the denominator.

## In code

Published by earcanjos-development/form-engine (framework-free): `@earcanjos/form-core/branching`, `/answers` and `/locale-answers`.
Their functions and limits are listed in form-engine's `llms.txt` and in each
package's `README.md`: import them, do not write them again. This skill says
why the pattern matters; the package is the code and documents itself.

## Web platform guidance

Before writing the browser code, check current guidance for form controls, `hidden` vs removed elements and accessible validation with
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
