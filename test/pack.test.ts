// Pack-and-import smoke test for changed packages.
//
// The workspace resolves every @earcanjos/* package through the
// `@earcanjos/source` export condition (vitest.config.ts), so the normal
// suite never sees the published artifact: a missing entry in `files`, a
// broken `exports` target or an unresolvable relative `.js` specifier would
// pass until a consumer installs the tarball.
//
// This test packs each package changed since the PR base (all packages on
// main), extracts the tarball into a temp dir outside the tree, and imports
// every `exports` entry in both modes: the source condition (transpiled from
// the extracted `.ts` files) and the built `default` entry, both under plain
// Node ESM.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const packagesRoot = join(root, "packages");

type ExportTarget = string | { [condition: string]: ExportTarget };

type PackageManifest = {
  name: string;
  exports?: Record<string, ExportTarget>;
};

const packageDirs = readdirSync(packagesRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(packagesRoot, entry.name, "package.json")))
  .map((entry) => entry.name)
  .sort();

function git(args: string[]): string | undefined {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}

function changedPackageDirs(): string[] {
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  const baseRef = process.env.BASE_REF ? `origin/${process.env.BASE_REF}` : "origin/main";
  const base = git(["rev-parse", "--verify", "--quiet", baseRef]);
  if (!base) {
    return packageDirs;
  }
  const head = git(["rev-parse", "HEAD"]);
  if (branch === "main" || (branch === "HEAD" && head === base)) {
    return packageDirs;
  }
  const mergeBase = git(["merge-base", base, "HEAD"]) ?? base;
  const committed = git(["diff", "--name-only", mergeBase]) ?? "";
  const untracked = git(["ls-files", "--others", "--exclude-standard", "packages"]) ?? "";
  const files = `${committed}\n${untracked}`.split("\n").filter(Boolean);
  return packageDirs.filter((dir) => files.some((file) => file.startsWith(`packages/${dir}/`)));
}

function collectTargets(target: ExportTarget, source: Set<string>, built: Set<string>): void {
  if (typeof target === "string") {
    built.add(target);
    return;
  }
  const sourceTarget = target["@earcanjos/source"];
  if (typeof sourceTarget === "string") source.add(sourceTarget);
  const defaultTarget = target.default ?? target.import;
  if (typeof defaultTarget === "string") built.add(defaultTarget);
}

function extractTarball(tarball: string, destination: string): void {
  execFileSync("tar", ["-xzf", tarball, "-C", destination], { stdio: ["ignore", "pipe", "pipe"] });
}

function sourceTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "dist") sourceTsFiles(full, out);
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function importInNode(files: string[], cwd: string): void {
  const script = [
    'import { pathToFileURL } from "node:url";',
    'const files = JSON.parse(process.env.PACK_ENTRIES);',
    "for (const file of files) await import(pathToFileURL(file).href);",
  ].join("\n");
  execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd,
    env: { ...process.env, PACK_ENTRIES: JSON.stringify(files) },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const selected = changedPackageDirs();

describe("packed packages expose importable exports entries", () => {
  if (selected.length === 0) {
    it("has no changed packages to pack", () => {
      expect(selected).toEqual([]);
    });
  }

  for (const dir of selected) {
    it(`${dir}: packs and imports every exports entry (source and dist)`, { timeout: 60_000 }, () => {
      const packagePath = join(packagesRoot, dir);
      const manifest = JSON.parse(readFileSync(join(packagePath, "package.json"), "utf8")) as PackageManifest;
      expect(manifest.exports, `${dir} has no exports`).toBeDefined();

      const work = mkdtempSync(join(tmpdir(), "form-engine-pack-"));
      try {
        const packDir = join(work, "tarball");
        mkdirSync(packDir);
        const packOutput = execFileSync(
          "npm",
          ["pack", "--workspace", `packages/${dir}`, "--pack-destination", packDir, "--json"],
          { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        );
        const [packInfo] = JSON.parse(packOutput) as { filename: string }[];
        const extractRoot = join(work, "extracted");
        mkdirSync(extractRoot);
        extractTarball(join(packDir, packInfo.filename), extractRoot);

        const extractedPackage = join(extractRoot, "package");
        const sourceSet = new Set<string>();
        const distSet = new Set<string>();
        for (const target of Object.values(manifest.exports ?? {})) {
          collectTargets(target, sourceSet, distSet);
        }
        const sourceEntries = [...sourceSet];
        const distEntries = [...distSet];
        expect(sourceEntries.length, `${dir} exports have no @earcanjos/source target`).toBeGreaterThan(0);
        expect(distEntries.length, `${dir} exports have no default target`).toBeGreaterThan(0);

        const distFiles: string[] = [];
        for (const entry of distEntries) {
          const file = resolve(extractedPackage, entry);
          expect(existsSync(file), `${dir} tarball is missing ${entry}`).toBe(true);
          distFiles.push(file);
        }

        // A temp mirror of the extracted package lets plain Node import the
        // source entries too: transpile the shipped `.ts` files (removing type
        // imports and emitting `.js` beside the relative `.js` specifiers the
        // source already uses). A source file missing from `files` breaks the
        // import here.
        const sourceRoot = join(work, "source");
        const sourcePackage = join(sourceRoot, "package");
        mkdirSync(sourcePackage, { recursive: true });
        writeFileSync(join(sourcePackage, "package.json"), readFileSync(join(extractedPackage, "package.json")));
        for (const file of sourceTsFiles(extractedPackage)) {
          const rel = relative(extractedPackage, file);
          const output = ts.transpileModule(readFileSync(file, "utf8"), {
            fileName: rel,
            compilerOptions: {
              module: ts.ModuleKind.ESNext,
              target: ts.ScriptTarget.ES2022,
              isolatedModules: true,
            },
            reportDiagnostics: true,
          });
          if (output.diagnostics?.length) {
            throw new Error(`${dir} ${rel}: ${ts.formatDiagnostics(output.diagnostics, {
              getCanonicalFileName: (name) => name,
              getCurrentDirectory: () => extractedPackage,
              getNewLine: () => "\n",
            })}`);
          }
          const target = join(sourcePackage, rel.replace(/\.ts$/, ".js"));
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, output.outputText);
        }

        const sourceFiles: string[] = [];
        for (const entry of sourceEntries) {
          expect(existsSync(resolve(extractedPackage, entry)), `${dir} tarball is missing ${entry}`).toBe(true);
          const mirrorEntry = resolve(sourcePackage, entry.replace(/\.ts$/, ".js"));
          expect(existsSync(mirrorEntry), `${dir} source mirror is missing ${entry}`).toBe(true);
          sourceFiles.push(mirrorEntry);
        }

        symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "dir");
        importInNode([...sourceFiles, ...distFiles], work);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    });
  }
});
