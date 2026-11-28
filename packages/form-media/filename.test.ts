import { describe, expect, it } from "vitest";
import { displayFilename, sanitizeFilename } from "./filename";

describe("sanitizeFilename", () => {
  it("keeps a clean name untouched", () => {
    expect(sanitizeFilename("survey-response")).toBe("survey-response");
    expect(sanitizeFilename("05-fast")).toBe("05-fast");
    expect(sanitizeFilename("resp-e2e-1")).toBe("resp-e2e-1");
  });

  it("keeps interior dots so ids and versions survive", () => {
    expect(sanitizeFilename("photo.jpg.exe")).toBe("photo.jpg.exe");
    expect(sanitizeFilename("00-original.1.0.0")).toBe("00-original.1.0.0");
  });

  it("removes path traversal fragments from hostile names", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("etc-passwd");
    expect(sanitizeFilename("..\\..\\windows\\system32")).toBe("windows-system32");
    expect(sanitizeFilename("/absolute/path")).toBe("absolute-path");
    expect(sanitizeFilename("..")).toBe("export");
  });

  it("replaces characters a filesystem would reject", () => {
    expect(sanitizeFilename("a/b c:d")).toBe("a-b-c-d");
    expect(sanitizeFilename('what?"*<>|')).toBe("what");
  });

  it("removes control characters", () => {
    expect(sanitizeFilename("re\u0000sp\u001bonse")).toBe("response");
    expect(sanitizeFilename("ok\u007fname")).toBe("okname");
  });

  it("strips trailing dots and spaces (Windows drops them on save)", () => {
    expect(sanitizeFilename("name. ")).toBe("name");
    expect(sanitizeFilename("name...")).toBe("name");
  });

  it("guards Windows reserved device names", () => {
    expect(sanitizeFilename("CON")).toBe("export-CON");
    expect(sanitizeFilename("com1.json")).toBe("export-com1.json");
    expect(sanitizeFilename("nul", "response")).toBe("response-nul");
  });

  it("caps the length to something every filesystem accepts", () => {
    const long = "x".repeat(300);
    expect(sanitizeFilename(long)).toHaveLength(64);
    // The cap must not reintroduce a trailing dot: "a".repeat(63) + ".exe"
    const dotted = `${"a".repeat(63)}.exe`;
    expect(sanitizeFilename(dotted).endsWith(".")).toBe(false);
  });

  it("falls back when nothing safe remains", () => {
    expect(sanitizeFilename("", "response")).toBe("response");
    expect(sanitizeFilename("///", "survey")).toBe("survey");
    expect(sanitizeFilename("   ")).toBe("export");
    expect(sanitizeFilename("汇报")).toBe("export");
  });
});

// Showing a name the user picked is a different job from writing one to disk:
// accents and spaces are the user's own words and stay, but the name reaches a
// plain-text window.confirm, where a newline could forge a line of the dialog.
describe("displayFilename", () => {
  it("keeps accents and spaces, which sanitizeFilename would destroy", () => {
    expect(displayFilename("Relatório casa 2.inqb")).toBe("Relatório casa 2.inqb");
  });

  it("strips control characters so a name cannot forge dialog lines", () => {
    const forged = "a.inqb\n\nOK deletes everything.inqb";
    const codes = Array.from(displayFilename(forged), (ch) => ch.charCodeAt(0));
    expect(codes.every((code) => code >= 32 && code !== 127)).toBe(true);
    expect(displayFilename("tab\there.zip")).toBe("tab here.zip");
  });

  it("collapses whitespace runs and trims", () => {
    expect(displayFilename("  a   b.zip  ")).toBe("a b.zip");
  });

  it("shortens a long name in the middle, so the extension still shows", () => {
    const shown = displayFilename(`${"x".repeat(200)}.inqb`);
    expect(shown.length).toBeLessThanOrEqual(48);
    expect(shown).toContain("…");
    expect(shown.endsWith(".inqb")).toBe(true);
  });

  it("falls back when nothing printable remains", () => {
    expect(displayFilename("\u0000\n", "file")).toBe("file");
  });
});
