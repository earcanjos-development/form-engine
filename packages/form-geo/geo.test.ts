import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ZOOM,
  TILE_SIZE,
  canShare,
  capturePosition,
  formatCoordinates,
  googleMapsUrl,
  isGeolocationAvailable,
  locationShareText,
  locationsShareText,
  shareFile,
  shareLocations,
  staticMap,
  tileUrl,
  toTileCoordinates,
} from "./geo";
import type { GeoPoint } from "@earcanjos/form-types";

// Lisbon, Praça do Comércio.
const point: GeoPoint = {
  id: "geo-1",
  label: "Entrance",
  latitude: 38.707751,
  longitude: -9.136592,
  accuracy: 12.4,
  capturedAt: new Date("2026-08-29T10:00:00.000Z"),
};

function stubNavigator(patch: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(patch)) {
    Object.defineProperty(navigator, key, { value, configurable: true, writable: true });
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("geo: links", () => {
  it("formats coordinates to GPS-meaningful precision", () => {
    expect(formatCoordinates(point)).toBe("38.707751, -9.136592");
  });

  // This link is the shared artifact: WhatsApp unfurls it as a tappable map
  // card, which a rendered image could never be.
  it("builds a universal Google Maps link", () => {
    expect(googleMapsUrl(point)).toBe(
      "https://www.google.com/maps/search/?api=1&query=38.707751,-9.136592",
    );
  });

  it("puts the label, the coordinates and the link in the shared text", () => {
    const text = locationShareText(point);

    expect(text).toContain("Entrance");
    expect(text).toContain("38.707751, -9.136592");
    expect(text).toContain(googleMapsUrl(point));
  });

  // Someone who marked the entrance, the meter and a boundary sends all three.
  it("gathers every point into one message", () => {
    const meter = { ...point, id: "geo-2", label: "Water meter", latitude: 38.71 };
    const text = locationsShareText([point, meter], "Survey location");

    expect(text.startsWith("Survey location")).toBe(true);
    expect(text).toContain("Entrance");
    expect(text).toContain("Water meter");
    expect(text).toContain(googleMapsUrl(meter));
  });
});

describe("geo: static map", () => {
  it("projects a point to fractional tile coordinates", () => {
    const tile = toTileCoordinates(point, 16);

    // Lisbon sits in the western hemisphere, north of the equator.
    expect(tile.x).toBeGreaterThan(0);
    expect(tile.x).toBeLessThan(2 ** 16);
    expect(tile.y).toBeGreaterThan(0);
    expect(tile.y).toBeLessThan(2 ** 16);
    // Greenwich is the x midpoint at any zoom; Lisbon is just west of it.
    expect(tile.x).toBeLessThan(2 ** 16 / 2);
  });

  it("builds a keyless OpenStreetMap tile URL", () => {
    expect(tileUrl(16, 31, 24)).toBe("https://tile.openstreetmap.org/16/31/24.png");
  });

  it("lays out a 3x3 block with the point dead centre", () => {
    const map = staticMap(point, { width: 320, height: 180 });

    expect(map.tiles).toHaveLength(9);
    expect(map.marker).toEqual({ left: 160, top: 90 });
    expect(map.width).toBe(320);
    expect(map.height).toBe(180);
  });

  it("covers the whole viewport with tiles", () => {
    const map = staticMap(point, { width: 320, height: 180 });

    const left = Math.min(...map.tiles.map((tile) => tile.left));
    const top = Math.min(...map.tiles.map((tile) => tile.top));
    const right = Math.max(...map.tiles.map((tile) => tile.left)) + TILE_SIZE;
    const bottom = Math.max(...map.tiles.map((tile) => tile.top)) + TILE_SIZE;

    expect(left).toBeLessThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(0);
    expect(right).toBeGreaterThanOrEqual(320);
    expect(bottom).toBeGreaterThanOrEqual(180);
  });

  it("wraps longitude at the date line instead of asking for a negative tile", () => {
    const dateLine: GeoPoint = { ...point, latitude: 0, longitude: 179.999 };

    const map = staticMap(dateLine, { zoom: 4 });

    for (const tile of map.tiles) {
      const [, x, y] = tile.key.split("/").map(Number);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(2 ** 4);
      expect(y).toBeGreaterThanOrEqual(0);
    }
  });

  it("drops tiles that would fall off the poles", () => {
    const map = staticMap({ ...point, latitude: 85, longitude: 0 }, { zoom: 2 });

    expect(map.tiles.length).toBeLessThan(9);
    expect(map.tiles.every((tile) => Number(tile.key.split("/")[2]) >= 0)).toBe(true);
  });

  it("defaults to a zoom that shows a property, not a country", () => {
    expect(DEFAULT_ZOOM).toBeGreaterThanOrEqual(15);
  });
});

describe("geo: capture", () => {
  it("reports when the device has no location service", async () => {
    stubNavigator({ geolocation: undefined });

    expect(isGeolocationAvailable()).toBe(false);
    await expect(capturePosition("Entrance")).rejects.toThrow("Geolocation unavailable");
  });

  it("resolves a fix with its label, accuracy and a capture time", async () => {
    const at = new Date("2026-08-29T12:00:00.000Z");
    stubNavigator({
      geolocation: {
        getCurrentPosition: (success: PositionCallback) =>
          success({
            coords: { latitude: 1.5, longitude: -2.5, accuracy: 8 },
          } as GeolocationPosition),
      },
    });

    const fix = await capturePosition(
      "Entrance",
      {},
      () => at,
      () => "geo-9",
    );

    expect(fix).toEqual({
      id: "geo-9",
      label: "Entrance",
      latitude: 1.5,
      longitude: -2.5,
      accuracy: 8,
      capturedAt: at,
    });
  });

  it("omits accuracy the device does not report", async () => {
    stubNavigator({
      geolocation: {
        getCurrentPosition: (success: PositionCallback) =>
          success({
            coords: { latitude: 1, longitude: 2, accuracy: Number.NaN },
          } as GeolocationPosition),
      },
    });

    expect((await capturePosition("Entrance")).accuracy).toBeUndefined();
  });

  it("surfaces the reason a fix failed", async () => {
    stubNavigator({
      geolocation: {
        getCurrentPosition: (_success: PositionCallback, failure?: PositionErrorCallback) =>
          failure?.({ message: "User denied Geolocation" } as GeolocationPositionError),
      },
    });

    await expect(capturePosition("Entrance")).rejects.toThrow("User denied Geolocation");
  });
});

describe("geo: sharing", () => {
  it("uses the OS share sheet when there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share });

    expect(canShare()).toBe(true);
    await expect(shareLocations([point], "Survey location")).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Survey location", url: googleMapsUrl(point) }),
    );
  });

  // One point can unfurl as a map card; several have no single url to unfurl.
  it("omits url when sharing several points", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share });

    await shareLocations([point, { ...point, id: "geo-2", label: "Meter" }], "Survey location");

    expect(share.mock.calls[0][0].url).toBeUndefined();
    expect(share.mock.calls[0][0].text).toContain("Meter");
  });

  it("does nothing when there is no point to share", async () => {
    const share = vi.fn();
    stubNavigator({ share });

    await expect(shareLocations([], "Survey location")).resolves.toBe("unsupported");
    expect(share).not.toHaveBeenCalled();
  });

  // A file share the surveyor dismisses is not a failure (no fallback
  // download) but not a share either: callers must not report "Shared".
  it("reports a dismissed file share as cancelled, not shared", async () => {
    const file = new File(["%PDF"], "survey.pdf", { type: "application/pdf" });
    stubNavigator({
      canShare: vi.fn().mockReturnValue(true),
      share: vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError")),
    });

    await expect(shareFile(file, "Survey")).resolves.toBe("cancelled");
  });

  it("reports a completed file share as shared", async () => {
    const file = new File(["%PDF"], "survey.pdf", { type: "application/pdf" });
    stubNavigator({
      canShare: vi.fn().mockReturnValue(true),
      share: vi.fn().mockResolvedValue(undefined),
    });

    await expect(shareFile(file, "Survey")).resolves.toBe("shared");
  });

  // Dismissing the sheet is a choice, not an error to fall back from.
  it("treats a dismissed share sheet as handled", async () => {
    stubNavigator({
      share: vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError")),
    });

    await expect(shareLocations([point], "Survey location")).resolves.toBe("shared");
  });

  it("falls back to the clipboard where there is no share sheet", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });

    await expect(shareLocations([point], "Survey location")).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledWith(locationsShareText([point], "Survey location"));
  });

  it("reports when neither is available", async () => {
    stubNavigator({ share: undefined, clipboard: undefined });

    await expect(shareLocations([point], "Survey location")).resolves.toBe("unsupported");
  });
});
