import type { Role } from "./models.js";
import type { ChangeFieldFromSchema, ChangelogEntryFromSchema } from "./schemas.js";

export type ChangeField = ChangeFieldFromSchema;
export type ChangelogEntry = ChangelogEntryFromSchema;

export interface SurveyInstance {
  /** Equals the related Response id (single source of truth). */
  id: string;
  surveyId: string;
  surveyVersion: string;
  propertyRef: string;
  archived: boolean;
  /** L3: star/bookmark flag. Defaults false for old instances without it. */
  starred: boolean;
  synced: boolean;
  /** When true, even the owner (editor) becomes view-only (e.g. approved review). */
  locked: boolean;
  ownerId: string;
  ownerRole: Role;
  company?: string;
  /** L3: bounded changelog of field-level changes. Absent = no history (old instances). */
  changeLog?: ChangelogEntry[];
  /** L6.2: which survey set this instance belongs to. */
  surveySetId?: string;
  /** L6.2: the specific survey file within the set. */
  surveyFile?: string;
  /** L6.2: snapshot of the loaded SurveyDefinition for offline / cross-set handoff. */
  surveySnapshot?: Record<string, unknown>;
}

export type NewSurveyInstance = Omit<
  SurveyInstance,
  "ownerId" | "ownerRole" | "synced" | "archived" | "locked" | "starred" | "changeLog"
> &
  Partial<
    Pick<
      SurveyInstance,
      | "synced"
      | "archived"
      | "locked"
      | "starred"
      | "changeLog"
      | "surveySetId"
      | "surveyFile"
      | "surveySnapshot"
    >
  >;
