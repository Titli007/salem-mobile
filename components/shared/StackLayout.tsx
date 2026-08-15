/**
 * StackLayout + BottomActionBar — replace the "flex-1 + mb-28 spacer" anti-pattern.
 *
 * The Share screen overlap bug (Bug_02/04) was caused by a layout that
 * placed primary content in a flex-1 region and secondary CTA at the
 * bottom via hard-coded mb-28. On short screens the two regions collided
 * because nothing enforced a minimum gap.
 *
 * StackLayout owns the spacing between content and bottom action. The
 * bottom slot is rendered with a guaranteed `minGap` of vertical space
 * above it, so children can never overlap regardless of device size.
 *
 * Usage:
 *   <StackLayout
 *     bottom={<BottomActionBar>...</BottomActionBar>}
 *     minGap={24}
 *   >
 *     <YourContent />
 *   </StackLayout>
 */

import { ReactNode } from "react";
import { View, ViewStyle } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export interface StackLayoutProps {
  children: ReactNode;
  /** Content pinned to the bottom of the available space. */
  bottom?: ReactNode;
  /** Minimum gap (dp) between content and bottom slot. Default 24. */
  minGap?: number;
  /** Alignment of the main content along the cross-axis. */
  align?: "center" | "stretch" | "flex-start";
  style?: ViewStyle;
}

export function StackLayout({
  children,
  bottom,
  minGap = 24,
  align = "stretch",
  style,
}: StackLayoutProps) {
  const { scale } = useResponsiveLayout();
  const bottomPad = scale({ compact: 16, regular: 24, wide: 32 });

  return (
    <View style={[{ flex: 1 }, style]}>
      <View style={{ flex: 1, alignItems: align }}>{children}</View>
      {bottom ? (
        <View style={{ marginTop: minGap, paddingBottom: bottomPad }}>
          {bottom}
        </View>
      ) : null}
    </View>
  );
}

export interface BottomActionBarProps {
  children: ReactNode;
  style?: ViewStyle;
}

export function BottomActionBar({ children, style }: BottomActionBarProps) {
  return (
    <View
      style={[
        { alignItems: "center", justifyContent: "center" },
        style,
      ]}
    >
      {children}
    </View>
  );
}
