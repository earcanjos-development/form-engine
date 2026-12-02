import { describe, expect, it } from "vitest";
import {
  answerAsInputValue,
  countMissingRequired,
  formatLocalizedNumber,
  hasAnswerValue,
  nonEmptyToAnswer,
  parseLocalizedNumber,
  stableStringify,
  trimmedToAnswer,
} from "./answers";
import type { Question } from "@earcanjos/form-types";

const question = (id: string, required: boolean): Question => ({
  id,
  type: "text",
  label: id,
  required,
});

describe("hasAnswerValue", () => {
  it("treats undefined, null and blank strings as unanswered", () => {
    expect(hasAnswerValue(undefined)).toBe(false);
    expect(hasAnswerValue(null)).toBe(false);
    expect(hasAnswerValue("   ")).toBe(false);
    expect(hasAnswerValue("")).toBe(false);
  });

  it("treats false and empty arrays correctly", () => {
    // `false` is a deliberate answer to a yes/no question; an empty array is
    // not an answer.
    expect(hasAnswerValue(false)).toBe(true);
    expect(hasAnswerValue([])).toBe(false);
    expect(hasAnswerValue(["a"])).toBe(true);
  });
});

// The blank-is-unanswered rule in the input direction: what a text-like field
// stores. Mirrors the question components' behavior in inquerito-casa.
describe("nonEmptyToAnswer", () => {
  it("maps a cleared field to undefined, so an empty input is unanswered", () => {
    expect(nonEmptyToAnswer("")).toBeUndefined();
  });

  it("stores any non-empty draft as the answer", () => {
    expect(nonEmptyToAnswer("Casa")).toBe("Casa");
    // Faithful to the text input's behavior: only the empty string clears.
    // (hasAnswerValue then counts a whitespace-only stored answer as
    // unanswered — the textarea path avoids the whole edge via the trim.)
    expect(nonEmptyToAnswer(" ")).toBe(" ");
  });
});

describe("trimmedToAnswer", () => {
  it("treats whitespace-only text as unanswered", () => {
    expect(trimmedToAnswer("")).toBeUndefined();
    expect(trimmedToAnswer("   ")).toBeUndefined();
  });

  it("keeps the draft as typed — the trim is a check, not a mutation", () => {
    expect(trimmedToAnswer(" Loja ")).toBe(" Loja ");
  });
});

describe("answerAsInputValue", () => {
  it("renders an absent answer as an empty string, never 'undefined'", () => {
    expect(answerAsInputValue(undefined)).toBe("");
    expect(answerAsInputValue(null)).toBe("");
  });

  it("stringifies every real answer shape", () => {
    expect(answerAsInputValue("Casa")).toBe("Casa");
    expect(answerAsInputValue(0)).toBe("0");
    expect(answerAsInputValue(false)).toBe("false");
  });
});

describe("stableStringify", () => {
  it("is independent of object key order", () => {
    const a = stableStringify({ q1: "Casa", q2: "x" });
    const b = stableStringify({ q2: "x", q1: "Casa" });
    expect(a).toBe(b);
  });

  it("preserves array order (capture order matters)", () => {
    const a = stableStringify({ l: [{ id: "1" }, { id: "2" }] });
    const b = stableStringify({ l: [{ id: "2" }, { id: "1" }] });
    expect(a).not.toBe(b);
  });
});

