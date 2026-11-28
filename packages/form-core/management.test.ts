import { describe, it, expect } from "vitest";
import {
  appendChangeLog,
  changedFields,
  formatChangelogEntry,
  lastChangedAt,
  selectDefaultInstances,
  withChangeLog,
  DefaultListInput,
} from "./management";
import type { ChangeField, ChangelogEntry, SurveyInstance } from "@earcanjos/form-types";
import type { Response } from "@earcanjos/form-types";

const instance = (overrides: Partial<SurveyInstance> = {}): SurveyInstance => ({
  id: "inst-1",
  surveyId: "survey-1",
  surveyVersion: "1.0.0",
  propertyRef: "123 Main St",
  archived: false,
  starred: false,
  synced: true,
  locked: false,
  ownerId: "user-1",
  ownerRole: "editor",
  ...overrides,
});

const response = (overrides: Partial<Response> = {}): Response => ({
  id: "resp-1",
  surveyId: "survey-1",
  surveyVersion: "1.0.0",
  answers: { q1: "yes" },
  images: [],
  startedAt: new Date("2026-09-01T10:00:00Z"),
  status: "in-progress",
  ...overrides,
});

describe("appendChangeLog", () => {
  it("creates a new log when none exists", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const result = appendChangeLog(undefined, now, ["created"]);
    expect(result).toEqual([{ at: now, fields: ["created"] }]);
  });

  it("appends to an existing log", () => {
    const log: ChangelogEntry[] = [{ at: new Date("2026-09-01T10:00:00Z"), fields: ["created"] }];
    const now = new Date("2026-09-03T12:00:00Z");
    const result = appendChangeLog(log, now, ["answers"]);
    expect(result).toHaveLength(2);
    expect(result[1].fields).toEqual(["answers"]);
  });

  it("does not mutate the original log", () => {
    const log: ChangelogEntry[] = [{ at: new Date("2026-09-01T10:00:00Z"), fields: ["created"] }];
    const original = [...log];
    appendChangeLog(log, new Date(), ["answers"]);
    expect(log).toEqual(original);
  });

  it("trims to MAX_CHANGELOG_ENTRIES (100)", () => {
    const log: ChangelogEntry[] = Array.from({ length: 100 }, (_, i) => ({
      at: new Date(`2026-01-${String(i + 1).padStart(2, "0")}`),
      fields: ["saved"] as ChangeField[],
    }));
    const result = appendChangeLog(log, new Date("2026-09-03"), ["answers"]);
    expect(result).toHaveLength(100);
    expect(result[0].fields).toEqual(["saved"]);
    expect(result[99].fields).toEqual(["answers"]);
  });

  it("creates new entry with multiple fields", () => {
    const result = appendChangeLog(undefined, new Date(), ["answers", "images"]);
    expect(result[0].fields).toEqual(["answers", "images"]);
  });
});

describe("changedFields", () => {
  it("returns 'created' when prior is undefined", () => {
    const cur = response();
    const curInst = instance();
    expect(changedFields(undefined, cur, undefined, curInst)).toEqual(["created"]);
  });

  it("detects answer changes", () => {
    const prior = response({ answers: { q1: "yes" } });
    const current = response({ answers: { q1: "no" } });
    const inst = instance();
    expect(changedFields(prior, current, inst, inst)).toContain("answers");
  });

  it("reports 'saved' when nothing changed", () => {
    const r = response();
    const inst = instance();
    expect(changedFields(r, r, inst, inst)).toEqual(["saved"]);
  });

  it("detects image changes", () => {
    const prior = response({ images: [] });
    const current = response({
      images: [
        {
          id: "img-1",
          questionId: "q",
          base64: "x",
          mimeType: "image/jpeg",
          timestamp: new Date(),
          size: 100,
        },
      ],
    });
    const inst = instance();
    expect(changedFields(prior, current, inst, inst)).toContain("images");
  });

  it("detects location changes", () => {
    const prior = response({ locations: [] });
    const current = response({
      locations: [{ id: "g1", label: "P1", latitude: 0, longitude: 0, capturedAt: new Date() }],
    });
    const inst = instance();
    expect(changedFields(prior, current, inst, inst)).toContain("locations");
  });

  it("detects status change", () => {
    const prior = response({ status: "in-progress" });
    const current = response({ status: "submitted" });
    const inst = instance();
    expect(changedFields(prior, current, inst, inst)).toContain("status");
  });

  it("detects instance flag changes", () => {
    const r = response();
    const prior = instance({ starred: false });
    const current = instance({ starred: true });
    expect(changedFields(r, r, prior, current)).toContain("starred");
  });

  it("detects archived change", () => {
    const r = response();
    const prior = instance({ archived: false });
    const current = instance({ archived: true });
    expect(changedFields(r, r, prior, current)).toContain("archived");
  });

  it("detects propertyRef change", () => {
    const r = response();
    const prior = instance({ propertyRef: "old" });
    const current = instance({ propertyRef: "new" });
    expect(changedFields(r, r, prior, current)).toContain("propertyRef");
  });

  it("detects answer key reorder as no change (stableStringify)", () => {
    const prior = response({ answers: { a: "1", b: "2" } });
    const current = response({ answers: { b: "2", a: "1" } });
    const inst = instance();
    expect(changedFields(prior, current, inst, inst)).toEqual(["saved"]);
  });
});

