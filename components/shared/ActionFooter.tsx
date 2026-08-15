import { View, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useState, useRef } from "react";
import { ResponsiveText } from "./ResponsiveText";

type SecondaryPlacement = "above" | "below";

interface ActionFooterProps {
  primaryLabel: string;
  onPrimaryPress: () => void;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  primaryClassName?: string;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  secondaryPlacement?: SecondaryPlacement;
  secondaryFontSize?: number;
  secondaryLineHeight?: number;
  secondaryMarginTop?: number;
  secondaryMarginBottom?: number;
  captionText?: string;
  captionMarginTop?: number;
  captionFontSize?: number;
  captionLineHeight?: number;
  bottomSpacing?: number;
}

export function ActionFooter({
  primaryLabel,
  onPrimaryPress,
  primaryDisabled,
  primaryLoading,
  primaryClassName,
  secondaryLabel,
  onSecondaryPress,
  secondaryPlacement = "below",
  // Defaults are `undefined` so we can fall back to responsive values
  // below — callers can still pass explicit numbers to override.
  secondaryFontSize,
  secondaryLineHeight,
  secondaryMarginTop,
  secondaryMarginBottom,
  captionText,
  captionMarginTop = 16,
  captionFontSize,
  captionLineHeight,
  bottomSpacing = 16,
}: ActionFooterProps) {
  const insets = useSafeAreaInsets();
  const { scale } = useResponsiveLayout();
  const containerBottomMargin = Math.max(bottomSpacing, insets.bottom + 8);
  const [isPrimaryPressed, setIsPrimaryPressed] = useState(false);
  const primaryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Responsive defaults — used when the caller doesn't pass explicit
  // overrides. Pegged to the kit's `small` typography role (13/14/15).
  const resolvedSecondaryFontSize =
    secondaryFontSize ?? scale({ compact: 13, regular: 14, wide: 15 });
  const resolvedSecondaryLineHeight =
    secondaryLineHeight ?? scale({ compact: 17, regular: 18, wide: 20 });
  const resolvedCaptionFontSize =
    captionFontSize ?? scale({ compact: 13, regular: 14, wide: 15 });
  const resolvedCaptionLineHeight =
    captionLineHeight ?? scale({ compact: 17, regular: 18, wide: 20 });

  const handlePrimaryPress = () => {
    if (isPrimaryPressed || primaryDisabled || primaryLoading) return;
    
    setIsPrimaryPressed(true);
    
    // Clear any existing timeout
    if (primaryTimeoutRef.current) {
      clearTimeout(primaryTimeoutRef.current);
    }
    
    // Reset after a short delay to prevent rapid tapping
    primaryTimeoutRef.current = setTimeout(() => {
      setIsPrimaryPressed(false);
    }, 500);
    
    onPrimaryPress();
  };

  const secondary = secondaryLabel && onSecondaryPress ? (
    // Secondary action (Skip / Maybe later / Restore purchases) is the
    // opt-out — it must remain tappable even when the primary is
    // disabled. Only gate it during the brief primary-press lockout so a
    // rapid double-tap doesn't fire both buttons.
    <Pressable
      onPress={onSecondaryPress}
      disabled={isPrimaryPressed}
      className="items-center"
    >
      <ResponsiveText
        size="small"
        className="text-sky font-bricolage text-center"
        style={{
          fontSize: resolvedSecondaryFontSize,
          lineHeight: resolvedSecondaryLineHeight,
        }}
      >
        {secondaryLabel}
      </ResponsiveText>
    </Pressable>
  ) : null;

  const aboveSecondarySpacing = secondaryMarginBottom ?? 16;
  const belowSecondarySpacing = secondaryMarginTop ?? 12;

  return (
    <View style={{ marginBottom: containerBottomMargin }}>
      {secondaryPlacement === "above" && secondary ? (
        <View style={{ marginBottom: aboveSecondarySpacing }}>{secondary}</View>
      ) : null}

      <Button
        onPress={handlePrimaryPress}
        disabled={primaryDisabled || isPrimaryPressed}
        loading={primaryLoading || isPrimaryPressed}
        className={`w-full ${primaryClassName || ""}`}
      >
        {primaryLabel}
      </Button>

      {secondaryPlacement === "below" && secondary ? (
        <View style={{ marginTop: belowSecondarySpacing }}>{secondary}</View>
      ) : null}

      {captionText ? (
        <ResponsiveText
          size="small"
          className="text-light font-bricolage text-center"
          style={{
            marginTop: captionMarginTop,
            fontSize: resolvedCaptionFontSize,
            lineHeight: resolvedCaptionLineHeight,
          }}
        >
          {captionText}
        </ResponsiveText>
      ) : null}
    </View>
  );
}
