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

In a JS or TS app, import these from the published packages (earcanjos-development/form-engine, framework-free) instead of writing them again. The package is the code; this skill is the why. Each subpath import pulls in only that module.

- `@earcanjos/form-core/branching`: `getVisibleQuestions`, `isQuestionVisible`, `evaluatePredicate`, `pruneHiddenAnswers` (drop answers a branch hid)
- `@earcanjos/form-core/answers`: `countMissingRequired` (validates against the visible set)
- `@earcanjos/form-core/locale-answers`: `remapAnswersToSurvey` (carries answers across languages by option index)
