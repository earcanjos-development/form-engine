import type { Response } from "@earcanjos/form-types";
import type { ChangeField, ChangelogEntry, SurveyInstance } from "@earcanjos/form-types";
import { MAX_CHANGELOG_ENTRIES } from "@earcanjos/form-types";
import { stableStringify } from "./answers.js";

const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Changelog
// ---------------------------------------------------------------------------

export function appendChangeLog(
  existing: ChangelogEntry[] | undefined,
  now: Date,
  fields: ChangeField[],
  by?: string,
): ChangelogEntry[] {
  const log = existing ? [...existing] : [];
  log.push({
    at: now,
    fields,
    ...(by ? { by } : {}),
  });
  if (log.length > MAX_CHANGELOG_ENTRIES) {
    return log.slice(log.length - MAX_CHANGELOG_ENTRIES);
  }
  return log;
}

// Instance-only diff: the star/archive/lock/property changes that can happen
// without touching the response (management toggles, toolbar toggles).
export function changedInstanceFields(
  prior: SurveyInstance | undefined,
  current: SurveyInstance,
): ChangeField[] {
  if (!prior) {
    return ["created"];
  }

  const fields: ChangeField[] = [];
  if (prior.propertyRef !== current.propertyRef) {
    fields.push("propertyRef");
  }
  if (prior.archived !== current.archived) {
    fields.push("archived");
  }
  if (prior.starred !== current.starred) {
    fields.push("starred");
  }
  if (prior.locked !== current.locked) {
    fields.push("locked");
  }

  return fields;
}

export function changedFields(
  prior: Response | undefined,
  current: Response,
  priorInstance: SurveyInstance | undefined,
  currentInstance: SurveyInstance,
): ChangeField[] {
  if (!prior) {
    return ["created"];
  }

  const fields: ChangeField[] = [];

  if (stableStringify(prior.answers) !== stableStringify(current.answers)) {
    fields.push("answers");
  }
  if (stableStringify(prior.images) !== stableStringify(current.images)) {
    fields.push("images");
  }
  if (stableStringify(prior.locations ?? []) !== stableStringify(current.locations ?? [])) {
    fields.push("locations");
  }
  if (prior.status !== current.status) {
    fields.push("status");
  }
  if (prior.completedAt?.toISOString() !== current.completedAt?.toISOString()) {
    fields.push("completedAt");
  }
  fields.push(...changedInstanceFields(priorInstance, currentInstance));

  if (fields.length === 0) {
    fields.push("saved");
  }

  return fields;
}

/**
 * Next instance with the change recorded. One entry point for every save so
 * the log stays consistent: a fresh pair of response+instance logs "created",
 * a response save diffs both entities, a flag toggle diffs the instance only.
 * `by` is the saving device's local user id (the app has no person names).
 */
export function withChangeLog(
  priorResponse: Response | undefined,
  currentResponse: Response | undefined,
  priorInstance: SurveyInstance | undefined,
  nextInstance: SurveyInstance,
  now: Date,
  by?: string,
): SurveyInstance {
  let fields: ChangeField[];
  if (!priorResponse && !priorInstance) {
    fields = ["created"];
  } else if (priorResponse && currentResponse) {
    fields = changedFields(priorResponse, currentResponse, priorInstance, nextInstance);
  } else if (currentResponse) {
    // First save of a response whose instance already exists (the instance is
    // created when the survey opens, the response only when it is saved): the
    // response's history starts here.
    fields = ["created"];
  } else {
    fields = changedInstanceFields(priorInstance, nextInstance);
    if (fields.length === 0) {
      fields = ["saved"];
    }
  }

  return {
    ...nextInstance,
    changeLog: appendChangeLog(nextInstance.changeLog, now, fields, by),
  };
}

// Shared with the PDF export so a changelog reads the same everywhere. Literal
// t() calls (not an interpolated string) so the i18n orphan sweep in
// locales.test.ts can see every key the app asks for.
export type TranslateFn = (key: string) => string;

const DEFAULT_CHANGELOG_LABELS: Record<ChangeField, string> = {
  created: "created",
  answers: "answers",
  images: "images",
  locations: "locations",
  status: "status",
  completedAt: "completedAt",
  propertyRef: "propertyRef",
  archived: "archived",
  starred: "starred",
  locked: "locked",
  saved: "saved",
};

export function changelogFieldLabel(
  field: ChangeField,
  translate?: TranslateFn,
): string {
  if (translate) {
    return translate(`management.changelogField.${field}`);
  }
  return DEFAULT_CHANGELOG_LABELS[field];
}

/** One human-readable history line: when — what — who. */
export function formatChangelogEntry(
  entry: ChangelogEntry,
  locale: string,
  translate?: TranslateFn,
): string {
  const at = entry.at instanceof Date ? entry.at : new Date(entry.at);
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(at);
  const what = entry.fields.map((field) => changelogFieldLabel(field, translate)).join(", ");
  return entry.by ? `${when} — ${what} — ${entry.by}` : `${when} — ${what}`;
}

// ---------------------------------------------------------------------------
// Default list filtering
// ---------------------------------------------------------------------------

export function lastChangedAt(instance: SurveyInstance, response: Response): Date {
  const log = instance.changeLog;
  if (log && log.length > 0) {
    const last = log[log.length - 1].at;
    return last instanceof Date ? last : new Date(last);
  }
  return response.startedAt;
}

export interface DefaultListInput {
  response: Response;
  instance: SurveyInstance;
}

export function selectDefaultInstances(
  items: DefaultListInput[],
  now: Date,
  includeArchived: boolean,
): SurveyInstance[] {
  const withTimestamp = items.map((item) => ({
    ...item,
    ts: lastChangedAt(item.instance, item.response).getTime(),
  }));

  withTimestamp.sort((a, b) => {
    if (b.ts !== a.ts) return b.ts - a.ts;
    const aStart = a.response.startedAt.getTime();
    const bStart = b.response.startedAt.getTime();
    if (bStart !== aStart) return bStart - aStart;
    return a.instance.id.localeCompare(b.instance.id);
  });

  // Rank among the non-archived only: an archived survey is hidden by
  // default, so it must not take one of the twelve places.
  const nonArchivedRank = new Map<string, number>();
  for (const { instance } of withTimestamp) {
    if (!instance.archived) {
      nonArchivedRank.set(instance.id, nonArchivedRank.size);
    }
  }

  const cutoff = now.getTime() - TWO_WEEKS_MS;

  return withTimestamp
    .filter(({ instance, ts }) => {
      const recent = ts >= cutoff;
      const rank = nonArchivedRank.get(instance.id);
      const inTwelve = rank !== undefined && rank < 12;
      const selected = instance.starred || recent || inTwelve;

      if (includeArchived) {
        return instance.archived || selected;
      }
      return !instance.archived && selected;
    })
    .map((item) => item.instance);
}
