# @earcanjos/form-pwa

Build-side helpers (Node, vite config time — not browser runtime): the Brand →
web app manifest mapping and the vite-plugin-pwa options built from it.
`vite-plugin-pwa` is a peer dependency, imported type-only; nothing from it
loads at runtime.

Not re-exported by the `@earcanjos/forms` umbrella: that package serves
runtime imports, and this one would drag its `vite-plugin-pwa` peer onto every
umbrella consumer.

## Install

```bash
npm install @earcanjos/form-pwa
```

## Usage

```ts
import { toPwaOptions, type Brand } from '@earcanjos/form-pwa';

const brand = JSON.parse(readFileSync(`brands/${brandId}.json`, 'utf8')) as Brand;
export const pwaOptions = toPwaOptions(brand, { globIgnores: ['404.html'] });
```

## Exports

### `pwa`

- `Brand` / `SurveySet` — the shape of a brand file
- `toManifest(brand)` — the web app manifest one brand produces
- `toPwaOptions(brand, overrides?)` — vite-plugin-pwa options: prompt mode,
  offline shell fallback, precache globs; `overrides.globIgnores` adds the
  host's own precache exclusions

## License
MIT
