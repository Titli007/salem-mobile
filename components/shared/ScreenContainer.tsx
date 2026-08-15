/**
 * ScreenContainer — standard wrapper for every screen.
 *
 * Owns SafeAreaView, padding, and the dark background. Screens should
 * never set paddingTop/paddingX manually — they get them from here.
 *
 * Usage:
 *   <ScreenContainer>
 *     <ScreenTitle>Journal</ScreenTitle>
 *     <View className="flex-1">...</View>
 *   </ScreenContainer>
 *
 * Props:
 *   noPadding      — disable horizontal padding (for full-bleed screens)
 *   topInset       — "safe" (default) or "none" (screens with custom headers)
 *   keyboardAvoid  — wraps children in KeyboardAvoidingView (defaults true)
 */

import { ReactNode } from "react";
import { View, KeyboardAvoidingView, Platform, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export interface ScreenContainerProps {
  children: ReactNode;
  noPadding?: boolean;
  topInset?: "safe" | "none";
  keyboardAvoid?: boolean;
  style?: ViewStyle;
}

export function ScreenContainer({
  children,
  noPadding = false,
  topInset = "safe",
  keyboardAvoid = true,
  style,
}: ScreenContainerProps) {
  const { scale, isCompactWidth } = useResponsiveLayout();

  const paddingX = noPadding
    ? 0
    : scale({ compact: 16, regular: 24, wide: 32 });

  const paddingTop = topInset === "none"
    ? 0
    : scale({ compact: 8, regular: 16, wide: 20 });

  const inner = (
    <View
      style={[
        { flex: 1, paddingHorizontal: paddingX, paddingTop },
        style,
      ]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView
      className="flex-1 bg-dark"
      edges={topInset === "safe" ? ["top", "left", "right"] : ["left", "right"]}
    >
      {keyboardAvoid ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}
