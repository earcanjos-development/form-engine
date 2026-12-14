import { describe, it, expect } from "vitest";
import {
  evaluateCondition,
  evaluatePredicate,
  getVisibleQuestions,
  isPredicate,
  isQuestionVisible,
  pruneHiddenAnswers,
  visibleAnswersOnce,
} from "./branching";
import { Question, Predicate, SurveyDefinition } from "@earcanjos/form-types";

describe("Task #4: Branching Logic Engine", () => {
  describe("evaluateCondition", () => {
    it("should handle simple equality", () => {
      const answers = { q1: "yes" };
      expect(evaluateCondition({ q1: "yes" }, answers)).toBe(true);
      expect(evaluateCondition({ q1: "no" }, answers)).toBe(false);
    });

    it("should handle boolean values", () => {
      const answers = { q5: true };
      expect(evaluateCondition({ q5: true }, answers)).toBe(true);
      expect(evaluateCondition({ q5: false }, answers)).toBe(false);
    });

    it("should handle numeric comparisons", () => {
      const answers = { q6: 15 };
      expect(evaluateCondition({ q6: { $gt: 10 } }, answers)).toBe(true);
      expect(evaluateCondition({ q6: { $lt: 20 } }, answers)).toBe(true);
      expect(evaluateCondition({ q6: { $eq: 15 } }, answers)).toBe(true);
    });

    it("should handle AND conditions", () => {
      const answers = { q1: "house", q2: true };
      const condition = { $and: [{ q1: "house" }, { q2: true }] };
      expect(evaluateCondition(condition, answers)).toBe(true);

      const failCondition = { $and: [{ q1: "house" }, { q2: false }] };
      expect(evaluateCondition(failCondition, answers)).toBe(false);
    });

    it("should handle OR conditions", () => {
      const answers = { q3: "a" };
      const condition = { $or: [{ q3: "a" }, { q3: "b" }] };
      expect(evaluateCondition(condition, answers)).toBe(true);
    });

    it("should handle nested conditions", () => {
      const answers = { q1: "yes", q2: 10, q3: "option" };
      const complex = {
        $and: [{ q1: "yes" }, { $or: [{ q2: { $gt: 5 } }, { q3: "other" }] }],
      };
      expect(evaluateCondition(complex, answers)).toBe(true);
    });

    it("should handle missing answers", () => {
      const answers = {};
      expect(evaluateCondition({ q1: "yes" }, answers)).toBe(false);
    });
  });

  describe("getVisibleQuestions", () => {
    it("should return all questions with no branching", () => {
      const survey: SurveyDefinition = {
        id: "s1",
        version: "1.0.0",
        title: "Test",
        description: "Test",
        questions: [
          { id: "q1", type: "text", label: "Q1", required: true },
          { id: "q2", type: "text", label: "Q2", required: false },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const visible = getVisibleQuestions(survey, {});
      expect(visible.length).toBe(2);
    });

    it("should hide questions when showIf is false", () => {
      const survey: SurveyDefinition = {
        id: "s1",
        version: "1.0.0",
        title: "Test",
        description: "Test",
        questions: [
          { id: "q1", type: "text", label: "Q1", required: true },
          {
            id: "q2",
            type: "text",
            label: "Q2 (conditional)",
            required: false,
            showIf: { q1: "yes" },
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const visible = getVisibleQuestions(survey, { q1: "no" });
      expect(visible.length).toBe(1);
      expect(visible[0].id).toBe("q1");
    });

    it("should show questions when showIf is true", () => {
      const survey: SurveyDefinition = {
        id: "s1",
        version: "1.0.0",
        title: "Test",
        description: "Test",
        questions: [
          { id: "q1", type: "checkbox", label: "Commerce nearby?", required: true },
          {
            id: "q1a",
            type: "text",
            label: "Phone number",
            required: false,
            showIf: { q1: true },
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const visible = getVisibleQuestions(survey, { q1: true });
      expect(visible.length).toBe(2);
    });

    it("should handle multiple branching levels", () => {
      const survey: SurveyDefinition = {
        id: "s1",
        version: "1.0.0",
        title: "Test",
        description: "Test",
        questions: [
          { id: "q1", type: "checkbox", label: "Q1", required: true },
          {
            id: "q2",
            type: "text",
            label: "Q2",
            required: false,
            showIf: { q1: true },
          },
          {
            id: "q3",
            type: "text",
            label: "Q3",
            required: false,
            showIf: { q2: "specific" },
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const visible1 = getVisibleQuestions(survey, { q1: true, q2: "other" });
      expect(visible1.map((q) => q.id)).toEqual(["q1", "q2"]);

      const visible2 = getVisibleQuestions(survey, { q1: true, q2: "specific" });
      expect(visible2.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);
    });
  });
});

// ---------------------------------------------------------------------------
// Batch B3 — L2 predicate AST + pruning
// ---------------------------------------------------------------------------

describe("isPredicate", () => {
  it("identifies all/any/not/leaf predicates", () => {
    expect(isPredicate({ all: [] })).toBe(true);
    expect(isPredicate({ any: [] })).toBe(true);
    expect(isPredicate({ not: { questionId: "q", op: "eq", value: true } })).toBe(true);
    expect(isPredicate({ questionId: "q", op: "eq", value: "x" })).toBe(true);
  });

  it("rejects legacy conditions", () => {
    expect(isPredicate({ q1: "yes" })).toBe(false);
    expect(isPredicate({ $and: [{ q1: "yes" }] })).toBe(false);
    expect(isPredicate(null)).toBe(false);
    expect(isPredicate(undefined)).toBe(false);
  });
});

describe("evaluatePredicate", () => {
  it("evaluates leaf eq/ne/gt/lt/gte/lte/in", () => {
    const answers = { q1: "House", q2: 50, q3: "red" };
    expect(evaluatePredicate({ questionId: "q1", op: "eq", value: "House" }, answers)).toBe(true);
    expect(evaluatePredicate({ questionId: "q1", op: "ne", value: "House" }, answers)).toBe(false);
    expect(evaluatePredicate({ questionId: "q2", op: "gt", value: 40 }, answers)).toBe(true);
    expect(evaluatePredicate({ questionId: "q2", op: "lt", value: 60 }, answers)).toBe(true);
    expect(evaluatePredicate({ questionId: "q2", op: "gte", value: 50 }, answers)).toBe(true);
    expect(evaluatePredicate({ questionId: "q2", op: "lte", value: 50 }, answers)).toBe(true);
    expect(evaluatePredicate({ questionId: "q3", op: "in", value: ["red", "blue"] }, answers)).toBe(
      true,
    );
    expect(
      evaluatePredicate({ questionId: "q3", op: "in", value: ["green", "blue"] }, answers),
    ).toBe(false);
  });

  it("returns false for undefined answers on any operator including ne", () => {
    const answers = {};
    expect(evaluatePredicate({ questionId: "missing", op: "eq", value: "x" }, answers)).toBe(false);
    expect(evaluatePredicate({ questionId: "missing", op: "ne", value: "x" }, answers)).toBe(false);
  });

  it("all [] is true (conjunction identity)", () => {
    expect(evaluatePredicate({ all: [] }, {})).toBe(true);
  });

  it("any [] is false (disjunction identity)", () => {
    expect(evaluatePredicate({ any: [] }, {})).toBe(false);
  });

  it("all requires every predicate true", () => {
    const answers = { q1: "House", q2: true };
    expect(
      evaluatePredicate(
        {
          all: [
            { questionId: "q1", op: "eq", value: "House" },
            { questionId: "q2", op: "eq", value: true },
          ],
        },
        answers,
      ),
    ).toBe(true);
    expect(
      evaluatePredicate(
        {
          all: [
            { questionId: "q1", op: "eq", value: "House" },
            { questionId: "q2", op: "eq", value: false },
          ],
        },
        answers,
      ),
    ).toBe(false);
  });

  it("any requires at least one predicate true", () => {
    const answers = { q1: "House", q2: false };
    expect(
      evaluatePredicate(
        {
          any: [
            { questionId: "q1", op: "eq", value: "House" },
            { questionId: "q2", op: "eq", value: true },
          ],
        },
        answers,
      ),
    ).toBe(true);
    expect(
      evaluatePredicate(
        {
          any: [
            { questionId: "q1", op: "eq", value: "Apartment" },
            { questionId: "q2", op: "eq", value: true },
          ],
        },
        answers,
      ),
    ).toBe(false);
  });

  it("not negates", () => {
    const answers = { q1: "yes" };
    expect(evaluatePredicate({ not: { questionId: "q1", op: "eq", value: "yes" } }, answers)).toBe(
      false,
    );
    expect(evaluatePredicate({ not: { questionId: "q1", op: "eq", value: "no" } }, answers)).toBe(
      true,
    );
  });

  it("nests all/any/not", () => {
    const answers = { q1: "House", q2: true, q3: 100 };
    expect(
      evaluatePredicate(
        {
          all: [
            { questionId: "q1", op: "eq", value: "House" },
            {
              any: [
                { questionId: "q2", op: "eq", value: true },
                { questionId: "q3", op: "gte", value: 200 },
              ],
            },
          ],
        },
        answers,
      ),
    ).toBe(true);
  });

  it("blocks evaluation at depth 32", () => {
    let deep: Predicate = { questionId: "q1", op: "eq", value: true };
    for (let i = 0; i < 32; i++) {
      deep = { not: deep };
    }
    const result = evaluatePredicate(deep, { q1: true });
    expect(typeof result).toBe("boolean");
  });
});

describe("isQuestionVisible (showIf AND NOT hideIf)", () => {
  const makeQuestion = (overrides: Partial<Question>): Question => ({
    id: "q",
    type: "text",
    label: "Q",
    required: false,
    ...overrides,
  });

  it("no showIf + no hideIf → visible", () => {
    expect(isQuestionVisible(makeQuestion({}), { q: "x" })).toBe(true);
  });

  it("showIf true → visible", () => {
    expect(
      isQuestionVisible(makeQuestion({ showIf: { questionId: "q0", op: "eq", value: "yes" } }), {
        q0: "yes",
      }),
    ).toBe(true);
  });

  it("showIf false → hidden", () => {
    expect(
      isQuestionVisible(makeQuestion({ showIf: { questionId: "q0", op: "eq", value: "yes" } }), {
        q0: "no",
      }),
    ).toBe(false);
  });

  it("hideIf true → hidden", () => {
    expect(
      isQuestionVisible(makeQuestion({ hideIf: { questionId: "q0", op: "eq", value: true } }), {
        q0: true,
      }),
    ).toBe(false);
  });

  it("hideIf false → visible", () => {
    expect(
      isQuestionVisible(makeQuestion({ hideIf: { questionId: "q0", op: "eq", value: true } }), {
        q0: false,
      }),
    ).toBe(true);
  });

  it("showIf true + hideIf true → hidden (hide wins)", () => {
    expect(
      isQuestionVisible(
        makeQuestion({
          showIf: { questionId: "q0", op: "eq", value: "yes" },
          hideIf: { questionId: "q1", op: "eq", value: true },
        }),
        { q0: "yes", q1: true },
      ),
    ).toBe(false);
  });

  it("showIf true + hideIf false → visible", () => {
    expect(
      isQuestionVisible(
        makeQuestion({
          showIf: { questionId: "q0", op: "eq", value: "yes" },
          hideIf: { questionId: "q1", op: "eq", value: true },
        }),
        { q0: "yes", q1: false },
      ),
    ).toBe(true);
  });

  it("works with legacy showIf conditions", () => {
    expect(isQuestionVisible(makeQuestion({ showIf: { q0: "yes" } }), { q0: "yes" })).toBe(true);
    expect(isQuestionVisible(makeQuestion({ showIf: { q0: "yes" } }), { q0: "no" })).toBe(false);
  });
});

describe("getVisibleQuestions with hideIf", () => {
  it("applies showIf AND NOT hideIf", () => {
    const survey: SurveyDefinition = {
      id: "s1",
      version: "1.0.0",
      title: "Test",
      description: "Test",
      questions: [
        { id: "q1", type: "text", label: "Q1", required: false },
        { id: "q2", type: "text", label: "Q2", required: false, showIf: { q1: "yes" } },
        { id: "q3", type: "text", label: "Q3", required: false, hideIf: { q1: "yes" } },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const visible1 = getVisibleQuestions(survey, { q1: "yes" });
    expect(visible1.map((q) => q.id)).toEqual(["q1", "q2"]);

    const visible2 = getVisibleQuestions(survey, { q1: "no" });
    expect(visible2.map((q) => q.id)).toEqual(["q1", "q3"]);
  });
});

describe("pruneHiddenAnswers", () => {
  const questions: Question[] = [
    { id: "q1", type: "text", label: "Q1", required: false },
    { id: "q2", type: "text", label: "Q2", required: false, showIf: { q1: "yes" } },
    { id: "q3", type: "text", label: "Q3", required: false, hideIf: { q1: "yes" } },
  ];

  it("keeps answers for visible questions", () => {
    const answers = { q1: "yes", q2: "visible", q3: "hidden" };
    const images = { q2: [{ id: "a" }], q3: [{ id: "b" }] };
    const result = pruneHiddenAnswers(questions, answers, images);

    expect(result.answers).toEqual({ q1: "yes", q2: "visible" });
    expect(result.images).toEqual({ q2: [{ id: "a" }] });
  });

  it("does not mutate inputs", () => {
    const answers = { q1: "yes", q2: "keep", q3: "remove" };
    const original = { ...answers };
    pruneHiddenAnswers(questions, answers);
    expect(answers).toEqual(original);
  });

  it("returns empty when all hidden", () => {
    const result = pruneHiddenAnswers(questions, {});
    expect(result.answers).toEqual({});
    expect(result.images).toEqual({});
  });

  // A hidden question's answer must not keep its dependants visible: q2 is
  // hidden by q1, so q3 (shown by q2) is hidden too, even though the stale q2
  // answer still says "yes".
  it("prunes a chain of dependants once their controller is hidden", () => {
    const chain: Question[] = [
      { id: "q1", type: "text", label: "Q1", required: false },
      { id: "q2", type: "text", label: "Q2", required: false, showIf: { q1: "yes" } },
      { id: "q3", type: "text", label: "Q3", required: false, showIf: { q2: "yes" } },
    ];
    const result = pruneHiddenAnswers(
      chain,
      { q1: "no", q2: "yes", q3: "stale" },
      { q3: [{ id: "c" }] },
    );

    expect(result.answers).toEqual({ q1: "no" });
    expect(result.images).toEqual({});
  });

  it("handles missing images gracefully", () => {
    const result = pruneHiddenAnswers(questions, { q1: "yes", q2: "v" });
    expect(result.answers).toEqual({ q1: "yes", q2: "v" });
    expect(result.images).toEqual({});
  });
});

describe("visibleAnswersOnce", () => {
  it("drops a hidden question's answer in one pass", () => {
    const once: Question[] = [
      { id: "q1", type: "text", label: "Q1", required: false },
      { id: "q2", type: "text", label: "Q2", required: false, showIf: { q1: "yes" } },
    ];
    expect(visibleAnswersOnce(once, { q1: "no", q2: "stale" })).toEqual({ q1: "no" });
  });

  // One pass is deliberately not the fixed point: the stale q2 answer still
  // shows q3, so q3 survives here — pruneHiddenAnswers is what loops.
  it("keeps a dependant whose controller's stale answer still shows it", () => {
    const chain: Question[] = [
      { id: "q1", type: "text", label: "Q1", required: false },
      { id: "q2", type: "text", label: "Q2", required: false, showIf: { q1: "yes" } },
      { id: "q3", type: "text", label: "Q3", required: false, showIf: { q2: "yes" } },
    ];
    expect(visibleAnswersOnce(chain, { q1: "no", q2: "yes", q3: "stale" })).toEqual({
      q1: "no",
      q3: "stale",
    });
  });
});
