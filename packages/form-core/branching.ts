import {
  Question,
  Predicate,
  SurveyDefinition,
  type LegacyCondition,
  type PredicateOperator,
} from "@earcanjos/form-types";

type Answers = Record<string, unknown>;

type OperatorCondition = {
  $eq?: unknown;
  $ne?: unknown;
  $gt?: number;
  $lt?: number;
  $gte?: number;
  $lte?: number;
  $in?: readonly unknown[];
};

const OPERATOR_KEYS = new Set(["$eq", "$ne", "$gt", "$lt", "$gte", "$lte", "$in"]);
const MAX_PREDICATE_DEPTH = 32;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOperatorCondition = (value: unknown): value is OperatorCondition => {
  if (!isRecord(value)) {
    return false;
  }

  return Object.keys(value).some((key) => OPERATOR_KEYS.has(key));
};

const isNumber = (value: unknown): value is number => typeof value === "number";

// ---------------------------------------------------------------------------
// L2 — type guard: Predicate AST vs legacy condition
// ---------------------------------------------------------------------------

export function isPredicate(value: unknown): value is Predicate {
  if (!isRecord(value)) {
    return false;
  }
  return "all" in value || "any" in value || "not" in value || "questionId" in value;
}

// ---------------------------------------------------------------------------
// L2 — recursive Predicate AST evaluator
// ---------------------------------------------------------------------------

function evalLeaf(
  questionId: string,
  op: PredicateOperator,
  value: unknown,
  answers: Answers,
  depth: number,
): boolean {
  if (depth > MAX_PREDICATE_DEPTH) {
    return false;
  }
  const actual = answers[questionId];
  if (actual === undefined) {
    return false;
  }
  return evalOperator(actual, op, value);
}

function evalOperator(actual: unknown, op: PredicateOperator, value: unknown): boolean {
  switch (op) {
    case "eq":
      return actual === value;
    case "ne":
      return actual !== value;
    case "gt":
      return isNumber(actual) && isNumber(value) && actual > value;
    case "lt":
      return isNumber(actual) && isNumber(value) && actual < value;
    case "gte":
      return isNumber(actual) && isNumber(value) && actual >= value;
    case "lte":
      return isNumber(actual) && isNumber(value) && actual <= value;
    case "in":
      return Array.isArray(value) && value.includes(actual);
  }
}

/**
 * Evaluate a recursive Predicate AST against answers.
 *
 * - `all: []` → true (conjunction identity)
 * - `any: []` → false (disjunction identity)
 * - undefined answer never satisfies a leaf, including `ne`
 * - max depth 32 (bounded by schema + runtime guard)
 */
export function evaluatePredicate(predicate: Predicate, answers: Answers, depth = 0): boolean {
  if (depth >= MAX_PREDICATE_DEPTH) {
    return false;
  }

  if ("all" in predicate) {
    return predicate.all.every((p) => evaluatePredicate(p, answers, depth + 1));
  }
  if ("any" in predicate) {
    return predicate.any.some((p) => evaluatePredicate(p, answers, depth + 1));
  }
  if ("not" in predicate) {
    return !evaluatePredicate(predicate.not, answers, depth + 1);
  }

  // leaf
  return evalLeaf(predicate.questionId, predicate.op, predicate.value, answers, depth + 1);
}

// ---------------------------------------------------------------------------
// Legacy condition evaluator (schemaVersion absent/1) — compat facade
// ---------------------------------------------------------------------------

const evaluateOperatorCondition = (actual: unknown, operators: OperatorCondition): boolean => {
  if (actual === undefined) {
    return false;
  }

  if (operators.$eq !== undefined && actual !== operators.$eq) {
    return false;
  }

  if (operators.$ne !== undefined && actual === operators.$ne) {
    return false;
  }

  if (operators.$gt !== undefined && (!isNumber(actual) || actual <= operators.$gt)) {
    return false;
  }

  if (operators.$lt !== undefined && (!isNumber(actual) || actual >= operators.$lt)) {
    return false;
  }

  if (operators.$gte !== undefined && (!isNumber(actual) || actual < operators.$gte)) {
    return false;
  }

  if (operators.$lte !== undefined && (!isNumber(actual) || actual > operators.$lte)) {
    return false;
  }

  if (operators.$in !== undefined && !operators.$in.includes(actual)) {
    return false;
  }

  return true;
};

