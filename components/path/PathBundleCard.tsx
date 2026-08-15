import { useCallback } from "react";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  UIManager,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay, PATH_TOTAL_DAYS } from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

import { PathPulseDot } from "./PathPulseDot";

/**
 * Soft top→bottom gradient stops painted behind the card body. Replaces
 * the previous flat `backgroundColor` tint so the bundle card has the
 * subtle internal depth shown in the design reference: lifted/warmer at
 * the top where the eyebrow + intention sit, fading to nearly
 * transparent at the bottom so the screen background bleeds through and
 * grounds the card.
 */
const ACTIVE_GRADIENT_STOPS = [
  "rgba(255, 196, 121, 0.20)",
  "rgba(255, 196, 121, 0.08)",
  "rgba(255, 196, 121, 0.02)",
] as const;
const COMPLETED_GRADIENT_STOPS = [
  "rgba(149, 220, 255, 0.20)",
  "rgba(149, 220, 255, 0.08)",
  "rgba(149, 220, 255, 0.02)",
] as const;

/**
 * Horizontal gradient painted on the filled portion of the progress bar
 * — mixes the brand peach → a warm light highlight → sky blue so the
 * day-progress reads as a continuous "warm to cool" arc instead of a
 * flat solid bar. Applied on both variants (active + completed) so the
 * brand palette feels consistent regardless of the bundle state.
 */
const PROGRESS_FILL_GRADIENT = [
  "#FFC479", // peach (brand)
  "#FFE5C2", // warm highlight
  "#95DCFF", // sky (brand)
] as const;

// Android requires explicit opt-in for LayoutAnimation. Done once at module
// load so callers don't have to think about it.
if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const BUNDLE_EXPAND_LAYOUT: Parameters<
  typeof LayoutAnimation.configureNext
>[0] = {
  duration: 220,
  create: {
    type: LayoutAnimation.Types.easeInEaseOut,
    property: LayoutAnimation.Properties.opacity,
  },
  update: {
    type: LayoutAnimation.Types.easeInEaseOut,
  },
  delete: {
    type: LayoutAnimation.Types.easeInEaseOut,
    property: LayoutAnimation.Properties.opacity,
  },
};

export type PathBundleVariant = "active" | "completed";

interface PathBundleCardProps {
  variant?: PathBundleVariant;
  /** Day number that drives the eyebrow + Hebrew letter. */
  currentDay: number;
  totalDays?: number;
  intention: string;
  /** Override the default eyebrow ("Active Path · Day 3 of 7"). */
  eyebrow?: string;
  /** Override the meta line ("7 reflections · 21 practices · closed Mar 14"). */
  meta?: string;
  /** When false, the progress bar is hidden (e.g. on Practices bundle). */
  showProgress?: boolean;
  /** Whether the children section is rendered inline. */
  expanded?: boolean;
  onToggle?: () => void;
  children?: React.ReactNode;
}

/**
 * The "Path bundle" card surfaced at the top of the Reflections and Practices
 * lists, and reused as a status strip elsewhere. Two variants:
 *   - active: peach gradient border + pulsing dot + progress bar
 *   - completed: sky border + settled meta line, no progress bar
 *
 * Visuals match `mobile/new_path/Frontend/Shalem (3)/screens.jsx` (sections
 * 4-6) translated to RN + NativeWind.
 */
