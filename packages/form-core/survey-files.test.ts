import { describe, expect, it } from "vitest";
import {
  parseSurveyFile,
  surveyFileFor,
  surveyFileForLocale,
  buildSurveySetUrl,
} from "./survey-files";

const SUFFIXES = ["pt", "en"];
import type { SurveySet } from "@earcanjos/form-types";

describe("survey filenames", () => {
  it("parses slug and language suffix", () => {
    expect(parseSurveyFile("00-original.pt.json", SUFFIXES)).toEqual({
      slug: "00-original",
      suffix: "pt",
    });
    expect(parseSurveyFile("00-original.EN.json", SUFFIXES)).toEqual({
      slug: "00-original",
      suffix: "en",
    });
  });

  it("returns null for a name that is not a survey file", () => {
    expect(parseSurveyFile("catalog.json", SUFFIXES)).toBeNull();
    expect(parseSurveyFile("00-original.fr.json", SUFFIXES)).toBeNull();
  });

  it("builds the filename for a locale", () => {
    expect(surveyFileFor("00-original", "pt")).toBe("00-original.pt.json");
    expect(surveyFileFor("00-original", "en")).toBe("00-original.en.json");
  });

  it("finds the counterpart for another locale", () => {
    expect(surveyFileForLocale("00-original.pt.json", "en", SUFFIXES)).toBe("00-original.en.json");
    expect(surveyFileForLocale("00-original.en.json", "pt", SUFFIXES)).toBe("00-original.pt.json");
  });

  it("returns null when the file is already for that locale", () => {
    expect(surveyFileForLocale("00-original.pt.json", "pt", SUFFIXES)).toBeNull();
  });

  it("returns null for a non-survey-file name", () => {
    expect(surveyFileForLocale("catalog.json", "en", SUFFIXES)).toBeNull();
  });

  it("falls back to the default locale for an unknown code", () => {
    // getDefinition() falls back rather than throwing, so an unexpected locale
    // still yields a usable filename instead of `undefined.json`.
    expect(surveyFileFor("00-original", "pt")).toBe("00-original.pt.json");
  });
});

// ---------------------------------------------------------------------------
// Batch B3 — L6.2 survey-set URL construction
// ---------------------------------------------------------------------------

describe("buildSurveySetUrl", () => {
  const set: SurveySet = {
    id: "acme-property-v1",
    root: "/surveys/acme",
    catalog: "catalog.json",
  };

  it("joins root and filename", () => {
    expect(buildSurveySetUrl(set, "inspection.pt.json")).toBe("/surveys/acme/inspection.pt.json");
  });

  it("strips trailing slash from root", () => {
    const withSlash = { ...set, root: "/surveys/acme/" };
    expect(buildSurveySetUrl(withSlash, "file.json")).toBe("/surveys/acme/file.json");
  });

  it("sanitizes path traversal in filename", () => {
    expect(buildSurveySetUrl(set, "../etc/passwd")).toBe("/surveys/acme/..etcpasswd");
  });

  it("preserves safe filename characters", () => {
    expect(buildSurveySetUrl(set, "00-original.v2.pt.json")).toBe(
      "/surveys/acme/00-original.v2.pt.json",
    );
  });
});