describe("countMissingRequired", () => {
  const questions = [question("q1", true), question("q2", false), question("q3", true)];

  it("counts only required questions without an answer", () => {
    expect(countMissingRequired(questions, { q1: "yes" })).toBe(1);
    expect(countMissingRequired(questions, { q1: "yes", q3: false })).toBe(0);
  });

  it("ignores blank strings and missing keys", () => {
    expect(countMissingRequired(questions, { q1: "   " })).toBe(2);
    expect(countMissingRequired(questions, {})).toBe(2);
  });

  it("treats a required image question as answered by its attachments", () => {
    const withImage = [question("q1", true), { ...question("q20", true), type: "image" as const }];
    expect(countMissingRequired(withImage, {}, {})).toBe(2);
    expect(countMissingRequired(withImage, {}, { q20: [{ id: "a" }] })).toBe(1);
    expect(countMissingRequired(withImage, { q1: "x" }, { q20: [{ id: "a" }] })).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Batch B3 — L1 locale-neutral parse / format + date validation
// ---------------------------------------------------------------------------

describe("parseLocalizedNumber", () => {
  it("parses pt-BR decimal comma", () => {
    expect(parseLocalizedNumber("1,5", "pt-BR")).toBe(1.5);
    expect(parseLocalizedNumber("1234,56", "pt-BR")).toBe(1234.56);
  });

  it("parses en-US decimal dot", () => {
    expect(parseLocalizedNumber("1.5", "en-US")).toBe(1.5);
    expect(parseLocalizedNumber("1234.56", "en-US")).toBe(1234.56);
  });

  it("strips pt-BR grouping dot", () => {
    expect(parseLocalizedNumber("1.234,56", "pt-BR")).toBe(1234.56);
  });

  it("strips en-US grouping comma", () => {
    expect(parseLocalizedNumber("1,234.56", "en-US")).toBe(1234.56);
  });

  it("returns undefined for blank input", () => {
    expect(parseLocalizedNumber("", "pt-BR")).toBeUndefined();
    expect(parseLocalizedNumber("   ", "en-US")).toBeUndefined();
  });

  it("returns undefined for trailing locale decimal separator", () => {
    expect(parseLocalizedNumber("1,", "pt-BR")).toBeUndefined();
    expect(parseLocalizedNumber("123,", "pt-BR")).toBeUndefined();
  });

  it("accepts zero", () => {
    expect(parseLocalizedNumber("0", "pt-BR")).toBe(0);
    expect(parseLocalizedNumber("0", "en-US")).toBe(0);
  });

  it("returns undefined for non-numeric text", () => {
    expect(parseLocalizedNumber("abc", "pt-BR")).toBeUndefined();
  });
});

describe("formatLocalizedNumber", () => {
  it("formats with pt-BR decimal comma", () => {
    expect(formatLocalizedNumber(1.5, "pt-BR")).toBe("1,5");
  });

  it("formats with en-US decimal dot", () => {
    expect(formatLocalizedNumber(1.5, "en-US")).toBe("1.5");
  });

  it("formats zero", () => {
    expect(formatLocalizedNumber(0, "pt-BR")).toBe("0");
    expect(formatLocalizedNumber(0, "en-US")).toBe("0");
  });

  it("does not use grouping", () => {
    expect(formatLocalizedNumber(1234.56, "pt-BR")).toBe("1234,56");
    expect(formatLocalizedNumber(1234.56, "en-US")).toBe("1234.56");
  });
});

describe("L1 missing semantics for new types", () => {
  it("0 is an answer (not missing)", () => {
    const q = [{ id: "area", type: "number" as const, label: "Area", required: true }];
    expect(countMissingRequired(q, { area: 0 })).toBe(0);
  });

  it("false is an answer (not missing)", () => {
    const q = [{ id: "ok", type: "checkbox" as const, label: "OK", required: true }];
    expect(countMissingRequired(q, { ok: false })).toBe(0);
  });

  it("valid date string is an answer", () => {
    const q = [{ id: "date", type: "date" as const, label: "Date", required: true }];
    expect(countMissingRequired(q, { date: "2026-09-03" })).toBe(0);
  });

  it("blank textarea is NOT an answer", () => {
    const q = [{ id: "notes", type: "textarea" as const, label: "Notes", required: true }];
    expect(countMissingRequired(q, { notes: "" })).toBe(1);
    expect(countMissingRequired(q, { notes: "   " })).toBe(1);
  });

  it("non-blank textarea IS an answer", () => {
    const q = [{ id: "notes", type: "textarea" as const, label: "Notes", required: true }];
    expect(countMissingRequired(q, { notes: "some text" })).toBe(0);
  });
});
