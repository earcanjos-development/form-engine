// N4.2 - last-seen OSM tiles survive offline: every successfully loaded tile
// is remembered in the browser's Cache API, and the next visit to the same
// spot reads from there when the network is gone. No API key, no backend -
// the browser stores public raster tiles the app already fetched.

const CACHE_NAME = "form-geo-osm-tiles";

// The 0.1.x releases cached under the consuming app's old acronym. Delete the
// orphan once, so existing installs do not carry a dead cache forever: tiles
// simply re-fetch into the new name on the next online map view.
const LEGACY_CACHE_NAME = "psa-osm-tiles";
let legacyCleaned = false;

async function deleteLegacyCache(): Promise<void> {
  if (legacyCleaned || typeof caches === "undefined") {
    return;
  }
  legacyCleaned = true;
  try {
    await caches.delete(LEGACY_CACHE_NAME);
  } catch {
    // A partial/private-mode Cache API must never break the map.
  }
}

/** The cached blob URL when the tile was seen before; the network URL otherwise. */
export async function cachedTileUrl(url: string): Promise<string> {
  if (typeof caches === "undefined") {
    return url;
  }
  await deleteLegacyCache();
  try {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(url);
    if (!hit) {
      return url;
    }
    return URL.createObjectURL(await hit.blob());
  } catch {
    // A partial/private-mode Cache API must never break the map.
    return url;
  }
}

/** Remember a tile that just loaded successfully; failures are silent. */
export async function rememberTile(url: string): Promise<void> {
  if (typeof caches === "undefined") {
    return;
  }
  await deleteLegacyCache();
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.add(url);
  } catch {
    // Offline or quota: the tile simply loads from the network next time.
  }
}
