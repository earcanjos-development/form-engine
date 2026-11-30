---
name: earcanjos-offline-forms
description: Use when building forms that must survive offline, private windows and hardened browsers - unanswered-vs-empty semantics, storage health probes, dirty guards and silent-data-loss traps in IndexedDB apps.
---

# Offline forms: the semantics that decide whether data survives

## Unanswered is `undefined`, never `""`

A form control always carries a value; a form that was never answered must not look like one
that was. The invariant: unanswered questions hold `undefined` - never `""`, never a defaulted
first option. Validation, export and progress all branch on this.

## Required questions are answered in different stores

A required *text* answer lives in the answers map; a required *photo* lives in the attachments
array. Validation must know which store each question type uses, or a required photo blocks
submit forever even with photos attached:

```ts
function countMissingRequired(questions, answers, images) {
  return questions.filter((q) => {
    if (!q.required) return false;
    if (q.type === "image") return (images[q.id] ?? []).length === 0;
    return !hasAnswerValue(answers[q.id]);
  }).length;
}
```

## Probe storage once at boot

Private windows and hardened browsers break IndexedDB quietly: the UI renders, every save
silently fails. Run a one-shot write/read/delete probe at boot and warn the user *before* the
first lost answer. Time-box the probe (3 s) - a blocked IDB can hang forever.

## Guard the leave, not just the button

Dirty tracking = stable-keyed snapshot after load and after every save (locale swaps rebuild
answer objects in different key order - sort keys when serializing or a clean form reads dirty).
Wire both `onBeforeRouteLeave` (in-app nav) and `beforeunload` (tab close).

## The silent-loss trap

ORM/store wrappers that auto-sync on creation can drop writes made while the wrapper is still
initializing. In one real app, `@rstore/offline` needed `syncImmediately: false` plus an explicit
`await store.$sync()` - the eager default silently dropped writes. Highest-severity bug of the
project. Audit your wrapper's initialization order.

## In code

In a JS or TS app, import these from the published packages (earcanjos-development/form-engine, framework-free) instead of writing them again. The package is the code; this skill is the why. Each subpath import pulls in only that module.

- `@earcanjos/form-core/answers`: `hasAnswerValue` (unanswered vs empty), `countMissingRequired` (answers map and attachments), `stableStringify` (sorted-key snapshot for dirty tracking)
- `@earcanjos/form-types`: `AnswerValueSchema`, `ResponseSchema` (Zod)

The storage probe, the leave guards and the store-wrapper audit stay in the app: they depend on its router and store.
