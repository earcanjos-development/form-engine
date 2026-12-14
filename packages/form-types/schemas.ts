import { z } from "zod";
import { isValidIsoCalendarDate } from "./iso-date.js";
import type { Predicate } from "./models.js";

// ---------------------------------------------------------------------------
// L1 — answer-value schemas
// ---------------------------------------------------------------------------

/** A finite JavaScript number (0 is valid). */
export const NumberAnswerSchema = z.number().finite();

/**
 * Canonical calendar date string YYYY-MM-DD.
 * Rejects impossible dates (e.g. Feb 31) but accepts any parseable calendar date
 * without timezone conversion.
 */
export const DateAnswerSchema = z.string().refine(isValidIsoCalendarDate, {
  message: "Invalid calendar date (expected YYYY-MM-DD)",
});

/** Free-text answer. Blank-only input is not an answer; empty = key absent/undefined. */
export const TextareaAnswerSchema = z.string();

/** Every answer-value type the app stores in answers[id]. */
export const AnswerValueSchema = z.union([
  z.string(),
  NumberAnswerSchema,
  z.boolean(),
  z.array(z.unknown()),
]);

/** Answers record — keys are question ids, values are typed answer shapes. */
export const AnswersSchema = z.record(z.string(), AnswerValueSchema);

// ---------------------------------------------------------------------------
// L2 — predicate schemas (recursive, schemaVersion 2 branching)
// ---------------------------------------------------------------------------

const PredicateOperatorSchema = z.enum(["eq", "ne", "gt", "lt", "gte", "lte", "in"]);

// Zod 4 infers `value: z.unknown()` as a required key, matching Predicate, so the
// recursive schema needs no cast (Zod 3 made it optional and needed `as any`).
export const PredicateSchema: z.ZodType<Predicate> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(PredicateSchema).max(64) }),
    z.object({ any: z.array(PredicateSchema).max(64) }),
    z.object({ not: PredicateSchema }),
    z.object({
      questionId: z.string(),
      op: PredicateOperatorSchema,
      value: z.unknown(),
    }),
  ]),
);

/** The legacy branching condition: a plain key → value map (schemaVersion absent/1). */
export const LegacyConditionSchema = z.record(z.string(), z.unknown());

// ---------------------------------------------------------------------------
// L6.2 — survey-set schemas
// ---------------------------------------------------------------------------

export const SurveySetSchema = z.object({
  id: z.string().min(1),
  root: z.string().min(1),
  catalog: z.string().min(1),
});

// ---------------------------------------------------------------------------
// SurveyDefinition schema — the validated JSON shape of a survey file
// ---------------------------------------------------------------------------

const semverRegex = /^\d+\.\d+\.\d+$/;

