import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay, PATH_TOTAL_DAYS } from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";

export type PathDayChildState = "past" | "today" | "future" | "skipped";

interface PathDayChildProps {
  day: number;
  totalDays?: number;
  state: PathDayChildState;
  /** Story title for delivered days, or "Day N — arrives tomorrow" for future. */
  title: string;
  /** Optional secondary line: "Day 1 · 3 days ago". */
  meta?: string | null;
  onPress?: () => void;
}

/**
 * One row inside the expanded Reflections-list Path bundle. Mirrors the
 * `bundle-child` rows in `screens.jsx#ScreenReflectionsExpanded`.
 */
export function PathDayChild({
  day,
  totalDays = PATH_TOTAL_DAYS,
  state,
  title,
  meta,
  onPress,
}: PathDayChildProps) {
  const letter = getHebrewLetterForDay(Math.min(Math.max(day, 1), totalDays));
  const isFuture = state === "future" || state === "skipped";
  const isToday = state === "today";

  const letterColor = isFuture
    ? "rgba(158, 158, 158, 0.7)"
    : isToday
      ? "#FFC479"
      : "rgba(255, 196, 121, 0.85)";

  const titleColor = isFuture ? "#9E9E9E" : "#F4F6FF";

  const Container: React.ComponentType<any> = onPress ? Pressable : View;

  return (
    <Container
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
        gap: 14,
      }}
    >
      {state === "future" ? (
        <Ionicons name="hourglass-outline" size={16} color="#9E9E9E" />
      ) : (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={isToday ? "#FFC479" : "#F4F6FF"}
        />
      )}

      <View style={{ flex: 1, minWidth: 0 }}>
        <ResponsiveText
          size="body"
          className="font-bricolage-semibold"
          style={{
            color: titleColor,
            fontStyle: isFuture ? "italic" : "normal",
          }}
          numberOfLines={1}
        >
          {title}
        </ResponsiveText>
        {meta ? (
          <ResponsiveText
            size="caption"
            className="font-bricolage"
            style={{
              color: "#9E9E9E",
              marginTop: 2,
            }}
            numberOfLines={1}
          >
            {meta}
          </ResponsiveText>
        ) : null}
      </View>
      <ResponsiveText
        size="heading"
        className="font-young-serif"
        style={{
          color: letterColor,
          width: 24,
          ...HEBREW_GLYPH_STYLE,
          textAlign: "center",
        }}
        allowFontScaling={false}
      >
        {letter}
      </ResponsiveText>
    </Container>
  );
}
