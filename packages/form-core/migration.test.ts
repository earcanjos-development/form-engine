import { describe, expect, it } from "vitest";
import type { Question, SurveyDefinition } from "@earcanjos/form-types";
import {
  detectSurveyMigration,
  diffSurveyQuestions,
  parseSurveySnapshot,
} from "./migration";

function question(overrides: Partial<Question> & { id: string }): Question {
  return {
    type: "text",
    label: overrides.id,
    required: false,
    ...overrides,
  };
}

function survey(questions: Question[], version = "1.0.0"): SurveyDefinition {
  return {
    id: "tpl",
    version,
    title: "T",
    description: "",
    questions,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
  };
}

function snapshot(questions: unknown[], version = "1.0.0"): Record<string, unknown> {
  return { id: "tpl", version, questions };
}

describe("diffSurveyQuestions matrix", () => {
  it("reports an added question when the current survey gains an id", () => {
    const saved = [question({ id: "q1" })];
    const current = [question({ id: "q1" }), question({ id: "q2", type: "number" })];

    const diff = diffSurveyQuestions(saved, current);

    expect(diff.added).toEqual(["q2"]);
    expect(diff.removed).toEqual([]);
    expect(diff.typeChanged).toEqual([]);
    expect(diff.optionsChanged).toEqual([]);
  });

  it("reports a removed question when the snapshot has an id the current survey lacks", () => {
    const saved = [question({ id: "q1" }), question({ id: "q9", type: "number" })];
    const current = [question({ id: "q1" })];

    const diff = diffSurveyQuestions(saved, current);

    expect(diff.removed).toEqual(["q9"]);
    expect(diff.added).toEqual([]);
  });

  it("reports a type change row with the from and to types", () => {
    const saved = [question({ id: "q1", type: "text" })];
    const current = [question({ id: "q1", type: "number" })];

    const diff = diffSurveyQuestions(saved, current);

    expect(diff.typeChanged).toEqual([{ id: "q1", from: "text", to: "number" }]);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.optionsChanged).toEqual([]);
  });

  it("reports an option change row with the from and to lists", () => {
    const saved = [question({ id: "q1", type: "multiple-choice", options: ["A", "B"] })];
    const current = [question({ id: "q1", type: "multiple-choice", options: ["A", "B", "C"] })];

    const diff = diffSurveyQuestions(saved, current);

    expect(diff.optionsChanged).toEqual([{ id: "q1", from: ["A", "B"], to: ["A", "B", "C"] }]);
  });

  it("treats an option re-order as a change — order carries index meaning", () => {
    const saved = [question({ id: "q1", type: "checkbox", options: ["A", "B"] })];
    const current = [question({ id: "q1", type: "checkbox", options: ["B", "A"] })];

    const diff = diffSurveyQuestions(saved, current);

    expect(diff.optionsChanged).toEqual([{ id: "q1", from: ["A", "B"], to: ["B", "A"] }]);
  });

  it("reports every row class in one pass when all four changes coexist", () => {
    const saved = [
      question({ id: "kept", type: "text" }),
      question({ id: "gone" }),
      question({ id: "retyped", type: "text" }),
      question({ id: "reoptioned", type: "checkbox", options: ["A"] }),
    ];
    const current = [
      question({ id: "kept", type: "text" }),
      question({ id: "new" }),
      question({ id: "retyped", type: "number" }),
      question({ id: "reoptioned", type: "checkbox", options: ["A", "B"] }),
    ];

    const diff = diffSurveyQuestions(saved, current);

    expect(diff.added).toEqual(["new"]);
    expect(diff.removed).toEqual(["gone"]);
    expect(diff.typeChanged).toEqual([{ id: "retyped", from: "text", to: "number" }]);
    expect(diff.optionsChanged).toEqual([{ id: "reoptioned", from: ["A"], to: ["A", "B"] }]);
  });

  it("returns empty rows for an identical survey", () => {
    const questions = [question({ id: "q1" }), question({ id: "q2", type: "date" })];

    expect(diffSurveyQuestions(questions, questions)).toEqual({
      added: [],
      removed: [],
      typeChanged: [],
      optionsChanged: [],
    });
  });
});

describe("detectSurveyMigration", () => {
  it("returns null when snapshot and current survey match structurally", () => {
    const current = survey([question({ id: "q1" })]);

    expect(detectSurveyMigration(snapshot([{ id: "q1", type: "text" }]), current)).toBeNull();
  });

  it("carries the from and to versions with the diff", () => {
    const current = survey([question({ id: "q2", type: "number" })], "2.0.0");

    const migration = detectSurveyMigration(
      snapshot([{ id: "q1", type: "text" }], "1.0.0"),
      current,
    );

    expect(migration).not.toBeNull();
    expect(migration!.fromVersion).toBe("1.0.0");
    expect(migration!.toVersion).toBe("2.0.0");
    expect(migration!.diff.removed).toEqual(["q1"]);
    expect(migration!.diff.added).toEqual(["q2"]);
  });

  it("never warns on a version-string-only change when questions are identical", () => {
    const current = survey([question({ id: "q1" })], "9.9.9");

    expect(
      detectSurveyMigration(snapshot([{ id: "q1", type: "text" }], "1.0.0"), current),
    ).toBeNull();
  });

  it("tolerates old instances with no snapshot, a wrong shape, or corrupt questions", () => {
    const current = survey([question({ id: "q1" })]);

    expect(detectSurveyMigration(undefined, current)).toBeNull();
    expect(detectSurveyMigration("garbage", current)).toBeNull();
    expect(detectSurveyMigration({ id: "tpl" }, current)).toBeNull();
    expect(detectSurveyMigration({ questions: "not-an-array" }, current)).toBeNull();
    expect(detectSurveyMigration({ questions: [null, 7, {}] }, current)).toBeNull();
  });

  it("reads diff-relevant fields and ignores everything else in a full survey snapshot", () => {
    const current = survey([question({ id: "q1", type: "number" })]);
    const fullSurveySnapshot = {
      ...survey([question({ id: "q1", type: "text" })], "1.2.3"),
      extraUnknownField: { nested: true },
    };

    const migration = detectSurveyMigration(fullSurveySnapshot, current);

    expect(migration).toEqual({
      fromVersion: "1.2.3",
      toVersion: "1.0.0",
      diff: {
        added: [],
        removed: [],
        typeChanged: [{ id: "q1", from: "text", to: "number" }],
        optionsChanged: [],
      },
    });
  });
});

describe("parseSurveySnapshot", () => {
  it("maps stored questions down to the diff shape, coercing options to strings", () => {
    const parsed = parseSurveySnapshot(
      snapshot([{ id: "q1", type: "multiple-choice", options: ["A", "B"], label: "ignored" }]),
    );

    expect(parsed).toEqual([{ id: "q1", type: "multiple-choice", options: ["A", "B"] }]);
  });

  it("returns null for anything that is not a record with a questions array", () => {
    expect(parseSurveySnapshot(null)).toBeNull();
    expect(parseSurveySnapshot([])).toBeNull();
    expect(parseSurveySnapshot({})).toBeNull();
  });
});
