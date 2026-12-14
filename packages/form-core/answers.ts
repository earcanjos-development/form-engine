import type { Question } from "@earcanjos/form-types";
import { assertNever } from "./assert-never.js";

// ---------------------------------------------------------------------------
// L1 — locale-neutral number parse / format
// ---------------------------------------------------------------------------

/**
 * Parse a user-typed decimal string using the given locale's conventions.
 *
 * Derives the decimal separator (and strips grouping separators) from
 * `Intl.NumberFormat(locale).formatToParts` — no hardcoded `pt`/`en` branch.
 *
 * Returns `undefined` when the draft is blank or does not parse to a finite
 * number (e.g. trailing locale separator like "1," keeps the draft alive in
 * the UI but is not yet a number).
 */
export function parseLocalizedNumber(raw: string, locale: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  const parts = new Intl.NumberFormat(locale, { useGrouping: false }).formatToParts(1.5);
  const decimalSep = parts.find((p) => p.type === "decimal")?.value ?? ".";

  const groupParts = new Intl.NumberFormat(locale, { useGrouping: true }).formatToParts(1000);
  const groupSep = groupParts.find((p) => p.type === "group")?.value;

  if (trimmed.endsWith(decimalSep)) {
    return undefined;
  }

  // Split at the LAST decimal separator to separate integer from fractional
  // part, strip group separators from each, then recombine with "."
  const lastDecimal = trimmed.lastIndexOf(decimalSep);
  let integerPart: string;
  let fractionalPart: string;

  if (lastDecimal === -1) {
    integerPart = trimmed;
    fractionalPart = "";
  } else {
    integerPart = trimmed.slice(0, lastDecimal);
    fractionalPart = trimmed.slice(lastDecimal + 1);
  }

  if (groupSep) {
    // split/join instead of replaceAll: tsconfig lib is ES2020 (replaceAll is ES2021).
    integerPart = integerPart.split(groupSep).join("");
    fractionalPart = fractionalPart.split(groupSep).join("");
  }

  const normalised = fractionalPart.length > 0 ? `${integerPart}.${fractionalPart}` : integerPart;

  const value = Number(normalised);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  return value;
}

/**
 * Format a finite number using the given locale conventions.
 *
 * No grouping in the editing field (the UI keeps it clean while typing);
 * used for display / blur / committed value formatting.
 */
export function formatLocalizedNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 20,
  }).format(value);
}

// ---------------------------------------------------------------------------
// L1 — ISO calendar date validation
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Answer semantics
// ---------------------------------------------------------------------------

// An answer "counts" when the responder gave something: a non-blank string, a
// non-empty array, or any other non-null value — `false` IS an answer to a
// yes/no question. `undefined`/`null`/whitespace mean unanswered. `0` is a
// valid numeric answer. ProgressBar and the submit validation must agree on
// this, so it lives here once.
export function hasAnswerValue(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return true;
}

// ---------------------------------------------------------------------------
// The same rule, input direction: what a text-like field stores
// ---------------------------------------------------------------------------

/** An empty field is *unanswered*, not an empty-string answer. */
export function nonEmptyToAnswer(next: string): unknown {
  return next.length > 0 ? next : undefined;
}

/** Whitespace-only text is also not an answer. The trim is a check — the draft is stored as typed. */
export function trimmedToAnswer(next: string): unknown {
  return next.trim().length > 0 ? next : undefined;
}

/**
 * The stored answer as an input value: an absent answer is "", never
 * "undefined" — the mirror of blank-is-unanswered on the way back out. A
 * consumer wraps it in whatever reactivity its framework provides.
 */
export function answerAsInputValue(value: unknown): string {
  return value !== undefined && value !== null ? String(value) : "";
}

// Counts live in one state line per file and prose never quotes them, so a
// dirty-check must not depend on key order: a locale swap rebuilds the answers
// object and can reorder keys without changing a single value. Sort object
// keys during serialization; arrays keep their order (capture order matters).
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item) => {
    if (item instanceof Object && !Array.isArray(item)) {
      return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
    }
    return item;
  });
}

// How many required questions — among the ones branching actually shows — have
// no answer yet. Called from the submit path, which uses the *visible* set.
// Image questions store their "answer" as attachments, not in `answers`, so a
// required image question is answered when its attachment array is non-empty.
//
// L1 semantics: `0` and `false` ARE answers. A valid YYYY-MM-DD string and a
// finite number (including `0`) are answers. Blank/whitespace strings are NOT.
// Hidden required questions do not count (caller passes the visible set).
export function countMissingRequired(
  questions: Question[],
  answers: Record<string, unknown>,
  images: Record<string, unknown[]> = {},
): number {
  return questions.filter((question) => {
    if (!question.required) {
      return false;
    }
    return isRequiredQuestionMissing(question, answers, images);
  }).length;
}

function isRequiredQuestionMissing(
  question: Question,
  answers: Record<string, unknown>,
  images: Record<string, unknown[]>,
): boolean {
  switch (question.type) {
    case "image":
      return hasNoAttachments(images, question.id);
    case "text":
    case "multiple-choice":
    case "checkbox":
    case "multi":
    case "number":
    case "date":
    case "textarea":
      return !hasAnswerValue(answers[question.id]);
    default:
      return assertNever(question.type);
  }
}

function hasNoAttachments(images: Record<string, unknown[]>, questionId: string): boolean {
  return (images[questionId] ?? []).length === 0;
}
