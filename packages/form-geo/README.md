# @earcanjos/form-geo

Geolocation capture, static OSM map maths, share links, offline tile cache. Browser APIs (geolocation) where noted.

## Install

```bash
npm install @earcanjos/form-geo
```

## Usage

```ts
import { capturePosition, formatCoordinates, googleMapsUrl, staticMap } from '@earcanjos/form-geo/geo';
```

## Exports

### `geo`

- `TILE_SIZE`
- `DEFAULT_ZOOM`
- `POSITION_TIMEOUT_MS`
- `isGeolocationAvailable`
- `capturePosition`
- `formatCoordinates`
- `googleMapsUrl`
- `tileUrl`
- `toTileCoordinates`
- `StaticMapTile`
- `StaticMap`
- `staticMap`
- `canShare`
- `locationShareText`
- `locationsShareText`
- `ShareOutcome`
- `FileShareOutcome`
- `canShareFiles`

### `tile-cache`

- `cachedTileUrl`
- `rememberTile`

## License
MIT
