/**
 * ScreenTitle — the big serif heading that appears at the top of most screens.
 *
 * Resolves fontSize from `TYPOGRAPHY.title` so it scales correctly:
 *   compact width → 28
 *   regular       → 32
 *   wide / tablet → 36
 *
 * Always uses `font-young-serif` from the design system. If callers need
 * a different font, use ResponsiveText directly with size="title".
 */

import { ReactNode } from "react";
import { Text, TextStyle } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export interface ScreenTitleProps {
  children: ReactNode;
  numberOfLines?: number;
  style?: TextStyle;
  /** Override the auto-sized fontSize. Use sparingly. */
  fontSize?: number;
}

export function ScreenTitle({
  children,
  numberOfLines,
  style,
  fontSize,
}: ScreenTitleProps) {
  const { typography } = useResponsiveLayout();
  const resolved = fontSize ?? typography("title");

  return (
    <Text
      className="text-light font-young-serif"
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: resolved,
          lineHeight: Math.round(resolved * 1.15),
        },
        style,
      ]}
      allowFontScaling
    >
      {children}
    </Text>
  );
}
