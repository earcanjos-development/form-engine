import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Response, SurveyDefinition } from "@earcanjos/form-types";
import type { ChangelogEntry } from "@earcanjos/form-types";
import { MAX_CHANGELOG_ENTRIES } from "@earcanjos/form-types";
import { ResponseWireSchema, SurveyWireSchema } from "@earcanjos/form-types/wire-schemas";
import { sniffImageMime } from "@earcanjos/form-media/image-format";
import { sanitizeFilename } from "@earcanjos/form-media/filename";

// ZIP export/import (PLAN: "export to zip" / "load from zip").
//
// The archive is the *field* exchange format: everything one response needs,
// in files a person can open without this app - the data as JSON, the survey
// definition alongside it, and the photos as real image files instead of
// base64 inside JSON. fflate keeps it dependency-light and synchronous.

export const ZIP_ENTRY_RESPONSE = "data/response.json";
export const ZIP_ENTRY_SURVEY = "data/survey.json";
export const ZIP_ENTRY_CHANGELOG = "data/changelog.json";
export const ZIP_MEDIA_PREFIX = "media/";

// L11 — hostile-archive bounds. An imported zip is untrusted input: a crafted
// archive can hide gigabytes behind a tiny header (decompression bomb) or
// bury the two data entries under a million junk entries. The bounds are
// applied in the fflate filter, BEFORE an entry is decompressed, and every
// media entry is re-checked after extraction (a header can lie about size).
// The per-entry media cap matches images.MAX_IMAGE_BYTES semantics: a photo
// that passed the picker is at most 5 MB, and ZIP photos are post-compression.
export const MAX_ZIP_MEDIA_ENTRY_BYTES = 5_000_000;
// Data entries carry only JSON (photos travel in media/); one huge
// response.json would otherwise be parsed in memory up to the total cap.
export const MAX_ZIP_DATA_ENTRY_BYTES = 10_000_000;
export const MAX_ZIP_ENTRIES = 128;
export const MAX_ZIP_TOTAL_BYTES = 128_000_000;

export interface ParsedResponseZip {
  response: Response;
  survey: SurveyDefinition;
  changelog?: ChangelogEntry[];
  exportedAt: string;
}

const DATA_URL_RE = /^data:[^;]+;base64,/;

function stripDataUrlPrefix(value: string): string {
  const match = value.match(DATA_URL_RE);
  return match ? value.slice(match[0].length) : value;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(stripDataUrlPrefix(base64));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function extensionFor(mimeType: string): string {
  if (mimeType.includes("png")) {
    return "png";
  }
  if (mimeType.includes("webp")) {
    return "webp";
  }
  return "jpg";
}

/** Builds the shareable archive of one response: data + photos as files. */
export async function buildResponseZip(
  survey: SurveyDefinition,
  response: Response,
  changeLog?: ChangelogEntry[],
): Promise<Uint8Array> {
  const entries: Record<string, Uint8Array> = {
    [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response, null, 2)),
    [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(survey, null, 2)),
  };

  // Optional so archives built without an instance (and by older builds) keep
  // their previous shape — machines that read response.json/survey.json are
  // not affected, and readers that want the history find it beside the data.
  if (changeLog && changeLog.length > 0) {
    entries[ZIP_ENTRY_CHANGELOG] = strToU8(JSON.stringify(changeLog, null, 2));
  }

  response.images.forEach((image, index) => {
    const name = `${ZIP_MEDIA_PREFIX}${image.questionId}-${index + 1}.${extensionFor(image.mimeType)}`;
    entries[name] = base64ToBytes(image.base64);
  });

  return zipSync(entries);
}

/**
 * Reads an archive produced by buildResponseZip. Every imported archive is
 * hostile until proven otherwise (L11): entries beyond the expected three
 * shapes are skipped before decompression, and every media entry must be a
 * real image — sniffed from bytes, not from its name — inside the size cap.
 *
 * Throws when the bytes are not a zip, an expected entry is missing, or any
 * media entry fails validation - the caller reports that as "not a survey
 * archive" rather than importing junk. Nothing is stored until parsing
 * succeeds, so a rejection never corrupts the store.
 */
