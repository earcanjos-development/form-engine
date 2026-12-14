import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import {
  MAX_ZIP_MEDIA_ENTRY_BYTES,
  ZIP_ENTRY_CHANGELOG,
  ZIP_ENTRY_RESPONSE,
  ZIP_ENTRY_SURVEY,
  ZIP_MEDIA_PREFIX,
  buildResponseZip,
  parseResponseZip,
} from "./zip";
import type { Response, SurveyDefinition } from "@earcanjos/form-types";
import type { ChangelogEntry } from "@earcanjos/form-types";

const JPEG_PAYLOAD = "/9j/4AAQSkZJRgABAQ==";
const JPEG_PAYLOAD_BARE = JPEG_PAYLOAD; // stored without the data: prefix
const PNG_PAYLOAD = "iVBORw0KGgoAAAANSUhEUg==";

const survey: SurveyDefinition = {
  id: "05-fast",
  version: "1.0.0",
  title: "Property SurveyDefinition — Fast",
  description: "Test",
  questions: [
    { id: "q1", type: "text", label: "Q1", required: true },
    { id: "q20", type: "image", label: "Photos", required: false },
  ],
  createdAt: new Date("2026-09-01T10:00:00Z"),
  updatedAt: new Date("2026-09-01T10:00:00Z"),
};

const response: Response = {
  id: "05-fast-2026-09-01T10-00-00-000Z",
  surveyId: "05-fast",
  surveyVersion: "1.0.0",
  answers: { q1: "Brick" },
  images: [
    {
      id: "img-1",
      questionId: "q20",
      // Bare base64 (the pre-canonical-form storage) of bytes that carry a
      // real JPEG magic — L11 sniffs media entries on import.
      base64: JPEG_PAYLOAD_BARE,
      mimeType: "image/jpeg",
      timestamp: new Date("2026-09-01T11:00:00Z"),
      size: 13,
    },
  ],
  locations: [],
  startedAt: new Date("2026-09-01T10:05:00Z"),
  completedAt: new Date("2026-09-01T10:40:00Z"),
  status: "submitted",
};

describe("buildResponseZip", () => {
  it("carries the response, the survey and the photos as separate entries", async () => {
    const bytes = await buildResponseZip(survey, response);
    const names = Object.keys(unzipSync(bytes));

    expect(names).toContain(ZIP_ENTRY_RESPONSE);
    expect(names).toContain(ZIP_ENTRY_SURVEY);
    expect(names.some((name) => name.startsWith("media/q20-"))).toBe(true);
  });

  it("names photo entries after their question and index", async () => {
    const bytes = await buildResponseZip(survey, response);
    const names = Object.keys(unzipSync(bytes));
    expect(names).toContain("media/q20-1.jpg");
  });

  it("omits the changelog entry when none is given", async () => {
    const bytes = await buildResponseZip(survey, response);
    expect(Object.keys(unzipSync(bytes))).not.toContain(ZIP_ENTRY_CHANGELOG);
  });

  it("carries the changelog as its own data entry when given", async () => {
    const changeLog: ChangelogEntry[] = [
      { at: new Date("2026-09-02T09:30:00Z"), fields: ["answers"], by: "device-1" },
    ];
    const bytes = await buildResponseZip(survey, response, changeLog);
    const names = Object.keys(unzipSync(bytes));
    expect(names).toContain(ZIP_ENTRY_CHANGELOG);
  });
});

describe("changelog in the archive", () => {
  it("round-trips the changelog through parseResponseZip", async () => {
    const changeLog: ChangelogEntry[] = [
      { at: "2026-09-02T09:30:00.000Z", fields: ["answers", "starred"], by: "device-1" },
      { at: "2026-09-03T18:00:00.000Z", fields: ["status"] },
    ];
    const bytes = await buildResponseZip(survey, response, changeLog);
    const parsed = await parseResponseZip(bytes);

    expect(parsed.changelog).toEqual(changeLog);
  });

  it("leaves changelog undefined for archives without the entry", async () => {
    const bytes = await buildResponseZip(survey, response);
    const parsed = await parseResponseZip(bytes);
    expect(parsed.changelog).toBeUndefined();
  });

  it("rejects a changelog entry that is not a list", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const hostile = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(survey)),
      [ZIP_ENTRY_CHANGELOG]: strToU8(JSON.stringify({ at: "lies" })),
    });
    await expect(parseResponseZip(hostile)).rejects.toThrow("changelog entry");
  });

  it("rejects a changelog entry whose items are malformed", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const hostile = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(survey)),
      [ZIP_ENTRY_CHANGELOG]: strToU8(JSON.stringify([{ at: 5, fields: [] }])),
    });
    await expect(parseResponseZip(hostile)).rejects.toThrow("changelog entry");
  });

  // A date string that does not parse is as malformed as a number: the entry
  // lands on a management card, which formats it and would throw.
  it("rejects a changelog entry whose date does not parse", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const hostile = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(survey)),
      [ZIP_ENTRY_CHANGELOG]: strToU8(JSON.stringify([{ at: "lies", fields: ["answers"] }])),
    });
    await expect(parseResponseZip(hostile)).rejects.toThrow("changelog entry");
  });
});

