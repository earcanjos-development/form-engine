import { z } from "zod";
import { AnswersSchema, GeoPointSchema, SurveySchema } from "./schemas.js";

// Wire schemas — the JSON-round-trippable forms of the domain documents.
// Archives store dates as strings and older builds may omit optional survey
// metadata; these schemas validate the shape and normalize dates to `Date`.
// Unknown fields are tolerated (and stripped).

const WireDateSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Invalid date string",
  })
  .transform((value) => new Date(value));

const GeoPointWireSchema = GeoPointSchema.extend({
  capturedAt: WireDateSchema,
});

/** The archived response JSON: `Response` with ISO-string dates. */
export const ResponseWireSchema = z.object({
  id: z.string(),
  surveyId: z.string(),
  surveyVersion: z.string(),
  answers: AnswersSchema,
  // Images are rebuilt from the media/ entries on import; the archived list
  // is tolerated so old documents pass but is never trusted.
  images: z.unknown().optional(),
  locations: z.array(GeoPointWireSchema).optional(),
  startedAt: WireDateSchema,
  completedAt: WireDateSchema.optional(),
  status: z.enum(["in-progress", "submitted"]),
});

const SurveyWireBaseSchema = z.object({
  ...SurveySchema.shape,
  id: z.string(),
  version: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  createdAt: WireDateSchema.optional(),
  updatedAt: WireDateSchema.optional(),
});

/** The archived survey JSON: `SurveyDefinition` with ISO-string dates. */
export const SurveyWireSchema = SurveyWireBaseSchema.refine(
  (survey) =>
    (survey.schemaVersion ?? 1) !== 1 ||
    survey.questions.every((question) => question.hideIf === undefined),
  {
    message: "hideIf is only allowed in schemaVersion 2",
    path: ["questions"],
  },
);