describe("lastChangedAt", () => {
  it("returns last changelog entry timestamp", () => {
    const log: ChangelogEntry[] = [
      { at: new Date("2026-09-01"), fields: ["created"] },
      { at: new Date("2026-09-03"), fields: ["answers"] },
    ];
    const inst = instance({ changeLog: log });
    const resp = response();
    expect(lastChangedAt(inst, resp).toISOString()).toBe("2026-09-03T00:00:00.000Z");
  });

  it("falls back to response.startedAt when no log", () => {
    const inst = instance();
    const resp = response({ startedAt: new Date("2026-08-15") });
    expect(lastChangedAt(inst, resp)).toBe(resp.startedAt);
  });

  it("falls back to startedAt for old instances with empty log", () => {
    const inst = instance({ changeLog: [] });
    const resp = response({ startedAt: new Date("2026-08-15") });
    expect(lastChangedAt(inst, resp)).toBe(resp.startedAt);
  });
});

describe("selectDefaultInstances", () => {
  const now = new Date("2026-09-03T12:00:00Z");
  const oldDate = new Date("2026-06-01T12:00:00Z");

  it("includes recent items (within 2 weeks)", () => {
    const items: DefaultListInput[] = [
      { response: response({ startedAt: now }), instance: instance({ id: "i1" }) },
    ];
    const result = selectDefaultInstances(items, now, false);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("i1");
  });

  it("excludes old non-archived items not in top 12", () => {
    const items: DefaultListInput[] = Array.from({ length: 13 }, (_, i) => ({
      response: response({ id: `r${i}`, startedAt: oldDate }),
      instance: instance({ id: `i${i}` }),
    }));
    const result = selectDefaultInstances(items, now, false);
    expect(result).toHaveLength(12);
  });

  // The twelve are the twelve most recent *non-archived* surveys: an archived
  // one is hidden, so it must not take a place among them.
  it("does not let newer archived items crowd out the recent twelve", () => {
    const at = (minutesAgo: number) => new Date(oldDate.getTime() - minutesAgo * 60_000);
    const archived: DefaultListInput[] = Array.from({ length: 5 }, (_, i) => ({
      response: response({ id: `ar${i}`, startedAt: at(i) }),
      instance: instance({ id: `archived${i}`, archived: true }),
    }));
    const live: DefaultListInput[] = Array.from({ length: 15 }, (_, i) => ({
      response: response({ id: `lr${i}`, startedAt: at(10 + i) }),
      instance: instance({ id: `live${i}` }),
    }));
    const result = selectDefaultInstances([...archived, ...live], now, false);
    expect(result.map((i) => i.id)).toEqual(Array.from({ length: 12 }, (_, i) => `live${i}`));
  });

  it("includes starred items regardless of age", () => {
    const filler: DefaultListInput[] = Array.from({ length: 12 }, (_, i) => ({
      response: response({ id: `fr${i}`, startedAt: now }),
      instance: instance({ id: `fi${i}` }),
    }));
    const items: DefaultListInput[] = [
      ...filler,
      {
        response: response({ id: "old-r", startedAt: oldDate }),
        instance: instance({ id: "old-starred", starred: true }),
      },
      {
        response: response({ id: "old-r2", startedAt: oldDate }),
        instance: instance({ id: "old-unstarred", starred: false }),
      },
    ];
    const result = selectDefaultInstances(items, now, false);
    expect(result.map((i) => i.id)).toContain("old-starred");
    expect(result.map((i) => i.id)).not.toContain("old-unstarred");
  });

  it("excludes archived by default", () => {
    const items: DefaultListInput[] = [
      {
        response: response({ startedAt: now }),
        instance: instance({ id: "archived", archived: true }),
      },
    ];
    const result = selectDefaultInstances(items, now, false);
    expect(result).toHaveLength(0);
  });

  it("includes archived when includeArchived is true", () => {
    const items: DefaultListInput[] = [
      {
        response: response({ startedAt: now }),
        instance: instance({ id: "archived", archived: true }),
      },
    ];
    const result = selectDefaultInstances(items, now, true);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("archived");
  });

  it("sorts by lastChangedAt descending, then startedAt, then id", () => {
    const items: DefaultListInput[] = [
      {
        response: response({ id: "r1", startedAt: new Date("2026-09-02") }),
        instance: instance({
          id: "i1",
          changeLog: [{ at: new Date("2026-09-01"), fields: ["saved"] }],
        }),
      },
      {
        response: response({ id: "r2", startedAt: new Date("2026-09-02") }),
        instance: instance({
          id: "i2",
          changeLog: [{ at: new Date("2026-09-03"), fields: ["answers"] }],
        }),
      },
    ];
    const result = selectDefaultInstances(items, now, false);
    expect(result[0].id).toBe("i2");
    expect(result[1].id).toBe("i1");
  });

  it("returns empty for empty input", () => {
    expect(selectDefaultInstances([], now, false)).toEqual([]);
  });
});

