---
name: earcanjos-static-maps
description: Use when a field app must show a map with no API key and no backend - OSM raster tiles laid out client-side, offline tile memory via the Cache API, and share links instead of rendered images.
---

# Keyless static maps from OSM raster tiles

## Tiles are laid out client-side

A static map is a 3x3 block of OpenStreetMap raster `<img>` tiles positioned so the point lands
dead centre - Web Mercator maths, plain elements, no canvas, **no API key** (static-file apps
cannot hide keys). Measure the container at render time and size the block from it; a fixed
pixel guess puts the pin off-centre on narrower phones.

## Remember last-seen tiles

Tile servers are public, so the browser Cache API can store them: on successful load,
`cache.add(url)`; on render, `cache.match(url)` first and serve the cached blob when offline.
Wrap every cache call in a try/catch (private modes lack the API) and degrade to the network
URL - the map must never break because caching broke.

## Say which half works offline

The map *picture* needs a connection; the coordinates, the label and the share *link* do not.
When offline, say the picture is unavailable instead of showing an empty grey box.

## Share a link, not an image

A location is shared as a Google Maps link (WhatsApp unfurls it as a tappable card; an image
cannot be navigated to) via the OS share sheet, falling back to the clipboard - and telling the
user which happened.

## In code

In a JS or TS app, import these from the published packages (earcanjos-development/form-engine, framework-free) instead of writing them again. The package is the code; this skill is the why. Each subpath import pulls in only that module.

- `@earcanjos/form-geo/geo`: `staticMap`, `tileUrl`, `toTileCoordinates`, `googleMapsUrl`, `capturePosition`, `shareLocations`, `canShare`
- `@earcanjos/form-geo/tile-cache`: `cachedTileUrl`, `rememberTile` (Cache API, degrades to the network URL)
