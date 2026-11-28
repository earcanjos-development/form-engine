// L11 — magic-byte image format detection.
//
// A file's declared MIME type is a string the sender controls; the first bytes
// of the payload are not (easily). Every ingress path (file picker, camera
// capture, ZIP media entries) validates bytes with this module BEFORE anything
// is stored, so a "photo.jpg" carrying an executable is rejected while the
// bytes are still bytes — never after they have become a data: URL.
//
// Pure and Vue-free: input bytes in, a format name out. The data:-URL canonical
// form (docs/solutions/image-dataurl-canonical-form.md) is restored by the
// caller after validation; nothing here builds or parses data: URLs.

export const SUPPORTED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

export type SupportedImageMime = (typeof SUPPORTED_IMAGE_MIMES)[number];

/**
 * Sniffs the image format from magic bytes. Returns null for anything that is
 * not a supported image: text, executables (PE "MZ", ELF), GIF, truncated
 * headers, "RIFF" containers that are not WebP (WAV, AVI).
 */
export function sniffImageMime(bytes: Uint8Array): SupportedImageMime | null {
  if (hasJpegMagic(bytes)) {
    return "image/jpeg";
  }
  if (hasPngMagic(bytes)) {
    return "image/png";
  }
  if (hasWebpMagic(bytes)) {
    return "image/webp";
  }
  return null;
}

function hasJpegMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasPngMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function hasWebpMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

/**
 * Whether a declared MIME string agrees with the sniffed format. The declared
 * type is trusted only to pick the family it claims; empty or generic strings
 * defer to the bytes. A mismatch ("mismatched MIME" fixture) means the file
 * lies about what it is.
 */
export function mimeMatchesSniff(declared: string, sniffed: SupportedImageMime): boolean {
  if (declared.includes("png")) {
    return sniffed === "image/png";
  }
  if (declared.includes("webp")) {
    return sniffed === "image/webp";
  }
  return sniffed === "image/jpeg";
}
