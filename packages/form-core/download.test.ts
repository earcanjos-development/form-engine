import { describe, it, expect } from "vitest";
import { downloadBlob, exportToJSON, generateFilename } from "@earcanjos/form-core/download";
import * as deprecatedExportAlias from "@earcanjos/form-core/export";
import type { Response } from "@earcanjos/form-types";

describe("Task #7: Export", () => {
  const mockResponse: Response = {
    id: "resp-1",
    surveyId: "survey-1",
    surveyVersion: "1.0.0",
    answers: { q1: "answer1", q2: true, q3: 42 },
    images: [],
    startedAt: new Date("2024-01-15T10:00:00"),
    completedAt: new Date("2024-01-15T10:15:00"),
    status: "submitted",
  };

  describe("exportToJSON", () => {
    it("should export response as JSON", () => {
      const json = exportToJSON(mockResponse);
      const parsed = JSON.parse(json);

      expect(parsed.response.id).toBe("resp-1");
      expect(parsed.response.surveyVersion).toBe("1.0.0");
      expect(parsed.exportedAt).toBeDefined();
    });

    it("should include form_version", () => {
      const json = exportToJSON(mockResponse);
      const parsed = JSON.parse(json);

      expect(parsed.response.surveyVersion).toBe("1.0.0");
    });

    it("should include images as base64", () => {
      const responseWithImage: Response = {
        ...mockResponse,
        images: [
          {
            id: "img-1",
            questionId: "q20",
            base64: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
            mimeType: "image/jpeg",
            timestamp: new Date(),
            size: 1024,
          },
        ],
      };

      const json = exportToJSON(responseWithImage);
      const parsed = JSON.parse(json);

      expect(parsed.response.images.length).toBe(1);
      expect(parsed.response.images[0].base64).toBeTruthy();
    });

    it("should be valid JSON", () => {
      const json = exportToJSON(mockResponse);
      expect(() => JSON.parse(json)).not.toThrow();
    });
  });

  describe("generateFilename", () => {
    it("should generate valid filename", () => {
      const filename = generateFilename("survey-response");

      expect(filename).toMatch(/^survey-response-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    });

    it("should include timestamp", () => {
      const filename = generateFilename("export");

      expect(filename).toContain("export-");
    });

    it("should include file extension", () => {
      const jsonFilename = generateFilename("data", "json");
      const csvFilename = generateFilename("data", "csv");

      expect(jsonFilename).toMatch(/\.json$/);
      expect(csvFilename).toMatch(/\.csv$/);
    });

    it("sanitizes a hostile prefix (L11)", () => {
      expect(generateFilename("../../etc/passwd")).toMatch(
        /^etc-passwd-\d{4}-\d{2}-\d{2}-\d{6}\.json$/,
      );
      expect(generateFilename("con")).toMatch(/^export-con-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
      expect(generateFilename("")).toMatch(/^export-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    });
  });

  describe("downloadBlob", () => {
    it("hands the blob and filename to an injected sink", () => {
      const blob = new Blob(["payload"], { type: "application/json" });
      const seen: Array<{ blob: Blob; filename: string }> = [];
      downloadBlob("response.json", blob, (b, filename) => {
        seen.push({ blob: b, filename });
      });
      expect(seen).toEqual([{ blob, filename: "response.json" }]);
    });

    it("no-ops through the DOM default outside a real browser", () => {
      // jsdom defines document but not URL.createObjectURL, so the default
      // sink's guard returns before touching the DOM.
      expect(() => downloadBlob("response.json", new Blob(["x"]))).not.toThrow();
    });
  });

  describe("the deprecated ./export alias", () => {
    it("re-exports every download name", () => {
      expect(typeof deprecatedExportAlias.exportToJSON).toBe("function");
      expect(typeof deprecatedExportAlias.generateFilename).toBe("function");
      expect(typeof deprecatedExportAlias.downloadBlob).toBe("function");
      expect(typeof deprecatedExportAlias.downloadFile).toBe("function");
    });
  });
});
