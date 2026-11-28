// Content identity at four granularities off one tree (PLAN Track H):
//
//   file        sha256 of the bytes as served              (H1, in each catalog)
//   survey set  over the sorted (file, sha256) pairs       (H2)
//   brand       over the brand file + its survey-set hash  (H2)
//   release     over the code hash + the brand hash        (H2)
//
// Pure over its inputs, WebCrypto underneath (`crypto.subtle`), so the same
// functions run at build time in Node and at survey-load time in a browser.
//
// What these are NOT: authentication. A self-reported hash identifies a build;
// it cannot prove who made it. A hostile origin serves a matching catalog and
// survey alike. Signatures can layer on later over the same tree.
//
// Build date is deployment information, not identity — a no-change rebuild
// must name the same release — so no function here takes a date.

const encoder = new TextEncoder();

// Separates fields so ("ab","c") and ("a","bc") never hash alike. NUL cannot
// occur in a file name, a hex digest or canonical JSON.
const SEP = "\u0000";

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  return toHex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

export async function verifySha256(bytes: Uint8Array, expected: string): Promise<boolean> {
  return (await sha256Hex(bytes)) === expected.toLowerCase();
}

export function shortHash(hex: string, length = 8): string {
  return hex.slice(0, length);
}

/** JSON with object keys sorted at every depth, so key order is not identity. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export interface HashedFile {
  file: string;
  sha256: string;
}

export async function surveySetHash(entries: readonly HashedFile[]): Promise<string> {
  const missing = entries.find((entry) => !entry.sha256);
  if (missing) {
    throw new Error(`No sha256 for ${missing.file}; run the survey hash generator`);
  }
  const lines = [...entries]
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .map((entry) => `${entry.file}${SEP}${entry.sha256.toLowerCase()}`);
  return sha256Hex(lines.join("\n"));
}

export async function brandHash(brand: unknown, setHash: string): Promise<string> {
  return sha256Hex(`${canonicalJson(brand)}${SEP}${setHash}`);
}

export async function releaseHash(codeHash: string, brandHashHex: string): Promise<string> {
  return sha256Hex(`${codeHash}${SEP}${brandHashHex}`);
}
