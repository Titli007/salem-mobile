import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay, PATH_TOTAL_DAYS } from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";

interface PathLockedDayChildProps {
  day: number;
  totalDays?: number;
  /** Override the "WITH SHALEM" suffix copy. */
  suffix?: string;
}

const LOCK_TINT = "rgba(149, 220, 255, 0.55)";
const LOCKED_TITLE = "rgba(244, 246, 255, 0.62)";
const LOCKED_SUFFIX = "rgba(149, 220, 255, 0.55)";

/**
 * Locked row used inside the expanded Path bundle when Day N is held back
 * behind the trial → paid upgrade. Renders "Day N  WITH SHALEM" with a sky
 * lock glyph on the left and a muted Hebrew letter on the right; intentionally
 * non-interactive (taps belong to the activate CTA above).
 */
export function PathLockedDayChild({
  day,
  totalDays = PATH_TOTAL_DAYS,
  suffix = "WITH SHALEM",
}: PathLockedDayChildProps) {
  const letter = getHebrewLetterForDay(Math.min(Math.max(day, 1), totalDays));

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Day ${day}, ${suffix.toLowerCase()}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
        gap: 14,
      }}
    >
      <Ionicons name="lock-closed" size={16} color={LOCK_TINT} />
      <View style={{ flex: 1, flexDirection: "row", alignItems: "baseline" }}>
        <ResponsiveText
          size="body"
          className="font-bricolage-semibold"
          style={{
            color: LOCKED_TITLE,
          }}
        >
          Day {day}
        </ResponsiveText>
        <ResponsiveText
          size="tabLabel"
          className="font-bricolage-semibold uppercase"
          style={{
            color: LOCKED_SUFFIX,
            letterSpacing: 1.2,
            marginLeft: 10,
          }}
        >
          {suffix}
        </ResponsiveText>
      </View>
      <ResponsiveText
        size="heading"
        className="font-young-serif"
        style={{
          color: LOCK_TINT,
          width: 24,
          textAlign: "center",
          ...HEBREW_GLYPH_STYLE,
        }}
        allowFontScaling={false}
      >
        {letter}
      </ResponsiveText>
    </View>
  );
}