export const evaluateCondition = (showIf: object | null | undefined, answers: object): boolean => {
  const normalizedAnswers: Answers = isRecord(answers) ? answers : {};

  if (!isRecord(showIf) || Object.keys(showIf).length === 0) {
    return true;
  }

  const andCondition = showIf.$and;
  if (Array.isArray(andCondition)) {
    return andCondition.every((subCondition) =>
      evaluateCondition(isRecord(subCondition) ? subCondition : null, normalizedAnswers),
    );
  }

  const orCondition = showIf.$or;
  if (Array.isArray(orCondition)) {
    return orCondition.some((subCondition) =>
      evaluateCondition(isRecord(subCondition) ? subCondition : null, normalizedAnswers),
    );
  }

  return Object.entries(showIf).every(([questionId, expected]) => {
    const actual = normalizedAnswers[questionId];

    if (isOperatorCondition(expected)) {
      return evaluateOperatorCondition(actual, expected);
    }

    if (actual === undefined) {
      return false;
    }

    return actual === expected;
  });
};

// ---------------------------------------------------------------------------
// L2 — unified show/hide evaluator
// ---------------------------------------------------------------------------

function evaluateConditionOrPredicate(
  condition: Predicate | LegacyCondition | undefined,
  answers: Answers,
): boolean {
  if (condition === undefined) {
    return true;
  }
  if (isPredicate(condition)) {
    return evaluatePredicate(condition, answers);
  }
  return evaluateCondition(condition, answers);
}

/**
 * Visibility = showIf (true when absent) AND NOT hideIf (true when absent).
 */
export function isQuestionVisible(question: Question, answers: Answers): boolean {
  const shown = evaluateConditionOrPredicate(question.showIf, answers);
  const hidden =
    question.hideIf !== undefined && evaluateConditionOrPredicate(question.hideIf, answers);
  return shown && !hidden;
}

// ---------------------------------------------------------------------------
// Public API — visible questions + pruning
// ---------------------------------------------------------------------------

export const getVisibleQuestions = (survey: SurveyDefinition, answers: object): Question[] =>
  survey.questions.filter((question) => isQuestionVisible(question, answers as Answers));

/**
 * One pruning pass: the answers restricted to the questions that are visible
 * against them, and nothing else. A single pass is NOT the fixed point — a
 * pruned answer can hide the questions it controlled, so callers repeat the
 * pass against its own output.
 *
 * Termination invariant: `kept` only ever holds keys `answers` already held,
 * so each pass either drops at least one answer or returns an equal-sized
 * subset — the answer set only shrinks, so repeating the pass ends within at
 * most `Object.keys(answers).length` rounds at the fixed point.
 */
export function visibleAnswersOnce(
  questions: Question[],
  answers: Record<string, unknown>,
): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const question of questions) {
    if (question.id in answers && isQuestionVisible(question, answers)) {
      kept[question.id] = answers[question.id];
    }
  }
  return kept;
}

/**
 * Remove answers and attachments for questions that are currently hidden.
 * Pure function — returns new objects, does not mutate inputs.
 * Called on save (PLAN #10), so what is stored matches what the surveyor saw.
 *
 * Repeats `visibleAnswersOnce` until nothing changes: a pruned answer can
 * hide the questions it controlled, so visibility is re-read against the
 * answers that remain.
 */
export function pruneHiddenAnswers(
  questions: Question[],
  answers: Record<string, unknown>,
  images: Record<string, unknown[]> = {},
): {
  answers: Record<string, unknown>;
  images: Record<string, unknown[]>;
} {
  let current = answers;
  for (;;) {
    const kept = visibleAnswersOnce(questions, current);
    if (Object.keys(kept).length === Object.keys(current).length) {
      break;
    }
    current = kept;
  }

  const cleanedAnswers: Record<string, unknown> = {};
  const cleanedImages: Record<string, unknown[]> = {};
  for (const question of questions) {
    if (isQuestionVisible(question, current)) {
      if (question.id in current) {
        cleanedAnswers[question.id] = current[question.id];
      }
      if (question.id in images) {
        cleanedImages[question.id] = images[question.id];
      }
    }
  }

  return { answers: cleanedAnswers, images: cleanedImages };
}
