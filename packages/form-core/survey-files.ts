import type { SurveySet } from "@earcanjos/form-types";

// Survey templates are published one file per language: `<slug>.<suffix>.json`.
//
// The suffixes are passed in rather than read from this app's locale registry:
// that import made the published package depend on `@/i18n`, which ships this
// app's message JSON. `src/surveys/files.ts` binds the registry, the same way
// `src/surveys/` binds survey nouns over the generic `src/store/` primitives.
function surveyPattern(suffixes: string[]): RegExp {
  return new RegExp(`^(.*)\\.(${suffixes.join("|")})\\.json$`, "i");
}

/** Splits a survey filename into its slug and language suffix. */
export function parseSurveyFile(
  file: string,
  suffixes: string[],
): { slug: string; suffix: string } | null {
  const matched = surveyPattern(suffixes).exec(file);
  if (!matched) {
    return null;
  }
  return { slug: matched[1], suffix: matched[2].toLowerCase() };
}

/** The filename of `slug` for an already-resolved language suffix. */
export function surveyFileFor(slug: string, suffix: string): string {
  return `${slug}.${suffix}.json`;
}

/**
 * The counterpart of `file` in `suffix` — used when the language is switched
 * while a survey is open. Returns null when `file` is not a survey file name, or
 * when it is already the file for that suffix.
 */
export function surveyFileForLocale(
  file: string,
  suffix: string,
  suffixes: string[],
): string | null {
  const parsed = parseSurveyFile(file, suffixes);
  if (!parsed) {
    return null;
  }

  const next = surveyFileFor(parsed.slug, suffix);
  return next === file ? null : next;
}

// ---------------------------------------------------------------------------
// L6.2 — survey-set URL construction
// ---------------------------------------------------------------------------

function stripTrailingSlash(path: string): string {
  return path.endsWith("/") ? path.slice(0, -1) : path;
}

function sanitizePathSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9._-]/g, "");
}

export function buildSurveySetUrl(set: SurveySet, file: string): string {
  const root = stripTrailingSlash(set.root);
  const safeFile = sanitizePathSegment(file);
  return `${root}/${safeFile}`;
}
