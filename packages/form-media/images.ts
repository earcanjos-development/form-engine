import type { ImageAttachment } from "@earcanjos/form-types";
import { mimeMatchesSniff, sniffImageMime } from "./image-format.js";

/** Largest file the user may pick, before downscaling. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Photos are stored as base64 inside the response, so what the phone captures is
 * not what we can afford to keep. A modern phone camera produces 4000px JPEGs;
 * at ~1.37x base64 overhead a handful of those exhausts the IndexedDB quota and
 * takes the tab with it. 1600px on the long edge is still more than a surveyor
 * needs to show a crack in a wall.
 */
export const MAX_IMAGE_EDGE = 1600;
export const IMAGE_QUALITY = 0.75;

/** Per-question ceiling, so one question cannot swallow the whole quota. */
export const MAX_IMAGES_PER_QUESTION = 6;

// N3.3 - six photos per question is not enough of a ceiling: six image
// questions at the cap still land ~20 MB of base64 in IndexedDB. The ceiling
// counts *stored* bytes (post-compression), so it tracks real quota use.
export const MAX_RESPONSE_IMAGE_BYTES = 24_000_000;

/** Decoded byte size of a data URL — what the attachment actually costs. */
export function base64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const payload = comma === -1 ? dataUrl : dataUrl.slice(comma + 1);
  if (payload.length === 0) {
    return 0;
  }
  const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
}

/** Longest-edge-constrained dimensions, preserving aspect ratio. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge || longest === 0) {
    return { width, height };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

// ---------------------------------------------------------------------------
// N6.1 — async image dimension decode (non-blocking, Vue-free)
// ---------------------------------------------------------------------------

const DEFAULT_ASPECT_WIDTH = 4;
const DEFAULT_ASPECT_HEIGHT = 3;

export interface ImageDimensions {
  width: number;
  height: number;
}

export async function decodeImageDimensions(dataUrl: string): Promise<ImageDimensions> {
  const fallback: ImageDimensions = { width: DEFAULT_ASPECT_WIDTH, height: DEFAULT_ASPECT_HEIGHT };
  let blob: Blob;
  try {
    blob = dataURLtoBlob(dataUrl);
  } catch {
    return fallback;
  }

  const createUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL.bind(URL)
      : null;
  if (!createUrl) {
    return fallback;
  }

  if (typeof Image === "undefined") {
    return fallback;
  }

  return new Promise<ImageDimensions>((resolve) => {
    const url = createUrl(blob);
    const img = new Image();

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      cleanup();
      resolve(w > 0 && h > 0 ? { width: w, height: h } : fallback);
    };

    img.onerror = () => {
      cleanup();
      resolve(fallback);
    };

    img.src = url;
  });
}

function dataURLtoBlob(dataUrl: string): Blob {
  const [header, data] = dataUrl.split(",", 2);
  const mimeMatch = header.match(/data:(.*?);/);
  const mime = mimeMatch?.[1] ?? "image/jpeg";
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") {
        resolve(result);
        return;
      }
      reject(new Error("Failed to read file"));
    };
    reader.onerror = () => {
      reject(new Error("Failed to read file"));
    };
    reader.readAsDataURL(file);
  });
}

function canUseCanvasDataUrl(): boolean {
  if (typeof document === "undefined" || typeof HTMLCanvasElement === "undefined") {
    return false;
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    canvas.toDataURL("image/jpeg", 0.8);
    return true;
  } catch {
    return false;
  }
}

export async function captureImage(
  file: File,
): Promise<{ base64: string; mimeType: string; size: number }> {
  // Downscale before storing. Where canvas is unavailable (jsdom, locked-down
  // browsers) compressImage falls back to the original data URL, so `size`
  // still reports the real stored cost either way.
  const base64 = await compressImage(file, IMAGE_QUALITY);
  return {
    base64,
    mimeType: file.type,
    size: base64Bytes(base64),
  };
}

export function validateImage(file: File): void {
  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Invalid file type");
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("File too large");
  }
}

/** First bytes of a file, enough for magic-byte sniffing. */
function readFileHead(file: File, length = 16): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
        return;
      }
      reject(new Error("Failed to read file header"));
    };
    reader.onerror = () => {
      reject(new Error("Failed to read file header"));
    };
    reader.readAsArrayBuffer(file.slice(0, length));
  });
}

/**
 * L11 — full ingress validation for one file: the MIME-string and size checks
 * of `validateImage`, plus a magic-byte sniff, so a file whose declared type
 * lies about its contents ("photo.jpg.exe" serving an executable, or a PNG
 * label on JPEG bytes) is rejected while it is still bytes — never after it
 * has become a stored data: URL.
 */
export async function validateImageFile(file: File): Promise<void> {
  validateImage(file);

  const head = await readFileHead(file);
  const sniffed = sniffImageMime(head);
  if (!sniffed) {
    throw new Error("Unrecognized image format");
  }
  if (!mimeMatchesSniff(file.type, sniffed)) {
    throw new Error("File content does not match its declared type");
  }
}

export async function compressImage(
  file: File,
  quality: number,
  maxEdge = MAX_IMAGE_EDGE,
): Promise<string> {
  const fallbackDataUrl = await readFileAsDataURL(file);

  if (!canUseCanvasDataUrl()) {
    return fallbackDataUrl;
  }

  if (typeof createImageBitmap !== "function") {
    return fallbackDataUrl;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const fitted = fitWithin(bitmap.width || 1, bitmap.height || 1, maxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = fitted.width;
    canvas.height = fitted.height;

    const context = canvas.getContext("2d");
    if (!context) {
      return fallbackDataUrl;
    }

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    try {
      return canvas.toDataURL(file.type || "image/jpeg", quality);
    } catch {
      return fallbackDataUrl;
    }
  } catch {
    return fallbackDataUrl;
  }
}

function createAttachmentId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }

  return `img-${Date.now()}`;
}

// Turns a file-input change event into stored attachments. The input allows
// several files, so this returns a list; empty when the event carries no file.
// Throws when any selected file is not a valid image.
export async function handleImageSelection(
  event: Event,
  questionId = "",
): Promise<ImageAttachment[]> {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return [];
  }

  const files = Array.from(target.files ?? []);
  if (files.length === 0) {
    return [];
  }

  for (const file of files) {
    await validateImageFile(file);
  }

  const captured = await Promise.all(files.map(captureImage));

  return captured.map((attachment) => ({
    id: createAttachmentId(),
    questionId,
    base64: attachment.base64,
    mimeType: attachment.mimeType,
    timestamp: new Date(),
    size: attachment.size,
  }));
}

// N3.1 — a single File (e.g. a live-camera snapshot) through the same
// validation + compression path as a file-input selection.
export async function fileToAttachment(file: File, questionId = ""): Promise<ImageAttachment> {
  await validateImageFile(file);
  const attachment = await captureImage(file);
  return {
    id: createAttachmentId(),
    questionId,
    base64: attachment.base64,
    mimeType: attachment.mimeType,
    timestamp: new Date(),
    size: attachment.size,
  };
}
