import type { SurveyDefinition } from "@earcanjos/form-types";

// L10 — per-survey migration detection. A SurveyInstance carries a
// surveySnapshot (the SurveyDefinition as loaded when the response began); this module
// compares that snapshot against the currently loaded survey and reports the
// rows where saved answers can be affected. Pure and Vue-free: the view owns
// rendering the notice. Nothing here mutates answers — a survey change never
// rewrites data silently (D-series rule: tolerate old data, surface a notice).

/** Minimal question shape the diff reads; a full Question satisfies it. */
export interface DiffQuestion {
  id: string;
  type: string;
  options?: string[];
}

export interface TypeChangeRow {
  id: string;
  from: string;
  to: string;
}

export interface OptionsChangeRow {
  id: string;
  from: string[];
  to: string[];
}

/**
 * The migration matrix: one row per way a saved answer can be affected by a
 * survey edit. `removed` ids are the dangerous ones — their answers orphan.
 */
export interface SurveyQuestionDiff {
  added: string[];
  removed: string[];
  typeChanged: TypeChangeRow[];
  optionsChanged: OptionsChangeRow[];
}

export interface SurveyMigration {
  fromVersion: string;
  toVersion: string;
  diff: SurveyQuestionDiff;
}

function sameOptions(a: string[], b: string[]): boolean {
  // Element-wise: option *order* carries meaning (the locale swap remaps
  // multiple-choice answers by index), so a re-order is a change.
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function diffSurveyQuestions(
  saved: DiffQuestion[],
  current: DiffQuestion[],
): SurveyQuestionDiff {
  const savedById = new Map(saved.map((question) => [question.id, question]));

  const added: string[] = [];
  const removed: string[] = [];
  const typeChanged: TypeChangeRow[] = [];
  const optionsChanged: OptionsChangeRow[] = [];

  for (const question of current) {
    const before = savedById.get(question.id);
    if (!before) {
      added.push(question.id);
      continue;
    }
    if (before.type !== question.type) {
      typeChanged.push({ id: question.id, from: before.type, to: question.type });
      continue;
    }
    const beforeOptions = before.options ?? [];
    const currentOptions = question.options ?? [];
    if (!sameOptions(beforeOptions, currentOptions)) {
      optionsChanged.push({ id: question.id, from: beforeOptions, to: currentOptions });
    }
  }

  const currentIds = new Set(current.map((question) => question.id));
  for (const question of saved) {
    if (!currentIds.has(question.id)) {
      removed.push(question.id);
    }
  }

  return { added, removed, typeChanged, optionsChanged };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Tolerant read of a stored snapshot — old instances, other shapes, or
 * corrupted data return null instead of throwing. Only the diff-relevant
 * fields are extracted; everything else in the snapshot is ignored.
 */
export function parseSurveySnapshot(value: unknown): DiffQuestion[] | null {
  if (!isRecord(value) || !Array.isArray(value.questions)) {
    return null;
  }
  const rows = value.questions
    .filter(isRecord)
    .map((question) => ({
      id: String(question.id ?? ""),
      type: String(question.type ?? ""),
      ...(Array.isArray(question.options)
        ? { options: question.options.map((option) => String(option)) }
        : {}),
    }))
    .filter((question) => question.id !== "");
  // A snapshot without a single identifiable question is corrupt (or B5-era
  // arbitrary data) — unparseable, not "a survey that lost everything".
  return rows.length > 0 ? rows : null;
}

/**
 * Compare a saved surveySnapshot against the current survey. Returns null
 * when there is nothing to warn about: unparseable snapshot (tolerant) or a
 * structurally identical survey. A version-string change alone never warns
 * — only rows that can affect saved answers do.
 */
export function detectSurveyMigration(
  snapshot: unknown,
  current: SurveyDefinition,
): SurveyMigration | null {
  const saved = parseSurveySnapshot(snapshot);
  if (!saved) {
    return null;
  }

  const diff = diffSurveyQuestions(saved, current.questions);
  const changed =
    diff.added.length > 0 ||
    diff.removed.length > 0 ||
    diff.typeChanged.length > 0 ||
    diff.optionsChanged.length > 0;
  if (!changed) {
    return null;
  }

  return {
    fromVersion: isRecord(snapshot) ? String(snapshot.version ?? "") : "",
    toVersion: current.version,
    diff,
  };
}
