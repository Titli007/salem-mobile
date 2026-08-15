/**
 * useResponsiveLayout — single source of truth for "how big is this device?"
 *
 * Every screen, layout primitive, and shared component should consume this
 * hook instead of reading `useWindowDimensions` directly. The flags it
 * returns map onto the named breakpoints in `constants/responsive.ts`.
 *
 * Usage:
 *   const { isCompactWidth, scale } = useResponsiveLayout();
 *   const fontSize = scale({ compact: 28, regular: 32, wide: 36 });
 *
 * Or via the typography helper:
 *   const { typography } = useResponsiveLayout();
 *   const titleSize = typography("title");
 */

import { useWindowDimensions } from "react-native";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BREAKPOINTS,
  HEIGHT_BANDS,
  TYPOGRAPHY,
  FONT_SCALE_CAP,
  fluidValue,
  fluidType,
  type DeviceSize,
  type TypographyScale,
} from "@/constants/responsive";

export interface ResponsiveLayout {
  /** Current logical width in dp. */
  width: number;
  /** Current logical height in dp. */
  height: number;
  /** Named device size. */
  size: DeviceSize;
  /** Width < 380dp — narrow Android phones, foldables in front mode. */
  isCompactWidth: boolean;
  /** Height < 700dp — older phones, landscape, split-screen. */
  isCompactHeight: boolean;
  /** Width ≥ 768dp — tablets. */
  isWide: boolean;
  /** Safe-area insets in dp (status bar, home indicator, etc.). */
  insets: { top: number; bottom: number; left: number; right: number };
  /** Resolve a value across breakpoints. `wide` defaults to `regular`. */
  scale: <T>(opts: { compact: T; regular: T; wide?: T }) => T;
  /** Shortcut: look up a typography size by name (fluid/continuous). */
  typography: (name: TypographyScale) => number;
  /**
   * Continuous size for a base value, scaled gently with device width and
   * clamped. Use for fonts/spacing where the 3 bands are too coarse.
   */
  fluid: (base: number, opts?: { factor?: number; min?: number; max?: number }) => number;
  /**
   * OS Dynamic Type multiplier, CAPPED at FONT_SCALE_CAP. ResponsiveText
   * applies this (with allowFontScaling={false}) so accessibility text-size
   * is honored up to a safe ceiling without blowing out layouts.
   */
  fontScale: number;
}

export function useResponsiveLayout(): ResponsiveLayout {
  // Width/height come from useSafeAreaFrame (not useWindowDimensions) so that
  // @bam.tech/react-native-screen-sizer's emulated device frames drive a
  // re-render in dev. fontScale isn't on the frame, so it still comes from
  // useWindowDimensions.
  const { width, height } = useSafeAreaFrame();
  const { fontScale: rawFontScale } = useWindowDimensions();
  const rawInsets = useSafeAreaInsets();

  const isCompactWidth = width < BREAKPOINTS.compact;
  const isWide = width >= BREAKPOINTS.regular;
  const isCompactHeight = height < HEIGHT_BANDS.short;
  const size: DeviceSize = isWide ? "wide" : isCompactWidth ? "compact" : "regular";
  const fontScale = Math.min(rawFontScale, FONT_SCALE_CAP);

  function scale<T>(opts: { compact: T; regular: T; wide?: T }): T {
    if (isWide) return opts.wide ?? opts.regular;
    if (isCompactWidth) return opts.compact;
    return opts.regular;
  }

  function fluid(
    base: number,
    opts?: { factor?: number; min?: number; max?: number },
  ): number {
    return fluidValue(base, width, opts);
  }

  // Typography is now CONTINUOUS: interpolate between the role's tuned
  // compact/regular/wide values by width instead of snapping to one band.
  // Narrow phones keep the compact value (truncation protection), 390dp
  // reproduces the design reference exactly, and large phones grow gently.
  function typography(name: TypographyScale): number {
    return fluidType(TYPOGRAPHY[name], width);
  }

  return {
    width,
    height,
    size,
    isCompactWidth,
    isCompactHeight,
    isWide,
    insets: {
      top: rawInsets.top,
      bottom: rawInsets.bottom,
      left: rawInsets.left,
      right: rawInsets.right,
    },
    scale,
    typography,
    fluid,
    fontScale,
  };
}
