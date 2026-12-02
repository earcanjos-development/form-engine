import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedTileUrl, rememberTile } from "./tile-cache";

// jsdom ships no Cache API, so the module's absent-caches path is the default
// here and every other path gets a minimal stub.
afterEach(() => {
  vi.unstubAllGlobals();
});

function stubCaches(cache: Record<string, unknown>): { opened: string[]; deleted: string[] } {
  const opened: string[] = [];
  const deleted: string[] = [];
  vi.stubGlobal("caches", {
    open: vi.fn(async (name: string) => {
      opened.push(name);
      return cache;
    }),
    delete: vi.fn(async (name: string) => {
      deleted.push(name);
      return true;
    }),
  });
  return { opened, deleted };
}

describe("tile cache", () => {
  it("cleans the legacy cache once, then keeps writing under the package name", async () => {
    const { opened, deleted } = stubCaches({ add: vi.fn(async () => {}) });

    await rememberTile("https://tile.example/1.png");
    await rememberTile("https://tile.example/2.png");

    expect(opened).toEqual(["form-geo-osm-tiles", "form-geo-osm-tiles"]);
    expect(deleted).toEqual(["psa-osm-tiles"]);
  });

  it("returns the network url when no tile is cached", async () => {
    stubCaches({ match: vi.fn(async () => undefined) });

    await expect(cachedTileUrl("https://tile.example/1.png")).resolves.toBe(
      "https://tile.example/1.png",
    );
  });

  it("returns a blob url for a tile the cache holds", async () => {
    stubCaches({ match: vi.fn(async () => ({ blob: async () => new Blob(["px"]) })) });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:tile" });

    await expect(cachedTileUrl("https://tile.example/1.png")).resolves.toBe("blob:tile");
  });

  it("stays silent when the Cache API is absent", async () => {
    await expect(cachedTileUrl("https://tile.example/1.png")).resolves.toBe(
      "https://tile.example/1.png",
    );
    await expect(rememberTile("https://tile.example/1.png")).resolves.toBeUndefined();
  });
});
