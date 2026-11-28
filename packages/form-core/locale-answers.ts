import type { SurveyDefinition } from "@earcanjos/form-types";

// A pt<->en survey swap keeps the same session, but option *labels* differ
// between locales while their order does not. So a `multiple-choice` answer
// round-trips through its option index; every other answer type carries over
// unchanged. A value that is not in the source options (the `allowNewValues`
// escape hatch) is carried across verbatim.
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

    if (sourceQuestion?.type === "multiple-choice" && targetQuestion.type === "multiple-choice") {
      const sourceOptions = sourceQuestion.options ?? [];
      const targetOptions = targetQuestion.options ?? [];
      const index = sourceOptions.indexOf(String(value));

      if (index >= 0) {
        if (index < targetOptions.length) {
          remapped[questionId] = targetOptions[index];
        }
        continue;
      }

      // Not a listed option: a custom value from `allowNewValues`. Keep it.
      remapped[questionId] = value;
      continue;
    }

    remapped[questionId] = value;
  }

  return remapped;
}
