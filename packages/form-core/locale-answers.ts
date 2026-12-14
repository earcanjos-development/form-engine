import type { Question, SurveyDefinition } from "@earcanjos/form-types";
import { assertNever } from "./assert-never.js";

// A pt<->en survey swap keeps the same session, but option *labels* differ
// between locales while their order does not. So a `multiple-choice` answer
// round-trips through its option index, and a `multi` selection does the
// same element-wise; every other answer type carries over unchanged. A
// value that is not in the source options (the `allowNewValues` escape
// hatch) is carried across verbatim.
export function remapAnswersToSurvey(
  source: SurveyDefinition,
  target: SurveyDefinition,
  answers: Record<string, unknown>,
): Record<string, unknown> {
  const remapped: Record<string, unknown> = {};

  for (const [questionId, value] of Object.entries(answers)) {
    if (value === undefined) {
      continue;
    }

    const sourceQuestion = source.questions.find((question) => question.id === questionId);
    const targetQuestion = target.questions.find((question) => question.id === questionId);

    if (!targetQuestion) {
      continue;
    }

    const mapped = remapAnswer(sourceQuestion, targetQuestion, value);
    if (mapped !== undefined) {
      remapped[questionId] = mapped;
    }
  }

  return remapped;
}

/** One answer across the locale swap: the remapped value, or undefined when
 *  nothing honest survives — the caller then drops the key. */
function remapAnswer(
  sourceQuestion: Question | undefined,
  targetQuestion: Question,
  value: unknown,
): unknown {
  switch (targetQuestion.type) {
    case "multiple-choice":
      return remapChoice(sourceQuestion, targetQuestion, value);
    case "multi":
      return remapMultiAnswer(sourceQuestion, targetQuestion, value);
    case "text":
    case "checkbox":
    case "image":
    case "number":
    case "date":
    case "textarea":
      return value;
    default:
      return assertNever(targetQuestion.type);
  }
}

function remapChoice(
  sourceQuestion: Question | undefined,
  targetQuestion: Question,
  value: unknown,
): unknown {
  if (sourceQuestion?.type !== "multiple-choice") {
    return value;
  }
  return entryByIndex(sourceQuestion, targetQuestion, value);
}

function remapMultiAnswer(
  sourceQuestion: Question | undefined,
  targetQuestion: Question,
  value: unknown,
): unknown {
  if (sourceQuestion?.type !== "multi") {
    return value;
  }
  // Not the selection array a multi answer should be — carry it across
  // rather than inventing structure the source never had.
  if (!Array.isArray(value)) {
    return value;
  }
  return remapSelection(sourceQuestion, targetQuestion, value);
}

/**
 * Every entry of a multi selection through its option index. undefined when
 * a non-empty selection lost every entry (the multiple-choice drop rule,
 * array form); a deliberate empty selection stays empty.
 */
function remapSelection(
  sourceQuestion: Question,
  targetQuestion: Question,
  value: unknown[],
): unknown[] | undefined {
  const selection = value
    .map((entry) => entryByIndex(sourceQuestion, targetQuestion, entry))
    .filter((entry) => entry !== undefined);
  return selection.length > 0 || value.length === 0 ? selection : undefined;
}

/**
 * One answer entry through its option index: the target's label at the
 * same index, the entry itself when it is a custom value (`allowNewValues`),
 * or undefined when the target dropped that option slot — never silently
 * relabelling an entry with the wrong option.
 */
function entryByIndex(
  sourceQuestion: Question,
  targetQuestion: Question,
  entry: unknown,
): unknown {
  const index = (sourceQuestion.options ?? []).indexOf(String(entry));
  if (index < 0) {
    return entry;
  }
  const targetOptions = targetQuestion.options ?? [];
  return index < targetOptions.length ? targetOptions[index] : undefined;
}
