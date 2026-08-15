import { Text, View } from "react-native";

import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay, PATH_TOTAL_DAYS } from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

interface PathContextStripProps {
  /** Day number of the reflection being viewed (1-7). */
  day: number;
  totalDays?: number;
  intention: string;
}

/**
 * Small peach-tinted strip rendered above the quote card on the Reflection
 * Detail screen when the reflection belongs to a Path (i.e. has a `path_id`).
 * Mirrors the `path-strip` element in
 * `mobile/new_path/Frontend/Shalem (3)/screens.jsx#ScreenReflectionDetail`.
 */
export function PathContextStrip({
  day,
  totalDays = PATH_TOTAL_DAYS,
  intention,
}: PathContextStripProps) {
  const { scale } = useResponsiveLayout();
  const safeDay = Math.min(Math.max(day, 1), totalDays);
  const letter = getHebrewLetterForDay(safeDay);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginBottom: 12,
        borderRadius: 14,
        backgroundColor: "rgba(255, 196, 121, 0.10)",
        borderWidth: 1,
        borderColor: "rgba(255, 196, 121, 0.24)",
      }}
      accessible
      accessibilityLabel={`Day ${safeDay} of your Path. ${intention}.`}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <ResponsiveText
          size="small"
          className="font-bricolage-semibold text-light"
          style={{
            lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
          }}
          numberOfLines={2}
        >
          <Text className="font-bricolage-bold">
            {`Day ${safeDay} of your Path`}
          </Text>
          {`  ·  ${intention}`}
        </ResponsiveText>
      </View>
      {letter ? (
        <ResponsiveText
          size="heading"
          className="font-young-serif"
          style={{
            color: "#FFC479",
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
  );
}
