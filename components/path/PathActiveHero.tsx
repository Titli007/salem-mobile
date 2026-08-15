import { Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import { ResponsiveText } from "@/components/shared";
import {
  getHebrewLetterForDay,
  PATH_ACTIVE_HERO_GRADIENT,
  PATH_TOTAL_DAYS,
} from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

import { PathPulseDot } from "./PathPulseDot";

interface PathActiveHeroProps {
  currentDay: number;
  totalDays?: number;
  intention: string;
  onPress?: () => void;
}

/**
 * Warm peach gradient hero shown on the home screen when a Path is active
 * (replaces the default "Return to your wholeness" banner). Visually
 * matches `screens.jsx#ScreenHomeActive`.
 */
export function PathActiveHero({
  currentDay,
  totalDays = PATH_TOTAL_DAYS,
  intention,
  onPress,
}: PathActiveHeroProps) {
  const { scale } = useResponsiveLayout();
  const safeDay = Math.min(Math.max(currentDay, 1), totalDays);
  const letter = getHebrewLetterForDay(safeDay);
  const fillRatio = Math.min(Math.max(safeDay / totalDays, 0), 1);

  const Container: React.ComponentType<any> = onPress ? Pressable : View;

  return (
    <Container
      onPress={onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`Day ${safeDay} of your Path. ${intention}`}
      style={{ borderRadius: 18, overflow: "hidden" }}
    >
      <LinearGradient
        colors={[
          PATH_ACTIVE_HERO_GRADIENT.start,
          PATH_ACTIVE_HERO_GRADIENT.middle,
          PATH_ACTIVE_HERO_GRADIENT.end,
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          paddingHorizontal: 18,
          paddingVertical: 16,
        }}
      >
        <View className="flex-row items-start justify-between" style={{ marginBottom: 10 }}>
          <View className="flex-row items-center" style={{ gap: 8 }}>
            <PathPulseDot size={6} color="#3a2810" />
            <ResponsiveText
              size="tabLabel"
              className="font-bricolage-semibold uppercase"
              style={{
                color: "#3a2810",
                letterSpacing: 0.6,
              }}
            >
              Day {safeDay} of your Path
            </ResponsiveText>
          </View>
          {letter ? (
            <ResponsiveText
              size="xlarge"
              className="font-young-serif"
              style={{
                color: "#3a2810",
                opacity: 0.85,
                lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
                ...HEBREW_GLYPH_STYLE,
              }}
              allowFontScaling={false}
            >
              {letter}
            </ResponsiveText>
          ) : null}
        </View>

        <ResponsiveText
          size="subheading"
          className="font-young-serif"
          style={{
            color: "#1C1F33",
            lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
            marginBottom: 12,
          }}
          numberOfLines={2}
        >
          {intention}
        </ResponsiveText>

        <View className="flex-row items-center" style={{ gap: 10 }}>
          <View
            style={{
              flex: 1,
              height: 4,
              borderRadius: 4,
              backgroundColor: "rgba(28,31,51,0.18)",
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${fillRatio * 100}%`,
                height: "100%",
                borderRadius: 4,
                backgroundColor: "#1C1F33",
              }}
            />
          </View>
          <ResponsiveText
            size="tabLabel"
            className="font-bricolage-semibold"
            style={{
              color: "#3a2810",
            }}
          >
            {safeDay} / {totalDays}
          </ResponsiveText>
        </View>
      </LinearGradient>
    </Container>
  );
}