describe("parseResponseZip", () => {
  it("round-trips a built archive back into a response and survey", async () => {
    const bytes = await buildResponseZip(survey, response);
    const parsed = await parseResponseZip(bytes);

    expect(parsed.response.id).toBe(response.id);
    expect(parsed.response.answers).toEqual(response.answers);
    expect(parsed.survey.id).toBe(survey.id);
    expect(parsed.survey.questions).toHaveLength(2);
    expect(parsed.exportedAt).toBeTruthy();
  });

  it("rejects bytes that are not a zip at all", async () => {
    const junk = new Uint8Array([80, 75, 3, 4, 1, 2, 3]);
    await expect(parseResponseZip(junk)).rejects.toThrow();
  });

  it("rejects a zip whose response entry is missing", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const foreign = zipSync({ "readme.txt": strToU8("not a survey") });
    await expect(parseResponseZip(foreign)).rejects.toThrow(ZIP_ENTRY_RESPONSE);
  });
});

const prefixedImageResponse: Response = {
  id: "prefixed-2026-09-01T10-00-00-000Z",
  surveyId: "05-fast",
  surveyVersion: "1.0.0",
  answers: { q1: "Concrete" },
  images: [
    {
      id: "img-jpeg",
      questionId: "q20",
      base64: `data:image/jpeg;base64,${JPEG_PAYLOAD}`,
      mimeType: "image/jpeg",
      timestamp: new Date("2026-09-01T11:00:00Z"),
      size: 14,
    },
    {
      id: "img-png",
      questionId: "q20",
      base64: `data:image/png;base64,${PNG_PAYLOAD}`,
      mimeType: "image/png",
      timestamp: new Date("2026-09-01T11:01:00Z"),
      size: 16,
    },
  ],
  locations: [],
  startedAt: new Date("2026-09-01T10:05:00Z"),
  completedAt: new Date("2026-09-01T10:40:00Z"),
  status: "submitted",
};

describe("buildResponseZip with data:-URL-prefixed base64", () => {
  it("does not throw InvalidCharacterError on real data:-URL photos", async () => {
    const bytes = await buildResponseZip(survey, prefixedImageResponse);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
  });

  it("places the decoded image bytes in correct media/ entries", async () => {
    const bytes = await buildResponseZip(survey, prefixedImageResponse);
    const names = Object.keys(unzipSync(bytes));

    expect(names).toContain(`${ZIP_MEDIA_PREFIX}q20-1.jpg`);
    expect(names).toContain(`${ZIP_MEDIA_PREFIX}q20-2.png`);
  });
});

describe("parseResponseZip with data:-URL round-trip", () => {
  it("restores the data: prefix so ImageAttachment.base64 is a usable data:-URL", async () => {
    const bytes = await buildResponseZip(survey, prefixedImageResponse);
    const parsed = await parseResponseZip(bytes);

    expect(parsed.response.images).toHaveLength(2);

    const jpegImg = parsed.response.images.find((img) => img.mimeType === "image/jpeg");
    expect(jpegImg).toBeDefined();
    expect(jpegImg!.base64).toBe(`data:image/jpeg;base64,${JPEG_PAYLOAD}`);

    const pngImg = parsed.response.images.find((img) => img.mimeType === "image/png");
    expect(pngImg).toBeDefined();
    expect(pngImg!.base64).toBe(`data:image/png;base64,${PNG_PAYLOAD}`);
  });

  it("round-trips the actual bytes (decode produces identical payload)", async () => {
    const bytes = await buildResponseZip(survey, prefixedImageResponse);
    const parsed = await parseResponseZip(bytes);

    const jpegImg = parsed.response.images.find((img) => img.mimeType === "image/jpeg")!;
    const rawBase64 = jpegImg.base64.split(",")[1];
    const decoded = atob(rawBase64);
    expect(decoded).toBe(atob(JPEG_PAYLOAD));
  });
});

