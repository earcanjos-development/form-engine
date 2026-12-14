import type { Response } from "@earcanjos/form-types";
import { sanitizeFilename } from "@earcanjos/form-media/filename";

function formatTimestamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  const second = String(date.getSeconds()).padStart(2, "0");

  return `${year}-${month}-${day}-${hour}${minute}${second}`;
}

export function exportToJSON(response: Response): string {
  return JSON.stringify({
    response,
    exportedAt: new Date().toISOString(),
  });
}

export function generateFilename(prefix: string, ext = "json"): string {
  return `${sanitizeFilename(prefix)}-${formatTimestamp(new Date())}.${ext}`;
}

function domSink(blob: Blob, filename: string): void {
  if (
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof document === "undefined"
  ) {
    return;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Saves an already-built Blob through a sink — the DOM anchor by default, or
 * whatever a caller injects. The PDF path never becomes a string.
 */
export function downloadBlob(
  filename: string,
  blob: Blob,
  sink: (blob: Blob, filename: string) => void = domSink,
): void {
  sink(blob, filename);
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  downloadBlob(filename, new Blob([content], { type: mimeType }));
}
