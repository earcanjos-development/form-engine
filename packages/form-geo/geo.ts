import type { GeoPoint } from "@earcanjos/form-types";

export const TILE_SIZE = 256;
export const DEFAULT_ZOOM = 16;

/** How long to wait for a fix before giving up. Outdoors, first fix is slow. */
export const POSITION_TIMEOUT_MS = 15_000;

function createPointId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `geo-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export function isGeolocationAvailable(): boolean {
  // Key presence is not enough: some embedded and privacy-hardened browsers
  // define `navigator.geolocation` as undefined rather than omitting it.
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.geolocation?.getCurrentPosition === "function"
  );
}

/**
 * One GPS fix, as a promise.
 *
 * `enableHighAccuracy` is on because the point of this is a specific spot on a
 * property — an entrance, a boundary marker — not "which town am I in".
 */
export function capturePosition(
  label: string,
  options: PositionOptions = {},
  now: () => Date = () => new Date(),
  newId: () => string = createPointId,
): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (!isGeolocationAvailable()) {
      reject(new Error("Geolocation unavailable"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          id: newId(),
          label,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? position.coords.accuracy
            : undefined,
          capturedAt: now(),
        });
      },
      (error) => {
        reject(new Error(error.message || "Could not get a position"));
      },
      { enableHighAccuracy: true, timeout: POSITION_TIMEOUT_MS, maximumAge: 0, ...options },
    );
  });
}

/** Six decimals is ~0.11 m — finer than any consumer GPS fix. */
export function formatCoordinates(point: GeoPoint): string {
  return `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`;
}

/**
 * A universal Maps link. On a phone this opens the Google Maps app; pasted into
 * WhatsApp it unfurls as a map card that the recipient can tap to navigate. That
 * is why the shared artifact is this link and not a rendered image — an image
 * cannot be navigated to.
 */
export function googleMapsUrl(point: GeoPoint): string {
  return `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`;
}

// --- static map -------------------------------------------------------------
// Rendered from OpenStreetMap raster tiles: no API key, so no secret to leak
// from a client-only bundle, and nothing to bill. Tiles are plain <img>, so an
// offline device simply shows no map rather than failing.

export function tileUrl(zoom: number, x: number, y: number): string {
  return `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
}

/** Web-Mercator projection: fractional tile coordinates for a point. */
export function toTileCoordinates(point: GeoPoint, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const latitude = (point.latitude * Math.PI) / 180;
  return {
    x: ((point.longitude + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2) * n,
  };
}

export interface StaticMapTile {
  key: string;
  url: string;
  /** Offset in CSS pixels from the top-left of the viewport. */
  left: number;
  top: number;
}

export interface StaticMap {
  tiles: StaticMapTile[];
  /** Where the marker sits, in CSS pixels from the top-left of the viewport. */
  marker: { left: number; top: number };
  width: number;
  height: number;
}

/**
 * Lays out a 3x3 block of tiles inside `width`x`height`, translated so the point
 * lands dead centre. Three tiles a side covers a 768px span, which is wider than
 * any preview we render, so the viewport is never short of map.
 */
export function staticMap(
  point: GeoPoint,
  { zoom = DEFAULT_ZOOM, width = 320, height = 200 } = {},
): StaticMap {
  const n = 2 ** zoom;
  const centre = toTileCoordinates(point, zoom);
  const centreX = Math.floor(centre.x);
  const centreY = Math.floor(centre.y);

  // Where the point sits inside the 3x3 block, in pixels.
  const pointX = (1 + centre.x - centreX) * TILE_SIZE;
  const pointY = (1 + centre.y - centreY) * TILE_SIZE;

  const offsetX = width / 2 - pointX;
  const offsetY = height / 2 - pointY;

  const tiles: StaticMapTile[] = [];
  for (let dy = 0; dy < 3; dy += 1) {
    for (let dx = 0; dx < 3; dx += 1) {
      const x = centreX + dx - 1;
      const y = centreY + dy - 1;
      // Longitude wraps; latitude does not, so skip tiles off the poles.
      if (y < 0 || y >= n) {
        continue;
      }
      const wrappedX = ((x % n) + n) % n;
      tiles.push({
        key: `${zoom}/${wrappedX}/${y}`,
        url: tileUrl(zoom, wrappedX, y),
        left: offsetX + dx * TILE_SIZE,
        top: offsetY + dy * TILE_SIZE,
      });
    }
  }

  return { tiles, marker: { left: width / 2, top: height / 2 }, width, height };
}

// --- sharing ----------------------------------------------------------------

export function canShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

export function locationShareText(point: GeoPoint): string {
  return `${point.label}\n${formatCoordinates(point)}\n${googleMapsUrl(point)}`;
}

/**
 * Every captured point as one message. A surveyor who marked the entrance, the
 * meter and a boundary wants to send all three, not repeat the share three
 * times.
 */
export function locationsShareText(points: GeoPoint[], title: string): string {
  return [title, ...points.map((point) => locationShareText(point))].join("\n\n");
}

export type ShareOutcome = "shared" | "copied" | "unsupported";

/** A file share adds "cancelled": the surveyor dismissed the sheet. Not a
 *  failure to fall back from (no download instead), but not a share either. */
export type FileShareOutcome = "shared" | "cancelled" | "unsupported";

/**
 * Web Share Level 2 — sharing an actual file rather than a link. This is what
 * puts WhatsApp, Mail and AirDrop in front of the user with the PDF attached.
 * Support is narrower than `navigator.share`, and `canShare({ files })` is the
 * only reliable test, so it is checked per call.
 */
export function canShareFiles(files: File[]): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files })
  );
}

/** Shares a file if the device can, and reports whether it did. */
export async function shareFile(file: File, title: string): Promise<FileShareOutcome> {
  if (!canShareFiles([file])) {
    return "unsupported";
  }

  try {
    await navigator.share({ files: [file], title });
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return "cancelled";
    }
    return "unsupported";
  }
}

/**
 * Hands the location to the OS share sheet — WhatsApp, Messages, email, whatever
 * the device offers. Falls back to the clipboard on desktop browsers with no
 * share sheet, and reports which happened so the UI can say so.
 */
export async function shareLocations(points: GeoPoint[], title: string): Promise<ShareOutcome> {
  if (points.length === 0) {
    return "unsupported";
  }

  const text = locationsShareText(points, title);
  // A single point gets a `url` too, so the receiving app can unfurl it as a
  // map card. Several points have no one url to unfurl.
  const payload: ShareData =
    points.length === 1 ? { title, text, url: googleMapsUrl(points[0]) } : { title, text };

  if (canShare()) {
    try {
      await navigator.share(payload);
      return "shared";
    } catch (error) {
      // A user dismissing the sheet is not a failure worth reporting further.
      if (error instanceof DOMException && error.name === "AbortError") {
        return "shared";
      }
    }
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return "copied";
    } catch {
      return "unsupported";
    }
  }

  return "unsupported";
}
