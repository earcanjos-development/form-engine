import { describe, expect, it, vi, beforeEach } from "vitest";
import { answerText, buildResponsePdf, computePhotoHeight, pdfFilename } from "@earcanjos/form-export/pdf";
import type { Response, SurveyDefinition } from "@earcanjos/form-types";
import * as images from "@earcanjos/form-media/images";

vi.mock("@earcanjos/form-media/images");

const mockedDecode = vi.mocked(images.decodeImageDimensions);

const labels = {
  title: "SurveyDefinition",
  started: "Started",
  status: "Status",
  location: "Location",
  unanswered: "Not answered",
  photos: "Photos",
  changelog: "Change history",
  yes: "Yes",
  no: "No",
  statusText: "In progress",
  locale: "en-US",
};

function survey(): SurveyDefinition {
  return {
    id: "00-original",
    version: "1.0.0",
    title: "Property SurveyDefinition",
    description: "Test",
    questions: [
      { id: "q1", type: "text", label: "Property type", required: true },
      { id: "q2", type: "checkbox", label: "Has commerce nearby", required: false },
      { id: "q3", type: "text", label: "Which shop", required: false, showIf: { q2: true } },
      { id: "q4", type: "image", label: "Front of the property", required: false },
    ],
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
  };
}

function response(overrides: Partial<Response> = {}): Response {
  return {
    id: "00-original-2026-08-29T10:00:00.000Z",
    surveyId: "00-original",
    surveyVersion: "1.0.0",
    answers: { q1: "Casa", q2: true, q3: "Loja XPTO" },
    images: [],
    startedAt: new Date("2026-08-29T10:00:00.000Z"),
    status: "in-progress",
    ...overrides,
  };
}

describe("answerText", () => {
  const words = { unanswered: "Not answered", yes: "Yes", no: "No" };

  it("renders each answer shape as something a person reads", () => {
    expect(answerText("Casa", words)).toBe("Casa");
    expect(answerText(true, words)).toBe("Yes");
    expect(answerText(false, words)).toBe("No");
    expect(answerText(["A", "B"], words)).toBe("A, B");
    expect(answerText(42, words)).toBe("42");
  });

  // CODEBASE_STATE rule 4: an unanswered question is undefined, and the PDF has
  // to say so rather than printing an empty line.
  it("marks an unanswered question", () => {
    expect(answerText(undefined, words)).toBe("Not answered");
    expect(answerText("", words)).toBe("Not answered");
    expect(answerText([], words)).toBe("Not answered");
  });

  // jsPDF's built-in Helvetica encodes WinAnsi (Latin-1 plus a few marks), and
  // draws anything else as a stray glyph: the old ✓/✗ both printed as "'", so
  // ticked and unticked read the same in every shared report.
;
});

