// L11 — cross-platform download-filename sanitization.
//
// Names that end up in `anchor.download` and share-sheet Files can originate
// from hostile input: a response id inside an imported .inqb bundle, a surveyId
// inside an imported ZIP. Nothing here is a security boundary against the
// browser (the download attribute is already path-less), but the name must not
// smuggle traversal fragments, Windows reserved device names, control
// characters or absurd lengths into filesystems it lands on.
//
// Pure string -> string; no DOM, no Vue. Callers append their own trusted
// extension (".json", ".zip", ".pdf") AFTER sanitizing the variable part.

const MAX_FILENAME_LENGTH = 64;

// Windows forbids these as the stem of a filename, with any extension.
const WINDOWS_RESERVED = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  "com1",
  "com2",
  "com3",
  "com4",
  "com5",
  "com6",
  "com7",
  "com8",
  "com9",
  "lpt1",
  "lpt2",
  "lpt3",
  "lpt4",
  "lpt5",
  "lpt6",
  "lpt7",
  "lpt8",
  "lpt9",
]);

/**
 * Reduces an arbitrary string to a safe single filename segment:
 * "../../etc/passwd" -> "etc-passwd", "CON" -> "export-con". Interior dots are
 * kept (ids and survey ids carry them); the caller's trusted extension stays
 * the last one. Empty or fully-hostile input falls back to `fallback`.
 */
export function sanitizeFilename(raw: string, fallback = "export"): string {
  let name = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code >= 32 && code !== 127) {
      name += ch;
    }
  }
  // Everything outside this set — path separators, ":" (NTFS streams),
  // spaces, unicode — becomes one dash; runs of dashes collapse.
  name = name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-{2,}/g, "-");
  // Leading dots/dashes would leave hidden files or ".." fragments; trailing
  // dots and spaces are stripped by Windows on save.
  name = name.replace(/^[.-]+/, "").replace(/[. -]+$/, "");
  if (name.length > MAX_FILENAME_LENGTH) {
    name = name.slice(0, MAX_FILENAME_LENGTH).replace(/[. -]+$/, "");
  }
  if (WINDOWS_RESERVED.has(name.split(".")[0].toLowerCase())) {
    name = `${fallback}-${name}`;
  }
  return name || fallback;
}

const MAX_DISPLAY_LENGTH = 48;
const DISPLAY_TAIL = 16;

/**
 * A user-chosen filename made safe to *show* — in a status line or a plain-text
 * `window.confirm`. Unlike `sanitizeFilename` it keeps accents and spaces (they
 * are the user's words), but drops control characters, because a newline in a
 * confirm dialog lets a hostile name forge a line of the question. Long names
 * are cut in the middle so the extension, the part that tells files apart,
 * stays visible.
 */
export function displayFilename(raw: string, fallback = "file"): string {
  let name = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    name += code < 32 || code === 127 ? " " : ch;
  }
  // Split on whitespace and rejoin: collapses runs and trims in one go
  // without ES2021 replaceAll (tsconfig lib is ES2020).
  const chars = Array.from(name.split(/\s+/).filter(Boolean).join(" "));
  if (chars.length === 0) {
    return fallback;
  }
  if (chars.length <= MAX_DISPLAY_LENGTH) {
    return chars.join("");
  }
  const head = chars.slice(0, MAX_DISPLAY_LENGTH - DISPLAY_TAIL - 1).join("");
  const tail = chars.slice(chars.length - DISPLAY_TAIL).join("");
  return `${head}…${tail}`;
}