export async function parseResponseZip(bytes: Uint8Array): Promise<ParsedResponseZip> {
  let admitted = 0;
  let totalBytes = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (info) => {
        const isDataEntry =
          info.name === ZIP_ENTRY_RESPONSE ||
          info.name === ZIP_ENTRY_SURVEY ||
          info.name === ZIP_ENTRY_CHANGELOG;
        const isMediaEntry =
          info.name.startsWith(ZIP_MEDIA_PREFIX) &&
          !info.name.slice(ZIP_MEDIA_PREFIX.length).includes("/");
        if (!isDataEntry && !isMediaEntry) {
          return false;
        }
        // An oversized media or data entry is dropped before it is ever
        // inflated; a header that lies still hits the post-extraction cap.
        const perEntryLimit = isMediaEntry
          ? MAX_ZIP_MEDIA_ENTRY_BYTES
          : MAX_ZIP_DATA_ENTRY_BYTES;
        if (info.originalSize > perEntryLimit) {
          return false;
        }
        admitted += 1;
        if (admitted > MAX_ZIP_ENTRIES) {
          return false;
        }
        if (totalBytes + info.originalSize > MAX_ZIP_TOTAL_BYTES) {
          return false;
        }
        totalBytes += info.originalSize;
        return true;
      },
    });
  } catch {
    throw new Error("not a zip archive");
  }

  const responseEntry = files[ZIP_ENTRY_RESPONSE];
  if (!responseEntry) {
    throw new Error(`missing ${ZIP_ENTRY_RESPONSE}`);
  }
  const surveyEntry = files[ZIP_ENTRY_SURVEY];
  if (!surveyEntry) {
    throw new Error(`missing ${ZIP_ENTRY_SURVEY}`);
  }
  const changelogEntry = files[ZIP_ENTRY_CHANGELOG];
  for (const [name, entry] of [
    [ZIP_ENTRY_RESPONSE, responseEntry],
    [ZIP_ENTRY_SURVEY, surveyEntry],
    [ZIP_ENTRY_CHANGELOG, changelogEntry],
  ] as const) {
    if (entry && entry.length > MAX_ZIP_DATA_ENTRY_BYTES) {
      throw new Error(`${name} entry too large`);
    }
  }

  // Both JSON documents are untrusted until the wire schemas accept them:
  // JSON dates arrive as ISO strings and are normalized back to Date objects.
  const parsedResponse = ResponseWireSchema.safeParse(JSON.parse(strFromU8(responseEntry)));
  if (!parsedResponse.success) {
    throw new Error("response entry is not a survey response");
  }
  const response: Response = { ...parsedResponse.data, images: [] };

  const parsedSurvey = SurveyWireSchema.safeParse(JSON.parse(strFromU8(surveyEntry)));
  if (!parsedSurvey.success) {
    throw new Error("survey entry is not a survey definition");
  }
  // The tolerant wire schema keeps old surveys' optional metadata as-is.
  const survey = parsedSurvey.data as SurveyDefinition;

  // The history entry is optional (archives from older builds lack it) but,
  // like everything inside a hostile archive, validated when present: a lying
  // changelog must not flow into the store.
  let changelog: ChangelogEntry[] | undefined;
  if (changelogEntry) {
    const raw: unknown = JSON.parse(strFromU8(changelogEntry));
    if (!Array.isArray(raw)) {
      throw new Error("changelog entry is not a list");
    }
    changelog = raw
      .map((item): ChangelogEntry => {
        if (
          !item ||
          typeof item !== "object" ||
          typeof (item as { at?: unknown }).at !== "string" ||
          Number.isNaN(Date.parse((item as { at: string }).at)) ||
          !Array.isArray((item as { fields?: unknown }).fields) ||
          (item as { fields: unknown[] }).fields.length === 0 ||
          !(item as { fields: unknown[] }).fields.every((f) => typeof f === "string")
        ) {
          throw new Error("changelog entry is malformed");
        }
        const record = item as { at: string; fields: string[]; by?: unknown };
        return {
          at: record.at,
          fields: record.fields as ChangelogEntry["fields"],
          ...(typeof record.by === "string" && record.by ? { by: record.by } : {}),
        };
      })
      .slice(-MAX_CHANGELOG_ENTRIES);
  }

  // Photos travel as files; the base64 the app stores is rebuilt from them so
  // an imported response is indistinguishable from a captured one. The stored
  // form is a full data:-URL (what compressImage produces and <img :src>
  // consumes), so the prefix is restored here — AFTER the bytes passed the
  // magic-byte sniff below (docs/solutions/image-dataurl-canonical-form.md).
  response.images = Object.keys(files)
    .filter((name) => name.startsWith(ZIP_MEDIA_PREFIX))
    .sort()
    .map((name) => {
      const remainder = name.slice(ZIP_MEDIA_PREFIX.length);
      const dot = remainder.lastIndexOf(".");
      if (!remainder || remainder.includes("..") || remainder.includes("\\") || dot <= 0) {
        throw new Error(`unsafe media entry name: ${remainder}`);
      }
      const data = files[name];
      if (data.length > MAX_ZIP_MEDIA_ENTRY_BYTES) {
        throw new Error(`media entry too large: ${remainder}`);
      }
      const sniffed = sniffImageMime(data);
      if (!sniffed) {
        throw new Error(`media entry is not a supported image: ${remainder}`);
      }
      const stem = remainder.slice(0, dot);
      const dash = stem.lastIndexOf("-");
      const questionId = dash <= 0 ? "" : stem.slice(0, dash);
      if (!questionId || !/^[\w.-]{1,128}$/.test(questionId)) {
        throw new Error(`media entry has no usable question id: ${remainder}`);
      }
      return {
        id: `zip-${name.replace(/[^\w]+/g, "-")}`,
        questionId,
        base64: `data:${sniffed};base64,${bytesToBase64(data)}`,
        mimeType: sniffed,
        timestamp: new Date(),
        size: data.length,
      };
    });

  return {
    response,
    survey,
    ...(changelog ? { changelog } : {}),
    exportedAt: new Date().toISOString(),
  };
}

/** Builds the archive plus the filename the share sheet should suggest. */
export async function buildResponseZipWithFilename(
  survey: SurveyDefinition,
  response: Response,
  changeLog?: ChangelogEntry[],
): Promise<{ bytes: Uint8Array; filename: string }> {
  const bytes = await buildResponseZip(survey, response, changeLog);
  const filename = `${sanitizeFilename(response.surveyId, "survey")}.zip`;
  return { bytes, filename };
}
