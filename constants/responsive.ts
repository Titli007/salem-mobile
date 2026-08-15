/**
 * Responsive design contract for Shalem.
 *
 * Three width bands and two height bands cover every device we currently
 * ship to. All responsive decisions in the app MUST consult these constants
 * (via `useResponsiveLayout`) rather than reading `useWindowDimensions`
 * directly. This is the single source of truth.
 *
 * Why these numbers?
 * - 380dp: the narrow Android cutoff. Devices below 380dp logical width
 *   (Huawei phones, older Galaxy S, Galaxy Fold front screen) are where
 *   our tab labels truncate and our hard-coded margins overlap.
 * - 768dp: the conventional tablet breakpoint (matches Tailwind's `md`).
 * - 700dp: short-screen cutoff for older phones / split-screen mode.
 */

export const BREAKPOINTS = {
  /** Below this width, treat the device as compact (most Android phones < 6"). */
  compact: 380,
  /** At or above this width, treat as tablet / wide. */
  regular: 768,
} as const;

export const HEIGHT_BANDS = {
  /** Below this height, treat the device as short (older phones, landscape). */
  short: 700,
} as const;

/**
 * Reference device for design specs. Designers spec mocks for this size.
 * Anything we render at this size should match the canvas pixel-for-pixel.
 */
export const DESIGN_REFERENCE = { width: 390, height: 844 } as const;

export type DeviceSize = "compact" | "regular" | "wide";

/**
 * Standard spacing scale (in dp). Use these instead of arbitrary numbers.
 * Roughly mirrors Tailwind's spacing but anchored to design tokens.
 */
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/**
 * Standard font sizes per element type and device size. Centralised so
 * `ResponsiveText` and `ScreenTitle` can resolve them automatically.
 *
 * The kit shipped with five roles (title/heading/body/caption/tabLabel).
 * Three more roles were added during the responsive migration to cover
 * sizes that sit between the original five — these mirror Tailwind's
 * `text-lg`, `text-xl`, and `text-sm` so the broader codebase can map
 * cleanly without dropping into inline `scale(...)` calls:
 *
 *   xlarge     (18/20/22) — modal headers, plan-card titles, voice buttons
 *   subheading (16/18/20) — card titles in settings/help/profile
 *   small      (13/14/15) — caption-ish copy that still needs body-color authority
 */
export const TYPOGRAPHY = {
  title:      { compact: 28, regular: 32, wide: 36 },
  heading:    { compact: 22, regular: 24, wide: 28 },
  xlarge:     { compact: 18, regular: 20, wide: 22 },
  subheading: { compact: 16, regular: 18, wide: 20 },
  body:       { compact: 15, regular: 16, wide: 16 },
  small:      { compact: 13, regular: 14, wide: 15 },
  caption:    { compact: 12, regular: 12, wide: 13 },
  tabLabel:   { compact: 9,  regular: 10, wide: 11 },
} as const;

export type TypographyScale = keyof typeof TYPOGRAPHY;

/**
 * Dynamic Type cap. We honor the OS font-size setting up to this multiplier,
 * then stop, so accessibility "Larger Text" enlarges our copy without blowing
 * out tight layouts. Applied centrally in ResponsiveText (which renders with
 * allowFontScaling={false} and applies this capped scale itself).
 */
export const FONT_SCALE_CAP = 1.2;

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), hi);

/**
 * Continuous ("fluid") sizing for phones. The 3 width bands are too coarse for
 * type — every phone from 380–767dp lands in "regular" and gets identical
 * sizes, so text feels large on a 4.7" and small on a 6.7". `fluidValue`
 * scales a base size smoothly with the device width:
 *
 *   - `baseline` (390dp = our design reference) reproduces `base` exactly, so
 *     the common mid-size phone is unchanged.
 *   - `factor` dampens the scaling (0.5 = gentle; 1 would be linear 1:1).
 *   - the result is clamped to [base*0.85, base*1.18] so small/large extremes
 *     never produce absurd sizes.
 *
 * Phones only — we don't target tablets, so no wide-band special-casing.
 */
export function fluidValue(
  base: number,
  width: number,
  opts: { factor?: number; baseline?: number; min?: number; max?: number } = {},
): number {
  const { factor = 0.5, baseline = DESIGN_REFERENCE.width, min, max } = opts;
  const scaled = base + (width / baseline - 1) * base * factor;
  const lo = min ?? base * 0.85;
  const hi = max ?? base * 1.18;
  return Math.round(clamp(scaled, lo, hi));
}

// Phone width anchors for continuous typography.
const FLUID_W_COMPACT = 360; // narrow Android — keep the tuned compact value
const FLUID_W_REGULAR = DESIGN_REFERENCE.width; // 390 — design reference (exact)
const FLUID_W_LARGE = 430; // largest phones (Pro Max class)
// How far a large phone moves toward the (tablet-spec) `wide` value. Phones
// never reach the 768dp wide breakpoint, so we only head part-way.
const FLUID_LARGE_TOWARD_WIDE = 0.6;

/**
 * Continuous typography: interpolate between a role's EXISTING tuned band
 * values (compact/regular/wide) by device width, instead of snapping to one.
 * This preserves the compact-width protection (narrow Android still gets the
 * smaller value that prevents truncation), reproduces the design reference
 * exactly at 390dp, and lets larger phones grow gently toward the wide spec.
 */
export function fluidType(
  row: { compact: number; regular: number; wide: number },
  width: number,
): number {
  const w = clamp(width, FLUID_W_COMPACT, FLUID_W_LARGE);
  if (w <= FLUID_W_REGULAR) {
    const t = (w - FLUID_W_COMPACT) / (FLUID_W_REGULAR - FLUID_W_COMPACT);
    return Math.round(row.compact + (row.regular - row.compact) * t);
  }
  const largeTarget = row.regular + (row.wide - row.regular) * FLUID_LARGE_TOWARD_WIDE;
  const t = (w - FLUID_W_REGULAR) / (FLUID_W_LARGE - FLUID_W_REGULAR);
  return Math.round(row.regular + (largeTarget - row.regular) * t);
}
