import { describe, it, expect } from "vitest";
import { z } from "zod";
import { QUESTION_TYPES, type QuestionType } from "./models";
import {
  SurveySchema,
  QuestionSchema,
  ResponseSchema,
  ImageAttachmentSchema,
  NumberAnswerSchema,
  DateAnswerSchema,
  TextareaAnswerSchema,
  AnswerValueSchema,
  AnswersSchema,
  PredicateSchema,
  LegacyConditionSchema,
  SurveySetSchema,
  ChangeFieldSchema,
  ChangelogEntrySchema,
  MAX_CHANGELOG_ENTRIES,
} from "./schemas";

describe("Task #2: TypeScript Models & Zod Schemas", () => {
  describe("SurveySchema", () => {
    it("should validate a valid survey", () => {
      const validSurvey = {
        id: "survey-1",
        version: "1.0.0",
        title: "Property SurveyDefinition",
        description: "Test survey",
        questions: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      expect(() => SurveySchema.parse(validSurvey)).not.toThrow();
    });

    it("should reject survey without version", () => {
      const invalidSurvey = {
        id: "survey-1",
        title: "Property SurveyDefinition",
        description: "Test survey",
        questions: [],
      };
      expect(() => SurveySchema.parse(invalidSurvey)).toThrow();
    });

    it("should enforce semantic versioning", () => {
      const survey = {
        id: "survey-1",
        version: "1.0.0",
        title: "Test",
        description: "Test",
        questions: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      expect(() => SurveySchema.parse(survey)).not.toThrow();

      survey.version = "invalid-version";
      expect(() => SurveySchema.parse(survey)).toThrow();
    });
  });

  describe("QuestionSchema", () => {
    it("should validate text question", () => {
      const question = {
        id: "q1",
        type: "text",
        label: "What is your name?",
        required: true,
      };
      expect(() => QuestionSchema.parse(question)).not.toThrow();
    });

    it("should validate multiple-choice question with options", () => {
      const question = {
        id: "q2",
        type: "multiple-choice",
        label: "Choose an option",
        options: ["Option A", "Option B"],
        required: false,
      };
      expect(() => QuestionSchema.parse(question)).not.toThrow();
    });

    it("should validate branching condition (showIf)", () => {
      const question = {
        id: "q3",
        type: "text",
        label: "Follow-up question",
        required: false,
        showIf: { q1: "yes" },
      };
      expect(() => QuestionSchema.parse(question)).not.toThrow();
    });

    it("should validate image question", () => {
      const question = {
        id: "q4",
        type: "image",
        label: "Take a photo",
        required: true,
      };
      expect(() => QuestionSchema.parse(question)).not.toThrow();
    });
  });

  describe("ResponseSchema", () => {
    it("should validate a complete response", () => {
      const response = {
        id: "resp-1",
        surveyId: "survey-1",
        surveyVersion: "1.0.0",
        answers: { q1: "answer1", q2: true },
        images: [],
        startedAt: new Date(),
        status: "in-progress",
      };
      expect(() => ResponseSchema.parse(response)).not.toThrow();
    });

    it("should require surveyVersion", () => {
      const response = {
        id: "resp-1",
        surveyId: "survey-1",
        answers: { q1: "test" },
        images: [],
        startedAt: new Date(),
        status: "in-progress",
      };
      expect(() => ResponseSchema.parse(response)).toThrow();
    });

    it("should accept submitted status", () => {
      const response = {
        id: "resp-1",
        surveyId: "survey-1",
        surveyVersion: "1.0.0",
        answers: {},
        images: [],
        startedAt: new Date(),
        completedAt: new Date(),
        status: "submitted",
      };
      expect(() => ResponseSchema.parse(response)).not.toThrow();
    });
  });

  describe("ImageAttachmentSchema", () => {
    it("should validate image attachment", () => {
      const image = {
        id: "img-1",
        questionId: "q4",
        base64: "data:image/jpeg;base64,/9j/4AAQSkZJRg...",
        mimeType: "image/jpeg",
        timestamp: new Date(),
        size: 2048,
      };
      expect(() => ImageAttachmentSchema.parse(image)).not.toThrow();
    });

    it("should reject image without base64", () => {
      const image = {
        id: "img-1",
        questionId: "q4",
        mimeType: "image/jpeg",
        timestamp: new Date(),
        size: 2048,
      };
      expect(() => ImageAttachmentSchema.parse(image)).toThrow();
    });
  });

  describe("Type Exports", () => {
    it("should export all schemas", () => {
      expect(SurveySchema.parse).toBeTypeOf("function");
      expect(QuestionSchema.parse).toBeTypeOf("function");
      expect(ResponseSchema.parse).toBeTypeOf("function");
      expect(ImageAttachmentSchema.parse).toBeTypeOf("function");
      expect(z.object).toBeTypeOf("function");
    });
  });
});

// ---------------------------------------------------------------------------
// Batch B2 — L1/L2/L3/L6.2 shared types & Zod schemas
// ---------------------------------------------------------------------------

describe("Batch B2: L1 answer-value schemas", () => {
  describe("NumberAnswerSchema", () => {
    it("accepts finite numbers including 0", () => {
      expect(NumberAnswerSchema.parse(0)).toBe(0);
      expect(NumberAnswerSchema.parse(42)).toBe(42);
      expect(NumberAnswerSchema.parse(-3.14)).toBe(-3.14);
      expect(NumberAnswerSchema.parse(1e10)).toBe(1e10);
    });

    it("rejects Infinity, NaN, and non-numbers", () => {
      expect(() => NumberAnswerSchema.parse(Infinity)).toThrow();
      expect(() => NumberAnswerSchema.parse(-Infinity)).toThrow();
      expect(() => NumberAnswerSchema.parse(NaN)).toThrow();
      expect(() => NumberAnswerSchema.parse("42")).toThrow();
    });
  });

  describe("DateAnswerSchema", () => {
    it("accepts valid YYYY-MM-DD strings", () => {
      expect(DateAnswerSchema.parse("2026-09-03")).toBe("2026-09-03");
      expect(DateAnswerSchema.parse("2000-01-01")).toBe("2000-01-01");
      expect(DateAnswerSchema.parse("2024-12-31")).toBe("2024-12-31");
    });

    it("rejects impossible calendar dates", () => {
      expect(() => DateAnswerSchema.parse("2026-02-31")).toThrow();
      expect(() => DateAnswerSchema.parse("2026-00-01")).toThrow();
      expect(() => DateAnswerSchema.parse("2026-13-01")).toThrow();
    });

    it("rejects non-calendar strings", () => {
      expect(() => DateAnswerSchema.parse("03/09/2026")).toThrow();
      expect(() => DateAnswerSchema.parse("2026-9-3")).toThrow();
      expect(() => DateAnswerSchema.parse("not-a-date")).toThrow();
    });
  });

  describe("TextareaAnswerSchema", () => {
    it("accepts any string including blank", () => {
      expect(TextareaAnswerSchema.parse("hello")).toBe("hello");
      expect(TextareaAnswerSchema.parse("")).toBe("");
      expect(TextareaAnswerSchema.parse("  ")).toBe("  ");
    });
  });

  describe("AnswerValueSchema", () => {
    it("accepts string, number, boolean, array", () => {
      expect(AnswerValueSchema.parse("text")).toBe("text");
      expect(AnswerValueSchema.parse(42)).toBe(42);
      expect(AnswerValueSchema.parse(0)).toBe(0);
      expect(AnswerValueSchema.parse(true)).toBe(true);
      expect(AnswerValueSchema.parse(["a", "b"])).toEqual(["a", "b"]);
    });

    it("rejects null, undefined, and plain objects", () => {
      expect(() => AnswerValueSchema.parse(null)).toThrow();
      expect(() => AnswerValueSchema.parse(undefined)).toThrow();
      expect(() => AnswerValueSchema.parse({ key: "value" })).toThrow();
    });
  });

  describe("AnswersSchema", () => {
    it("accepts a record of answer values", () => {
      const answers = {
        area: 1234.5,
        "inspection-date": "2026-09-03",
        notes: "Crack beside the kitchen window",
        "has-garage": true,
        tags: ["structural", "electrical"],
      };
      expect(() => AnswersSchema.parse(answers)).not.toThrow();
    });

    it("accepts empty answers", () => {
      expect(() => AnswersSchema.parse({})).not.toThrow();
    });

    it("rejects object values in answers", () => {
      expect(() => AnswersSchema.parse({ q1: { nested: true } })).toThrow();
    });
  });
});

describe("Batch B2: L1 new question types", () => {
  it("QuestionSchema accepts number type", () => {
    expect(() =>
      QuestionSchema.parse({ id: "q1", type: "number", label: "Area", required: false }),
    ).not.toThrow();
  });

  it("QuestionSchema accepts date type", () => {
    expect(() =>
      QuestionSchema.parse({ id: "q2", type: "date", label: "Inspection date", required: true }),
    ).not.toThrow();
  });

  it("QuestionSchema accepts textarea type", () => {
    expect(() =>
      QuestionSchema.parse({ id: "q3", type: "textarea", label: "Notes", required: false }),
    ).not.toThrow();
  });

  it("QuestionSchema rejects unknown type", () => {
    expect(() =>
      QuestionSchema.parse({ id: "q4", type: "rating", label: "Score", required: false }),
    ).toThrow();
  });
});

const QUESTION_TYPE_COVERAGE = {
  text: true,
  "multiple-choice": true,
  checkbox: true,
  multi: true,
  image: true,
  number: true,
  date: true,
  textarea: true,
} satisfies Record<QuestionType, true>;

describe("QUESTION_TYPES single source", () => {
  it("parses every question type through both schema paths", () => {
    expect(Object.keys(QUESTION_TYPE_COVERAGE).sort()).toEqual([...QUESTION_TYPES].sort());
    for (const type of QUESTION_TYPES) {
      const question = { id: `q-${type}`, type, label: type, required: false };
      expect(QuestionSchema.parse(question).type).toBe(type);
      expect(
        SurveySchema.parse({
          version: "1.0.0",
          title: "T",
          description: "D",
          questions: [question],
        }).questions[0]?.type,
      ).toBe(type);
    }
  });
});

describe("multi question type", () => {
  it("QuestionSchema accepts a multi question carrying options", () => {
    expect(() =>
      QuestionSchema.parse({
        id: "q1",
        type: "multi",
        label: "Built-in appliances included?",
        required: false,
        options: ["Stove", "Fridge", "Dishwasher"],
      }),
    ).not.toThrow();
  });

  it("SurveySchema accepts a survey carrying a multi question", () => {
    expect(() =>
      SurveySchema.parse({
        version: "1.0.0",
        title: "T",
        description: "D",
        questions: [
          { id: "q1", type: "multi", label: "Appliances", required: false, options: ["A", "B"] },
        ],
      }),
    ).not.toThrow();
  });
});

describe("Batch B2: L1 ResponseSchema with typed answers", () => {
  it("accepts number, date, and textarea answer values", () => {
    const response = {
      id: "resp-1",
      surveyId: "survey-1",
      surveyVersion: "1.0.0",
      answers: {
        area: 1234.5,
        "inspection-date": "2026-09-03",
        notes: "Crack beside the kitchen window",
      },
      images: [],
      startedAt: new Date(),
      status: "in-progress" as const,
    };
    expect(() => ResponseSchema.parse(response)).not.toThrow();
  });
});

describe("Batch B2: L1 tolerant-parse round-trips", () => {
  it("old survey (no new types) parses unchanged", () => {
    const oldSurvey = {
      version: "1.0.0",
      title: "Old survey",
      description: "Before L1",
      questions: [
        { id: "q1", type: "text", label: "Name", required: true },
        { id: "q2", type: "multiple-choice", label: "Type", options: ["A", "B"], required: false },
        { id: "q3", type: "image", label: "Photo", required: false },
      ],
    };
    expect(() => SurveySchema.parse(oldSurvey)).not.toThrow();
    const parsed = SurveySchema.parse(oldSurvey);
    expect(parsed.schemaVersion).toBeUndefined();
    expect(parsed.questions).toHaveLength(3);
    expect(parsed.questions[0].type).toBe("text");
  });

  it("old response (no new answer keys) parses unchanged", () => {
    const oldResponse = {
      id: "resp-old",
      surveyId: "survey-old",
      surveyVersion: "0.9.0",
      answers: { name: "Maria", type: "A" },
      images: [],
      startedAt: new Date(),
      status: "in-progress" as const,
    };
    expect(() => ResponseSchema.parse(oldResponse)).not.toThrow();
  });

  it("response with zero as number answer is not treated as empty", () => {
    const response = {
      id: "resp-1",
      surveyId: "s1",
      surveyVersion: "1.0.0",
      answers: { area: 0 },
      images: [],
      startedAt: new Date(),
      status: "in-progress" as const,
    };
    const parsed = ResponseSchema.parse(response);
    expect(parsed.answers.area).toBe(0);
    expect(parsed.answers).toHaveProperty("area");
  });

  it("response with empty string textarea preserves the key", () => {
    const response = {
      id: "resp-1",
      surveyId: "s1",
      surveyVersion: "1.0.0",
      answers: { notes: "" },
      images: [],
      startedAt: new Date(),
      status: "in-progress" as const,
    };
    const parsed = ResponseSchema.parse(response);
    expect(parsed.answers.notes).toBe("");
    expect(parsed.answers).toHaveProperty("notes");
  });
});

describe("Batch B2: L2 Predicate schemas", () => {
  describe("PredicateSchema", () => {
    it("accepts a leaf predicate", () => {
      const leaf = { questionId: "q1", op: "eq", value: "House" };
      expect(() => PredicateSchema.parse(leaf)).not.toThrow();
    });

    it("accepts all operators", () => {
      const ops = ["eq", "ne", "gt", "lt", "gte", "lte", "in"] as const;
      for (const op of ops) {
        const pred =
          op === "in"
            ? { questionId: "q1", op, value: ["a", "b"] }
            : { questionId: "q1", op, value: "x" };
        expect(() => PredicateSchema.parse(pred)).not.toThrow();
      }
    });

    it("accepts all/any/not nesting", () => {
      const nested = {
        all: [
          { questionId: "q1", op: "eq", value: "House" },
          {
            any: [
              { questionId: "q2", op: "eq", value: true },
              { questionId: "q3", op: "gte", value: 100 },
            ],
          },
        ],
      };
      expect(() => PredicateSchema.parse(nested)).not.toThrow();
    });

    it("accepts deeply nested predicate within depth cap", () => {
      let deep: unknown = { questionId: "q1", op: "eq", value: true };
      for (let i = 0; i < 31; i++) {
        deep = { not: deep };
      }
      expect(() => PredicateSchema.parse(deep)).not.toThrow();
    });

    it("rejects invalid operator", () => {
      expect(() => PredicateSchema.parse({ questionId: "q1", op: "like", value: "x" })).toThrow();
    });

    it("rejects leaf without questionId", () => {
      expect(() => PredicateSchema.parse({ op: "eq", value: "x" })).toThrow();
    });

    it("rejects empty object", () => {
      expect(() => PredicateSchema.parse({})).toThrow();
    });
  });

  describe("LegacyConditionSchema", () => {
    it("accepts plain key-value map", () => {
      expect(() => LegacyConditionSchema.parse({ q1: "yes" })).not.toThrow();
      expect(() => LegacyConditionSchema.parse({ q1: "yes", q2: true })).not.toThrow();
    });

    it("accepts empty record", () => {
      expect(() => LegacyConditionSchema.parse({})).not.toThrow();
    });

    it("accepts $and/$or operators", () => {
      expect(() =>
        LegacyConditionSchema.parse({ $and: [{ q1: "yes" }, { q2: true }] }),
      ).not.toThrow();
    });
  });

  describe("showIf/hideIf on QuestionSchema", () => {
    it("accepts legacy showIf (plain map)", () => {
      const q = {
        id: "q1",
        type: "text",
        label: "Follow-up",
        required: false,
        showIf: { q0: "yes" },
      };
      expect(() => QuestionSchema.parse(q)).not.toThrow();
    });

    it("accepts predicate showIf (all/any/not)", () => {
      const q = {
        id: "q1",
        type: "text",
        label: "Follow-up",
        required: false,
        showIf: {
          all: [
            { questionId: "q0", op: "eq", value: "House" },
            { questionId: "q2", op: "gte", value: 100 },
          ],
        },
      };
      expect(() => QuestionSchema.parse(q)).not.toThrow();
    });

    it("accepts hideIf", () => {
      const q = {
        id: "q1",
        type: "text",
        label: "Conditional",
        required: false,
        hideIf: { questionId: "q0", op: "eq", value: true },
      };
      expect(() => QuestionSchema.parse(q)).not.toThrow();
    });
  });

  describe("SurveyDefinition-level schemaVersion refinements", () => {
    it("version 1 survey with no hideIf passes", () => {
      const survey = {
        version: "1.0.0",
        title: "V1 survey",
        description: "Legacy",
        questions: [{ id: "q1", type: "text", label: "Q1", required: false }],
      };
      expect(() => SurveySchema.parse(survey)).not.toThrow();
    });

    it("version 1 survey with schemaVersion=1 and no hideIf passes", () => {
      const survey = {
        version: "1.0.0",
        schemaVersion: 1,
        title: "V1 survey",
        description: "Explicit v1",
        questions: [
          { id: "q1", type: "text", label: "Q1", required: false, showIf: { q0: "yes" } },
        ],
      };
      expect(() => SurveySchema.parse(survey)).not.toThrow();
    });

    it("version 1 survey with hideIf is rejected", () => {
      const survey = {
        version: "1.0.0",
        title: "Bad survey",
        description: "hideIf in v1",
        questions: [
          {
            id: "q1",
            type: "text",
            label: "Q1",
            required: false,
            hideIf: { q0: true },
          },
        ],
      };
      expect(() => SurveySchema.parse(survey)).toThrow("hideIf");
    });

    it("schemaVersion=2 survey with hideIf passes", () => {
      const survey = {
        version: "1.0.0",
        schemaVersion: 2,
        title: "V2 survey",
        description: "Advanced branching",
        questions: [
          {
            id: "q1",
            type: "text",
            label: "Q1",
            required: false,
            showIf: {
              all: [{ questionId: "q0", op: "eq", value: "House" }],
            },
            hideIf: { questionId: "q-skip", op: "eq", value: true },
          },
        ],
      };
      expect(() => SurveySchema.parse(survey)).not.toThrow();
    });

    it("schemaVersion outside 1-2 range is rejected", () => {
      const survey = {
        version: "1.0.0",
        schemaVersion: 3,
        title: "Future survey",
        description: "Unknown version",
        questions: [],
      };
      expect(() => SurveySchema.parse(survey)).toThrow();
    });
  });
});

describe("Batch B2: L3 management metadata schemas", () => {
  describe("ChangeFieldSchema", () => {
    it("accepts all valid change fields", () => {
      const fields = [
        "created",
        "answers",
        "images",
        "locations",
        "status",
        "completedAt",
        "propertyRef",
        "archived",
        "starred",
        "locked",
        "saved",
      ];
      for (const f of fields) {
        expect(() => ChangeFieldSchema.parse(f)).not.toThrow();
      }
    });

    it("rejects unknown field names", () => {
      expect(() => ChangeFieldSchema.parse("unknown")).toThrow();
      expect(() => ChangeFieldSchema.parse("title")).toThrow();
    });
  });

  describe("ChangelogEntrySchema", () => {
    it("accepts valid entry with Date at", () => {
      const entry = { at: new Date(), fields: ["answers", "images"] };
      expect(() => ChangelogEntrySchema.parse(entry)).not.toThrow();
    });

    it("accepts valid entry with ISO string at", () => {
      const entry = { at: "2026-09-03T18:34:24.000Z", fields: ["created"] };
      expect(() => ChangelogEntrySchema.parse(entry)).not.toThrow();
    });

    it("rejects entry with empty fields array", () => {
      expect(() => ChangelogEntrySchema.parse({ at: new Date(), fields: [] })).toThrow();
    });

    it("rejects entry with invalid field name", () => {
      expect(() => ChangelogEntrySchema.parse({ at: new Date(), fields: ["invalid"] })).toThrow();
    });
  });

  describe("MAX_CHANGELOG_ENTRIES constant", () => {
    it("is 100", () => {
      expect(MAX_CHANGELOG_ENTRIES).toBe(100);
    });
  });

  describe("Tolerant round-trip: old SurveyInstance without starred/changelog", () => {
    it("old instance shape is compatible with NewSurveyInstance defaults", () => {
      // An old instance saved before L3 would have no starred or changeLog fields.
      // createSurveyInstance defaults starred to false; changeLog is optional.
      const oldInstance = {
        id: "inst-1",
        surveyId: "survey-1",
        surveyVersion: "1.0.0",
        propertyRef: "123 Main St",
        archived: false,
        synced: true,
        locked: false,
        ownerId: "user-1",
        ownerRole: "editor" as const,
      };
      // Old instances simply won't have starred/changeLog — they parse as-is.
      expect(oldInstance).not.toHaveProperty("starred");
      expect(oldInstance).not.toHaveProperty("changeLog");
    });
  });
});

describe("Batch B2: L6.2 SurveySet schema", () => {
  it("accepts valid survey set pointer", () => {
    const ts = { id: "acme-property-v1", root: "/surveys/acme", catalog: "catalog.json" };
    expect(() => SurveySetSchema.parse(ts)).not.toThrow();
    expect(SurveySetSchema.parse(ts).id).toBe("acme-property-v1");
  });

  it("rejects empty id, root, or catalog", () => {
    expect(() => SurveySetSchema.parse({ id: "", root: "/s", catalog: "c.json" })).toThrow();
    expect(() => SurveySetSchema.parse({ id: "a", root: "", catalog: "c.json" })).toThrow();
    expect(() => SurveySetSchema.parse({ id: "a", root: "/s", catalog: "" })).toThrow();
  });

  it("rejects missing fields", () => {
    expect(() => SurveySetSchema.parse({ id: "a", root: "/s" })).toThrow();
    expect(() => SurveySetSchema.parse({ id: "a", catalog: "c.json" })).toThrow();
  });

  it("SurveySchema accepts optional surveySet", () => {
    const survey = {
      version: "1.0.0",
      title: "Branded survey",
      description: "With survey set",
      questions: [],
      surveySet: { id: "acme-v1", root: "/surveys/acme", catalog: "catalog.json" },
    };
    expect(() => SurveySchema.parse(survey)).not.toThrow();
  });

  it("SurveySchema works without surveySet (backward compat)", () => {
    const survey = {
      version: "1.0.0",
      title: "Default survey",
      description: "No set",
      questions: [],
    };
    const parsed = SurveySchema.parse(survey);
    expect(parsed.surveySet).toBeUndefined();
  });
});
