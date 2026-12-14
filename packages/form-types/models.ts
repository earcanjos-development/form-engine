// ---------------------------------------------------------------------------
// Domain types
// ---------------------------------------------------------------------------

/**
 * Who is using the app. Declared here, not in `core/roles`, because
 * `types/instance` needs it while `core/roles` needs `SurveyInstance` — as
 * separate packages that is a dependency cycle, and this leaf module breaks it.
 */
export const ROLES = ["viewer", "editor", "master", "admin", "masterAdmin"] as const;

export type Role = (typeof ROLES)[number];

export const QUESTION_TYPES = [
  "text",
  "multiple-choice",
  "checkbox",
  // Multi-select: `options` lists the choices, the answer is the array of
  // selected labels. Shares multiple-choice's option-index locale contract
  // (labels differ per language, order never does); `required` means at
  // least one selection — an empty array is not an answer.
  "multi",
  "image",
  "number",
  "date",
  "textarea",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

// ---------------------------------------------------------------------------
// L1 — answer value types
// ---------------------------------------------------------------------------

/** A finite JavaScript number (0 is a valid answer). */
export type NumberAnswer = number;

/** Canonical calendar date string: YYYY-MM-DD. Never a Date object or timestamp. */
export type DateAnswer = string;

/** Free-text answer. Blank-only input is not an answer; empty = key absent / undefined. */
export type TextareaAnswer = string;

/** Every answer-value type the app stores in `answers[id]`. */
export type AnswerValue = string | number | boolean | unknown[];

// ---------------------------------------------------------------------------
// L2 — predicate AST (schemaVersion 2 branching)
// ---------------------------------------------------------------------------

export const PREDICATE_OPERATORS = ["eq", "ne", "gt", "lt", "gte", "lte", "in"] as const;

export type PredicateOperator = (typeof PREDICATE_OPERATORS)[number];

/**
 * Recursive branching predicate for schemaVersion 2 survey files.
 *
 * - `all` — conjunction (true when empty)
 * - `any` — disjunction (false when empty)
 *  - `not` — negation
 * - leaf — comparison against a specific question answer
 *
 * `schemaVersion` absent/1 = the existing `showIf` plain-map language.
 * `schemaVersion` 2 = typed `all`/`any`/`not` nesting + `hideIf`.
 */
export type Predicate =
  | { all: Predicate[] }
  | { any: Predicate[] }
  | { not: Predicate }
  | { questionId: string; op: PredicateOperator; value: unknown };

/** The legacy branching condition (schemaVersion absent/1): `Record<string, any>`. */
export type LegacyCondition = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Question
// ---------------------------------------------------------------------------

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  description?: string;
  required: boolean;
  options?: string[];
  // Opt-in: lets a multiple-choice question accept a value outside `options`
  // (the "none of this" escape hatch). Absent/false = closed list.
  allowNewValues?: boolean;
  showIf?: Predicate | LegacyCondition;
  hideIf?: Predicate | LegacyCondition;
  metadata?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// SurveyDefinition
// ---------------------------------------------------------------------------

export interface SurveySet {
  /** Stable cache/response identity — unique within a brand. */
  id: string;
  /** Static path prefix inside the deployment root. */
  root: string;
  /** Catalog filename relative to `root`. */
  catalog: string;
}

export interface SurveyDefinition {
  id: string;
  version: string;
  title: string;
  description: string;
  questions: Question[];
  createdAt: Date;
  updatedAt: Date;
  /** Schema-level capability version (absent/1 = legacy branching; 2 = AST). */
  schemaVersion?: number;
  surveySet?: SurveySet;
}

// ---------------------------------------------------------------------------
// Image / GPS
// ---------------------------------------------------------------------------

export interface ImageAttachment {
  id: string;
  questionId: string;
  base64: string;
  mimeType: string;
  timestamp: Date;
  size: number;
}

/** A GPS fix taken on site — the entrance, a boundary marker, the meter. */
export interface GeoPoint {
  id: string;
  /** What this point is. Free text; defaults to "Point N" when captured. */
  label: string;
  latitude: number;
  longitude: number;
  /** Radius of 95% confidence in metres, when the device reports one. */
  accuracy?: number;
  capturedAt: Date;
}

// ---------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------

export interface Response {
  id: string;
  surveyId: string;
  surveyVersion: string;
  answers: Record<string, AnswerValue>;
  images: ImageAttachment[];
  /** Optional: responses saved before locations existed simply have none. */
  locations?: GeoPoint[];
  startedAt: Date;
  completedAt?: Date;
  status: "in-progress" | "submitted";
}

// ---------------------------------------------------------------------------
// Export shapes
// ---------------------------------------------------------------------------

export interface JSONExport {
  survey: SurveyDefinition;
  response: Response;
  exportedAt: Date;
}

export interface CSVRow {
  [key: string]: string | number | boolean | null;
}

// ---------------------------------------------------------------------------
// L6.2 — survey-set provider (Vue-free contract)
// ---------------------------------------------------------------------------

export interface SurveyProvider {
  readonly set: SurveySet;
  load(file: string): Promise<SurveyDefinition>;
  loadCatalog(): Promise<CatalogEntry[]>;
}

/** One entry in a survey catalog (catalog.json). */
export interface CatalogEntry {
  file: string;
  slug: string;
  title: string;
  description?: string;
  version: string;
}