describe("withChangeLog", () => {
  it("logs 'created' when neither response nor instance existed", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const next = withChangeLog(undefined, response(), undefined, instance(), now, "user-9");
    expect(next.changeLog).toHaveLength(1);
    expect(next.changeLog![0]).toEqual({ at: now, fields: ["created"], by: "user-9" });
  });

  it("diffs response and instance on an ordinary save", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const prior = response({ answers: { q1: "no" } });
    const next = withChangeLog(prior, response(), instance(), instance(), now, "user-9");
    expect(next.changeLog![0].fields).toEqual(["answers"]);
  });

  it("diffs instance flags only when there is no response transition (toggle)", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const next = withChangeLog(
      undefined,
      undefined,
      instance(),
      instance({ starred: true }),
      now,
      "user-9",
    );
    expect(next.changeLog![0].fields).toEqual(["starred"]);
  });

  it("logs 'created' for the first save of a response whose instance already exists", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const next = withChangeLog(undefined, response(), instance(), instance(), now, "user-9");
    expect(next.changeLog![0].fields).toEqual(["created"]);
  });

  it("falls back to 'saved' when a toggle changed nothing", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const next = withChangeLog(undefined, undefined, instance(), instance(), now);
    expect(next.changeLog![0].fields).toEqual(["saved"]);
    expect(next.changeLog![0].by).toBeUndefined();
  });

  it("keeps prior entries and trims at the cap", () => {
    const now = new Date("2026-09-03T12:00:00Z");
    const log: ChangelogEntry[] = Array.from({ length: 100 }, () => ({
      at: now,
      fields: ["saved"] as ChangeField[],
    }));
    // Real toggles spread the prior instance, so the log rides on nextInstance.
    const next = withChangeLog(
      undefined,
      undefined,
      instance({ changeLog: log }),
      instance({ changeLog: log, starred: true }),
      now,
    );
    expect(next.changeLog).toHaveLength(100);
    expect(next.changeLog![99].fields).toEqual(["starred"]);
  });
});

describe("formatChangelogEntry", () => {
  it("renders when, what and who on one line", () => {
    const line = formatChangelogEntry(
      { at: new Date("2026-09-03T12:00:00Z"), fields: ["answers", "starred"], by: "device-abc123" },
      "en-US",
    );
    expect(line).toContain("answers");
    expect(line).toContain("starred");
    expect(line).toContain("device-abc123");
    expect(line).toMatch(/2026/);
  });

  it("omits the who segment when the entry has no actor", () => {
    const line = formatChangelogEntry(
      { at: new Date("2026-09-03T12:00:00Z"), fields: ["created"] },
      "en-US",
    );
    expect(line).toContain("created");
    expect(line.split("—")).toHaveLength(2);
  });
});
