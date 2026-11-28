/**
 * WCAG 2.1 contrast maths.
 *
 * Framework-agnostic on purpose: `brands/*.json` is the single source for
 * colour, so the audit runs over that data rather than over a rendered page.
 * A contrast regression then fails the build instead of waiting for someone to
 * squint at a phone in daylight.
 */

/** Normal body text against its background. */
export const AA_NORMAL_TEXT = 4.5;

/** Large text (≥18.66px bold or ≥24px), and non-text UI such as borders. */
export const AA_LARGE_TEXT = 3;

export interface Rgb {
  r: number;
  g: number;
  b: number;
  /** 0–1. Absent means fully opaque. */
  a: number;
}

/** Parses #rgb, #rgba, #rrggbb and #rrggbbaa. */
export function parseColor(value: string): Rgb {
  const hex = value.trim().replace(/^#/, "");
  const expand = (part: string): number => Number.parseInt(part.repeat(2), 16);

  if (hex.length === 3 || hex.length === 4) {
    return {
      r: expand(hex[0]),
      g: expand(hex[1]),
      b: expand(hex[2]),
      a: hex.length === 4 ? expand(hex[3]) / 255 : 1,
    };
  }

  if (hex.length === 6 || hex.length === 8) {
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16),
      a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1,
    };
  }

  throw new Error(`Unsupported colour: ${value}`);
}

/**
 * Flattens a translucent colour onto an opaque one. Tokens like `--bord` carry
 * alpha, and contrast is only meaningful against what is actually painted.
 */
export function flatten(foreground: Rgb, background: Rgb): Rgb {
  const mix = (f: number, b: number): number =>
    Math.round(f * foreground.a + b * (1 - foreground.a));
  return {
    r: mix(foreground.r, background.r),
    g: mix(foreground.g, background.g),
    b: mix(foreground.b, background.b),
    a: 1,
  };
}

export function relativeLuminance(color: Rgb): number {
  const channel = (value: number): number => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

/** WCAG contrast ratio, 1 (identical) to 21 (black on white). */
export function contrastRatio(foreground: string, background: string): number {
  const bg = parseColor(background);
  const fg = flatten(parseColor(foreground), bg);

  const lighter = Math.max(relativeLuminance(fg), relativeLuminance(bg));
  const darker = Math.min(relativeLuminance(fg), relativeLuminance(bg));

  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsContrast(foreground: string, background: string, minimum: number): boolean {
  // Rounded to 2dp first: a ratio of 4.499 reported as "4.5" would otherwise
  // pass a manual reading of the same number.
  return Math.round(contrastRatio(foreground, background) * 100) / 100 >= minimum;
}

export interface AuditedPair {
  /** Foreground token name, as it appears in a brand palette. */
  fg: string;
  /** Background token name. */
  bg: string;
  minimum: number;
  what: string;
}

/**
 * The token pairs the UI actually paints, with the threshold each must clear.
 *
 * Lives here rather than in the test so the audit and the brand preview page
 * cannot drift apart — both read this list.
 */
export const AUDITED_PAIRS: readonly AuditedPair[] = [
  { fg: "fg", bg: "bg", minimum: AA_NORMAL_TEXT, what: "body text" },
  { fg: "fg", bg: "surf", minimum: AA_NORMAL_TEXT, what: "text on a card" },
  { fg: "mut", bg: "bg", minimum: AA_NORMAL_TEXT, what: "muted text" },
  { fg: "mut", bg: "surf", minimum: AA_NORMAL_TEXT, what: "muted text on a card" },
  { fg: "on-primary", bg: "primary", minimum: AA_NORMAL_TEXT, what: "primary button label" },
  { fg: "bord", bg: "bg", minimum: AA_LARGE_TEXT, what: "input border" },
  { fg: "bord", bg: "surf", minimum: AA_LARGE_TEXT, what: "input border on a card" },
];