describe("parseResponseZip with bare base64 (backward compat)", () => {
  it("round-trips old bare-base64 images and restores the data: prefix", async () => {
    const bytes = await buildResponseZip(survey, response);
    const parsed = await parseResponseZip(bytes);

    const img = parsed.response.images[0];
    expect(img.base64).toBe(`data:image/jpeg;base64,${response.images[0].base64}`);
  });
});

// ---------------------------------------------------------------------------
// L11 — hostile-archive fixtures: an imported zip is untrusted input.
// ---------------------------------------------------------------------------

const { zipSync, strToU8 } = await import("fflate");

const HOSTILE_RESPONSE = {
  id: "hostile-1",
  surveyId: "05-fast",
  surveyVersion: "1.0.0",
  answers: {},
  images: [],
  startedAt: "2026-09-01T10:05:00.000Z",
  status: "submitted",
};

const HOSTILE_SURVEY = {
  id: "05-fast",
  version: "1.0.0",
  title: "Hostile survey",
  description: "Fixture",
  questions: [],
};

function makeZip(entries: Record<string, Uint8Array>): Uint8Array {
  return zipSync({
    [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(HOSTILE_RESPONSE)),
    [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(HOSTILE_SURVEY)),
    ...entries,
  });
}

describe("parseResponseZip with hostile archives (L11)", () => {
  it("rejects a media entry whose bytes are not a supported image", async () => {
    const bytes = makeZip({
      "media/q1-1.jpg": strToU8("definitely not an image, not even close"),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow(/not a supported image/);
  });

  it("rejects an executable smuggled under an image name (photo.jpg.exe pattern)", async () => {
    const pe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const bytes = makeZip({ "media/q1-1.jpg": pe });
    await expect(parseResponseZip(bytes)).rejects.toThrow(/not a supported image/);
  });

  it("drops a media entry whose name escapes the media directory (no disk write, no import)", async () => {
    const bytes = makeZip({
      [`${ZIP_MEDIA_PREFIX}../../etc/passwd.jpg`]: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    });
    const parsed = await parseResponseZip(bytes);
    expect(parsed.response.images).toHaveLength(0);
    expect(parsed.response.id).toBe("hostile-1");
  });

  it("drops a media entry nested deeper than media/", async () => {
    const bytes = makeZip({
      "media/sub/q1-1.jpg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    });
    const parsed = await parseResponseZip(bytes);
    expect(parsed.response.images).toHaveLength(0);
  });

  it("rejects a dotted media name that slips past the filter: '..jpg'", async () => {
    const bytes = makeZip({
      "media/..jpg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow(/unsafe media entry name/);
  });

  it("rejects a media entry without a usable question id", async () => {
    const bytes = makeZip({ "media/nostem.jpg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) });
    await expect(parseResponseZip(bytes)).rejects.toThrow(/no usable question id/);
  });

  it("never corrupts the store on rejection: a hostile zip fails before anything is saved", async () => {
    const bytes = makeZip({ "media/q1-1.jpg": strToU8("junk bytes") });
    await expect(parseResponseZip(bytes)).rejects.toThrow();
    // parseResponseZip is pure input -> parsed value; rejection means no
    // response object escapes to the caller to be saved.
  });

  it("rejects a data entry larger than the 10 MB per-entry cap", async () => {
    const oversized = {
      ...HOSTILE_RESPONSE,
      answers: { q1: "x".repeat(20_000_000) },
    };
    const bytes = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(oversized)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(HOSTILE_SURVEY)),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow(/data\/response\.json|too large/);
  });

  it("imports a normal-sized data entry under the cap", async () => {
    const bytes = makeZip({});
    const parsed = await parseResponseZip(bytes);
    expect(parsed.response.id).toBe("hostile-1");
  });

  it("drops an oversized media entry (decompression-bomb guard) and imports the rest", async () => {
    const bomb = new Uint8Array(MAX_ZIP_MEDIA_ENTRY_BYTES + 1);
    const bytes = makeZip({
      "media/q1-1.jpg": bomb,
      "media/q2-1.jpg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    });
    const parsed = await parseResponseZip(bytes);

    expect(parsed.response.images).toHaveLength(1);
    expect(parsed.response.images[0].questionId).toBe("q2");
    expect(parsed.response.id).toBe("hostile-1");
  });

  it("ignores unexpected entry shapes entirely", async () => {
    const bytes = makeZip({
      "scripts/install.sh": strToU8("rm -rf /"),
      "../../evil.txt": strToU8("traversal entry name"),
    });
    const parsed = await parseResponseZip(bytes);
    expect(parsed.response.id).toBe("hostile-1");
  });

  it("derives the stored mime from sniffed bytes, not the entry name", async () => {
    // PNG signature inside a file named .jpg — the sniff wins.
    const bytes = makeZip({
      "media/q1-1.jpg": new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
    const parsed = await parseResponseZip(bytes);
    expect(parsed.response.images[0].mimeType).toBe("image/png");
    expect(parsed.response.images[0].base64).toMatch(/^data:image\/png;base64,/);
  });

  it("rejects a response whose answers contain a non-answer object", async () => {
    const response = { ...HOSTILE_RESPONSE, answers: { q1: { nested: "object" } } };
    const bytes = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(HOSTILE_SURVEY)),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow("response entry is not a survey response");
  });

  it("rejects a response whose startedAt is not a date string", async () => {
    const response = { ...HOSTILE_RESPONSE, startedAt: "not-a-date" };
    const bytes = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(HOSTILE_SURVEY)),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow("response entry is not a survey response");
  });

  it("rejects a response whose status is not a known status", async () => {
    const response = { ...HOSTILE_RESPONSE, status: "archived" };
    const bytes = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(response)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(HOSTILE_SURVEY)),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow("response entry is not a survey response");
  });

  it("rejects a survey whose question element is not an object", async () => {
    const survey = { ...HOSTILE_SURVEY, questions: ["not-a-question"] };
    const bytes = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(HOSTILE_RESPONSE)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(survey)),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow("survey entry is not a survey definition");
  });

  it("rejects a survey whose question element has an unknown type", async () => {
    const survey = {
      ...HOSTILE_SURVEY,
      questions: [{ id: "q1", type: "essay", label: "Q1" }],
    };
    const bytes = zipSync({
      [ZIP_ENTRY_RESPONSE]: strToU8(JSON.stringify(HOSTILE_RESPONSE)),
      [ZIP_ENTRY_SURVEY]: strToU8(JSON.stringify(survey)),
    });
    await expect(parseResponseZip(bytes)).rejects.toThrow("survey entry is not a survey definition");
  });

  it("accepts a WebP media entry", async () => {
    const webp = [0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];
    const bytes = makeZip({ "media/q1-1.webp": new Uint8Array(webp) });
    const parsed = await parseResponseZip(bytes);
    expect(parsed.response.images[0].mimeType).toBe("image/webp");
  });
});

// ---------------------------------------------------------------------------
// Backward compatibility: an archive exported before the wire schemas landed.
// The fixture has no changelog, bare-base64 legacy images, and a survey with
// none of the newer optional metadata (schemaVersion, surveySet, locale).
// ---------------------------------------------------------------------------

describe("legacy archive fixture", () => {
  const fixture = () =>
    new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", "legacy-archive.zip")));

  it("imports an archive produced before the wire schemas existed", async () => {
    const parsed = await parseResponseZip(fixture());

    expect(parsed.response.id).toBe("legacy-2026-08-01T09-00-00-000Z");
    expect(parsed.response.surveyId).toBe("05-fast");
    expect(parsed.response.surveyVersion).toBe("1.0.0");
    expect(parsed.response.answers).toEqual({ q1: "Brick", q2: 42, q3: true });
    expect(parsed.response.startedAt).toBeInstanceOf(Date);
    expect(parsed.response.startedAt.toISOString()).toBe("2026-08-01T09:00:00.000Z");
    expect(parsed.response.completedAt).toBeUndefined();
    expect(parsed.response.status).toBe("submitted");
    expect(parsed.changelog).toBeUndefined();

    expect(parsed.survey.id).toBe("05-fast");
    expect(parsed.survey.questions.map((question) => question.id)).toEqual([
      "q1",
      "q2",
      "q3",
      "q20",
    ]);
    expect(parsed.survey.createdAt).toBeInstanceOf(Date);

    expect(parsed.response.images).toHaveLength(1);
    expect(parsed.response.images[0].questionId).toBe("q20");
    expect(parsed.response.images[0].mimeType).toBe("image/jpeg");
    expect(parsed.response.images[0].base64).toBe(
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==",
    );
  });

  it("round-trips the legacy fixture through buildResponseZip", async () => {
    const first = await parseResponseZip(fixture());
    const rebuilt = await buildResponseZip(first.survey, first.response, first.changelog);
    const second = await parseResponseZip(rebuilt);

    expect(second.response.id).toBe(first.response.id);
    expect(second.response.answers).toEqual(first.response.answers);
    expect(second.response.images).toHaveLength(1);
    expect(second.response.images[0].base64).toBe(first.response.images[0].base64);
    expect(second.survey.id).toBe(first.survey.id);
    expect(second.survey.questions).toHaveLength(first.survey.questions.length);
  });
});