const surveyQuestionsSchema = z.array(
  z.object({
    id: z.string(),
    type: z.enum(["text", "multiple-choice", "checkbox", "multi", "image", "number", "date", "textarea"]),
    label: z.string(),
    description: z.string().optional(),
    required: z.boolean().default(false),
    options: z.array(z.string()).optional(),
    allowNewValues: z.boolean().optional(),
    showIf: z.union([PredicateSchema, LegacyConditionSchema]).optional(),
    hideIf: z.union([PredicateSchema, LegacyConditionSchema]).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const CONDITION_GROUP_KEYS = new Set(["all", "any", "$and", "$or"]);

const isPredicateLeaf = (
  condition: Record<string, unknown>,
): condition is Record<string, unknown> & { questionId: string } =>
  typeof condition.questionId === "string" && typeof condition.op === "string";

function pushConditionChildren(condition: unknown, out: string[]): void {
  if (Array.isArray(condition)) {
    for (const child of condition) conditionQuestionIds(child, out);
  }
}

/** Collect question ids referenced by a predicate AST or legacy condition map. */
function conditionQuestionIds(condition: unknown, out: string[]): void {
  if (!isRecord(condition)) {
    return;
  }
  if (isPredicateLeaf(condition)) {
    out.push(condition.questionId);
    return;
  }
  for (const [key, value] of Object.entries(condition)) {
    if (CONDITION_GROUP_KEYS.has(key)) pushConditionChildren(value, out);
    else if (key === "not") conditionQuestionIds(value, out);
    else if (!key.startsWith("$")) out.push(key);
  }
}

export const SurveySchema = z
  .object({
    id: z.string().optional(),
    version: z.string().regex(semverRegex),
    title: z.string(),
    description: z.string(),
    locale: z.string().optional(),
    lastUpdated: z.string().optional(),
    createdAt: z.union([z.string(), z.date()]).optional(),
    updatedAt: z.union([z.string(), z.date()]).optional(),
    category: z.string().optional(),
    estimatedMinutes: z.number().optional(),
    tags: z.array(z.string()).optional(),
    slug: z.string().optional(),
    source: z.string().optional(),
    schemaVersion: z.number().int().min(1).max(2).optional(),
    surveySet: SurveySetSchema.optional(),
    questions: surveyQuestionsSchema,
  })
  .refine(
    (survey) => {
      // Version 1 must not use hideIf
      if ((survey.schemaVersion ?? 1) === 1) {
        return survey.questions.every((q) => q.hideIf === undefined);
      }
      return true;
    },
    {
      message: "hideIf is only allowed in schemaVersion 2",
      path: ["questions"],
    },
  )
  .superRefine((survey, ctx) => {
    const multiIds = new Set(
      survey.questions.filter((question) => question.type === "multi").map((question) => question.id),
    );
    if (multiIds.size === 0) {
      return;
    }
    for (const [index, question] of survey.questions.entries()) {
      for (const key of ["showIf", "hideIf"] as const) {
        const condition = question[key];
        if (condition === undefined) {
          continue;
        }
        const referenced: string[] = [];
        conditionQuestionIds(condition, referenced);
        const multiRefs = [...new Set(referenced.filter((id) => multiIds.has(id)))];
        if (multiRefs.length === 0) {
          continue;
        }
        ctx.addIssue({
          code: "custom",
          path: ["questions", index, key],
          message:
            `Question "${question.id}" has ${key} referencing multi question(s) ` +
            `${multiRefs.map((id) => `"${id}"`).join(", ")}: predicates compare scalar answers, ` +
            "so a multi selection never matches. Use a multiple-choice or checkbox question for " +
            "the condition instead (array-aware contains* operators are not implemented yet).",
        });
      }
    }
  });

// ---------------------------------------------------------------------------
// L3 — management metadata (starred / changelog)
// ---------------------------------------------------------------------------

export const ChangeFieldSchema = z.enum([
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
]);

export const ChangelogEntrySchema = z.object({
  at: z.union([z.string(), z.date()]),
  fields: z.array(ChangeFieldSchema).min(1),
  // Who made the change — the local user id of the device that saved it.
  // Optional because entries recorded before the actor was stamped (and
  // bundles from older builds) carry no actor.
  by: z.string().min(1).optional(),
});

export const MAX_CHANGELOG_ENTRIES = 100;

// ---------------------------------------------------------------------------
// Question schema (standalone — used by tests and the app)
// ---------------------------------------------------------------------------

export const QuestionSchema = z.object({
  id: z.string(),
  type: z.enum(["text", "multiple-choice", "checkbox", "multi", "image", "number", "date", "textarea"]),
  label: z.string(),
  description: z.string().optional(),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
  allowNewValues: z.boolean().optional(),
  showIf: z.union([PredicateSchema, LegacyConditionSchema]).optional(),
  hideIf: z.union([PredicateSchema, LegacyConditionSchema]).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

// ---------------------------------------------------------------------------
// Image / GPS / Response schemas
// ---------------------------------------------------------------------------

export const ImageAttachmentSchema = z.object({
  id: z.string(),
  questionId: z.string(),
  base64: z.string().min(1),
  mimeType: z.string(),
  timestamp: z.date(),
  size: z.number(),
});

export const GeoPointSchema = z.object({
  id: z.string(),
  label: z.string(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().optional(),
  capturedAt: z.date(),
});

export const ResponseSchema = z.object({
  id: z.string(),
  surveyId: z.string(),
  surveyVersion: z.string(),
  answers: AnswersSchema,
  images: z.array(ImageAttachmentSchema),
  // Optional so a response saved before locations existed still parses.
  locations: z.array(GeoPointSchema).optional(),
  startedAt: z.date(),
  completedAt: z.date().optional(),
  status: z.enum(["in-progress", "submitted"]),
});

// ---------------------------------------------------------------------------
// Exported inferred types
// ---------------------------------------------------------------------------

export type SurveyFromSchema = z.infer<typeof SurveySchema>;
export type QuestionFromSchema = z.infer<typeof QuestionSchema>;
export type ResponseFromSchema = z.infer<typeof ResponseSchema>;
export type ImageAttachmentFromSchema = z.infer<typeof ImageAttachmentSchema>;
export type GeoPointFromSchema = z.infer<typeof GeoPointSchema>;
export type AnswerValueFromSchema = z.infer<typeof AnswerValueSchema>;
export type ChangeFieldFromSchema = z.infer<typeof ChangeFieldSchema>;
export type ChangelogEntryFromSchema = z.infer<typeof ChangelogEntrySchema>;
