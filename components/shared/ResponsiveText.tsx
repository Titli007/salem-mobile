/**
 * ResponsiveText — Text component that picks its fontSize from the
 * typography scale in `constants/responsive.ts`.
 *
 * Prefer this over raw <Text style={{ fontSize: 16 }}>. Hard-coded font
 * sizes are the #1 cause of inconsistency across devices.
 *
 * Usage:
 *   <ResponsiveText size="body">Hello</ResponsiveText>
 *   <ResponsiveText size="caption" className="text-light/50">…</ResponsiveText>
 *
 * Available sizes: title | heading | body | caption | tabLabel
 */

import { ReactNode } from "react";
import { Text, TextStyle, TextProps } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import type { TypographyScale } from "@/constants/responsive";

export interface ResponsiveTextProps extends Omit<TextProps, "style"> {
  size: TypographyScale;
  children: ReactNode;
  className?: string;
  style?: TextStyle;
  /** Multiplier for line height. Default 1.4. */
  lineHeightRatio?: number;
}

export function ResponsiveText({
  size,
  children,
  className,
  style,
  lineHeightRatio = 1.4,
  ...rest
}: ResponsiveTextProps) {
  const { typography, fontScale } = useResponsiveLayout();
  // typography() is fluid (continuous across phone widths). We then apply the
  // CAPPED OS Dynamic Type scale ourselves and disable RN's own font scaling,
  // so accessibility "Larger Text" enlarges copy up to FONT_SCALE_CAP without
  // overflowing tight layouts. Callers can still override allowFontScaling via
  // ...rest for the rare element that must never grow.
  const fontSize = Math.round(typography(size) * fontScale);
  // A fixed lineHeight defeats `adjustsFontSizeToFit`: the glyphs shrink but the
  // line boxes stay tall, so text still overflows/clips vertically. When the
  // caller opts into shrink-to-fit, let RN derive lineHeight from the (scaled)
  // font instead.
  const lineHeight = rest.adjustsFontSizeToFit
    ? undefined
    : Math.round(fontSize * lineHeightRatio);

  return (
    <Text
      allowFontScaling={false}
      className={className}
      style={[{ fontSize, lineHeight }, style]}
      {...rest}
    >
      {children}
    </Text>
  );
}
