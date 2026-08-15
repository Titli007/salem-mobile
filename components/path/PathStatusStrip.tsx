import { Pressable, View } from "react-native";

import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay, PATH_TOTAL_DAYS } from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

import { PathPulseDot } from "./PathPulseDot";

interface PathStatusStripProps {
  currentDay: number;
  totalDays?: number;
  intention: string;
  /** Optional handler — when provided, the strip becomes tappable. */
  onPress?: () => void;
}

/**
 * Slim peach-tinted Path status indicator that sits above the home hero
 * banner when a Path is active and a share-flow is also in flight. Mirrors
 * the `PathStatusStrip` in `screens.jsx`.
 */
export function PathStatusStrip({
  currentDay,
  totalDays = PATH_TOTAL_DAYS,
  intention,
  onPress,
}: PathStatusStripProps) {
  const { scale } = useResponsiveLayout();
  const safeDay = Math.min(Math.max(currentDay, 1), totalDays);
  const letter = getHebrewLetterForDay(safeDay);
  const fillRatio = Math.min(Math.max(safeDay / totalDays, 0), 1);

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`Day ${safeDay} of your Path. ${intention}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginBottom: 10,
        borderRadius: 16,
        backgroundColor: "rgba(255, 196, 121, 0.08)",
        borderWidth: 1,
        borderColor: "rgba(255, 196, 121, 0.22)",
      }}
    >
      <PathPulseDot size={8} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <ResponsiveText
          size="tabLabel"
          className="font-bricolage-semibold uppercase"
          style={{
            color: "#FFC479",
            letterSpacing: 0.6,
            marginBottom: 2,
          }}
        >
          Day {safeDay} of your Path
        </ResponsiveText>
        <ResponsiveText
          size="small"
          className="font-young-serif text-light"
          style={{
            lineHeight: scale({ compact: 15, regular: 16, wide: 17 }),
            marginBottom: 6,
          }}
          numberOfLines={1}
        >
          {intention}
        </ResponsiveText>
        <View className="flex-row items-center gap-2">
          <View
            style={{
              flex: 1,
              height: 3,
              backgroundColor: "rgba(255, 196, 121, 0.18)",
              borderRadius: 3,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${fillRatio * 100}%`,
                height: "100%",
                backgroundColor: "#FFC479",
              }}
            />
          </View>
          <ResponsiveText
            size="tabLabel"
            className="font-bricolage-semibold"
            style={{
              color: "#FFC479",
              opacity: 0.85,
            }}
          >
            {safeDay} / {totalDays}
          </ResponsiveText>
        </View>
      </View>
      {letter ? (
        <ResponsiveText
          size="heading"
          className="font-young-serif"
          style={{
            color: "#FFC479",
            opacity: 0.9,
            ...HEBREW_GLYPH_STYLE,
          }}
          allowFontScaling={false}
        >
          {letter}
        </ResponsiveText>
      ) : null}
    </Pressable>
  );
}
