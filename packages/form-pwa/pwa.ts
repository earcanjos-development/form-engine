// Build-side, not browser runtime: consumed from a vite config or a Node
// script. `vite-plugin-pwa` is imported type-only (a peer dependency), so
// nothing from it loads at runtime and tests can import this module freely.
import type { Options as PwaPluginOptions } from "vite-plugin-pwa";

// The shape of a brand file (brands/<id>.json in the consuming app), shared
// by every build script that reads one.
export interface SurveySet {
  id: string;
  root: string;
  catalog: string;
}

export interface Brand {
  id: string;
  name: string;
  shortName: string;
  description: string;
  glyph: string;
  colors: Record<string, string>;
  colorsDark: Record<string, string>;
  shape: Record<string, string>;
  typography: { fontSans: string };
  surveySet?: SurveySet;
}

/**
 * The web app manifest one brand produces. Two consumers need the exact same
 * object: the PWA plugin config and the generated manifest.json.
 */
export function toManifest(brand: Brand) {
  return {
    name: brand.name,
    short_name: brand.shortName,
    description: brand.description,
    theme_color: brand.colors.brand,
    background_color: brand.colors.bg,
    display: "standalone" as const,
    start_url: "/",
    scope: "/",
    icons: [
      { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/**
 * The generic PWA plugin options for one brand: prompt mode (a waiting
 * service worker only the user applies — an auto-update would reload the
 * page mid-form), the offline shell for navigations, and the precache globs.
 * `overrides.globIgnores` carries the host's own precache exclusions (an app
 * shipping a host-specific fallback copy keeps it out of the worker).
 */
export function toPwaOptions(brand: Brand, overrides: { globIgnores?: string[] } = {}) {
  return {
    registerType: "prompt",
    includeAssets: ["icon-192.png", "icon-512.png"],
    manifest: toManifest(brand),
    workbox: {
      globPatterns: ["**/*.{js,css,html,png,svg,ico,json}"],
      globIgnores: ["**/node_modules/**/*", ...(overrides.globIgnores ?? [])],
      navigateFallback: "index.html",
    },
  } satisfies Partial<PwaPluginOptions>;
}