export function PathBundleCard({
  variant = "active",
  currentDay,
  totalDays = PATH_TOTAL_DAYS,
  intention,
  eyebrow,
  meta,
  showProgress = true,
  expanded = false,
  onToggle,
  children,
}: PathBundleCardProps) {
  const { scale } = useResponsiveLayout();
  const isCompleted = variant === "completed";
  const safeDay = Math.min(Math.max(currentDay, 1), totalDays);
  const letter = getHebrewLetterForDay(safeDay);
  const fillRatio = Math.min(Math.max(safeDay / totalDays, 0), 1);

  // Border color stays solid; the body fill is now driven by a
  // LinearGradient below (see ACTIVE/COMPLETED_GRADIENT_STOPS) so the
  // flat `backgroundColor` is no longer needed here.
  const containerStyle = isCompleted
    ? { borderColor: "rgba(149, 220, 255, 0.45)" }
    : { borderColor: "rgba(255, 196, 121, 0.45)" };
  const gradientStops = isCompleted
    ? COMPLETED_GRADIENT_STOPS
    : ACTIVE_GRADIENT_STOPS;

  const eyebrowText =
    eyebrow ??
    (isCompleted
      ? "Path · Completed"
      : `Active Path · Day ${safeDay} of ${totalDays}`);

  const accentColor = isCompleted ? "#95DCFF" : "#FFC479";
  const dimAccentColor = isCompleted
    ? "rgba(149, 220, 255, 0.18)"
    : "rgba(255, 196, 121, 0.18)";

  const handleToggle = useCallback(() => {
    if (!onToggle) return;
    LayoutAnimation.configureNext(BUNDLE_EXPAND_LAYOUT);
    onToggle();
  }, [onToggle]);

  return (
    <Pressable
      onPress={handleToggle}
      disabled={!onToggle}
      accessibilityRole={onToggle ? "button" : undefined}
      accessibilityLabel={`${eyebrowText}. ${intention}`}
      style={[
        {
          borderRadius: 20,
          borderWidth: 1,
          padding: 18,
          marginBottom: 12,
          // overflow:hidden so the gradient respects the rounded corners
          overflow: "hidden",
        },
        containerStyle,
      ]}
    >
      {/* Background gradient fill — sits behind the content,
          pointerEvents="none" so it never intercepts taps on the card. */}
      <LinearGradient
        colors={[...gradientStops]}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Top row — eyebrow + Hebrew letter */}
      <View className="flex-row items-start justify-between mb-2">
        <View className="flex-row items-center flex-1 mr-3">
          <PathPulseDot
            size={8}
            color={accentColor}
            animated={!isCompleted}
            style={{ marginRight: 8 }}
          />
          <ResponsiveText
            size="tabLabel"
            className="font-bricolage-semibold uppercase"
            style={{
              letterSpacing: 0.6,
              color: accentColor,
              flexShrink: 1,
            }}
            numberOfLines={1}
          >
            {eyebrowText}
          </ResponsiveText>
        </View>
        {letter ? (
          <ResponsiveText
            size="heading"
            className="font-young-serif"
            style={{
              color: accentColor,
              opacity: 0.9,
              lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
              ...HEBREW_GLYPH_STYLE,
            }}
            allowFontScaling={false}
          >
            {letter}
          </ResponsiveText>
        ) : null}
      </View>

      {/* Intention */}
      <ResponsiveText
        size="subheading"
        className="font-young-serif text-light"
        style={{
          lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
          marginBottom: meta || showProgress ? 12 : 0,
        }}
        numberOfLines={2}
      >
        {intention}
      </ResponsiveText>

      {showProgress ? (
        <View className="flex-row items-center gap-3">
          <View
            style={{
              flex: 1,
              height: 4,
              borderRadius: 4,
              backgroundColor: dimAccentColor,
              overflow: "hidden",
            }}
          >
            <LinearGradient
              colors={[...PROGRESS_FILL_GRADIENT]}
              locations={[0, 0.5, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{
                width: `${fillRatio * 100}%`,
                height: "100%",
              }}
            />
          </View>
          <ResponsiveText
            size="tabLabel"
            className="font-bricolage-semibold"
            style={{
              color: accentColor,
            }}
          >
            {safeDay} of {totalDays}
          </ResponsiveText>
        </View>
      ) : null}

      {meta ? (
        <ResponsiveText
          size="caption"
          className="font-bricolage"
          style={{
            color: "#9E9E9E",
            marginTop: showProgress ? 8 : 0,
          }}
        >
          {meta}
        </ResponsiveText>
      ) : null}

      {onToggle ? (
        <View
          className="flex-row items-center justify-end"
          style={{ marginTop: 10 }}
        >
          <ResponsiveText
            size="caption"
            className="font-bricolage-semibold"
            style={{
              color: accentColor,
              marginRight: 4,
            }}
          >
            {expanded ? "Collapse" : "View days"}
          </ResponsiveText>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={14}
            color={accentColor}
          />
        </View>
      ) : null}

      {expanded && children ? (
        <View
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTopWidth: 1,
            borderTopColor: dimAccentColor,
          }}
        >
          {children}
        </View>
      ) : null}
    </Pressable>
  );
}