describe("pdfFilename", () => {
  it("leads with the survey and the date so exports sort", () => {
    const name = pdfFilename(response());

    expect(name.startsWith("00-original-2026-08-29-")).toBe(true);
    expect(name.endsWith(".pdf")).toBe(true);
  });

  // Response ids are built from an ISO timestamp, so they contain colons.
  it("strips characters a filesystem would reject, from every part", () => {
    for (const name of [pdfFilename(response()), pdfFilename(response({ surveyId: "a/b c:d" }))]) {
      expect(name, name).not.toMatch(/[/\\:*?"<>|\s]/);
      expect(name.endsWith(".pdf"), name).toBe(true);
    }
  });

  it("distinguishes two responses to the same survey on the same day", () => {
    const first = pdfFilename(response({ id: "00-original-2026-08-29T10:00:00.000Z" }));
    const second = pdfFilename(response({ id: "00-original-2026-08-29T14:31:07.412Z" }));

    expect(first).not.toBe(second);
  });
});

describe("buildResponsePdf", () => {
  // jsPDF writes its text streams uncompressed, so the words are in the bytes.
  const textOf = async (blob: Blob): Promise<string> => blob.text();

  it("states the status in the reader's words, not the stored code", async () => {
    const text = await textOf(await buildResponsePdf(survey(), response(), labels));

    expect(text).toContain("Status: In progress");
    expect(text).not.toContain("in-progress");
  });

  it("dates the start in the app's language, not the browser's", async () => {
    const text = await textOf(
      await buildResponsePdf(survey(), response(), { ...labels, locale: "pt-BR" }),
    );
    const expected = new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date("2026-08-29T10:00:00.000Z"));

    expect(text).toContain(`Started: ${expected}`);
  });

  it("produces a PDF blob", async () => {
    const blob = await buildResponsePdf(survey(), response(), labels);

    expect(blob.type).toContain("pdf");
    expect(blob.size).toBeGreaterThan(0);
  });

  it("grows with each captured location it has to list", async () => {
    const point = {
      id: "geo-1",
      label: "Entrance",
      latitude: 38.707751,
      longitude: -9.136592,
      accuracy: 12,
      capturedAt: new Date("2026-08-29T10:05:00.000Z"),
    };

    const none = await buildResponsePdf(survey(), response(), labels);
    const one = await buildResponsePdf(survey(), response({ locations: [point] }), labels);
    const two = await buildResponsePdf(
      survey(),
      response({ locations: [point, { ...point, id: "geo-2", label: "Water meter" }] }),
      labels,
    );

    expect(one.size).toBeGreaterThan(none.size);
    expect(two.size).toBeGreaterThan(one.size);
  });

  // A branch the surveyor never saw must not appear as unanswered work.
  it("builds a smaller document when branching hides questions", async () => {
    const shown = await buildResponsePdf(survey(), response(), labels);
    const hidden = await buildResponsePdf(
      survey(),
      response({ answers: { q1: "Casa", q2: false } }),
      labels,
    );

    expect(hidden.size).toBeLessThan(shown.size);
  });

  it("grows with changelog lines appended as the history section", async () => {
    const withoutHistory = await buildResponsePdf(survey(), response(), labels);
    const withHistory = await buildResponsePdf(survey(), response(), labels, [
      "Sep 3, 2026, 12:00 PM — answers — device-1",
      "Sep 3, 2026, 2:30 PM — starred — device-1",
    ]);

    expect(withHistory.size).toBeGreaterThan(withoutHistory.size);
  });

  it("survives a corrupt attachment instead of failing the whole export", async () => {
    const blob = await buildResponsePdf(
      survey(),
      response({
        images: [
          {
            id: "img-1",
            questionId: "q4",
            base64: "not-a-real-image",
            mimeType: "image/jpeg",
            timestamp: new Date("2026-08-29T10:02:00.000Z"),
            size: 16,
          },
        ],
      }),
      labels,
    );

    expect(blob.size).toBeGreaterThan(0);
  });

  beforeEach(() => {
    mockedDecode.mockReset();
    mockedDecode.mockResolvedValue({ width: 4, height: 3 });
  });

  // N6.1 — photos lay out at their decoded aspect ratio, not a forced 4:3 box.
  it("produces different heights for landscape vs portrait dimensions", async () => {
    mockedDecode.mockResolvedValueOnce({ width: 4, height: 2 });
    const landscape = await computePhotoHeight("data:image/png;base64,ls");

    mockedDecode.mockResolvedValueOnce({ width: 2, height: 4 });
    const portrait = await computePhotoHeight("data:image/png;base64,pt");

    // Landscape: 78/2 = 39mm.  Portrait: 78/0.5 = 156mm → capped at 100mm.
    expect(landscape).toBe(39);
    expect(portrait).toBe(100);
    expect(landscape).not.toBe(portrait);
  });

  it("caps very tall images at PHOTO_MAX_HEIGHT (100mm)", async () => {
    mockedDecode.mockResolvedValueOnce({ width: 2, height: 20 });
    const height = await computePhotoHeight("data:image/png;base64,tl");

    // 78 / 0.1 = 780mm without the cap → 100mm with it.
    expect(height).toBe(100);
  });

  it("falls back to 4:3 height when decodeImageDimensions returns the fallback", async () => {
    mockedDecode.mockResolvedValueOnce({ width: 4, height: 3 });
    const fallback = await computePhotoHeight("data:image/jpeg;base64,fb");

    // 4:3 → 78 / 1.333… = 58.5mm
    expect(fallback).toBe(58.5);
  });
});
