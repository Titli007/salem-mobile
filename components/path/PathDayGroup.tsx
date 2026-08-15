import { memo, useCallback } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay, PATH_TOTAL_DAYS } from "@/constants/path";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";
import type { PathPracticeDay } from "@/types/path";

import { PathPracticeRow } from "./PathPracticeRow";

interface PathDayGroupProps {
  group: PathPracticeDay;
  totalDays?: number;
  onPracticePress?: (day: number, index: number) => void;
  onDayPress?: (day: number) => void;
  onReminderPress?: () => void;
  reminderActive?: boolean;
}

const STATUS_TO_COPY: Record<PathPracticeDay["status"], string> = {
  "all done": "all done",
  ready: "ready",
  unlocking: "unlocking",
  "to come": "to come",
};

/**
 * Day-group block inside the expanded Practices Path bundle. Shows the day
 * header (Hebrew letter + relative date + ready/locked status) and the up to
 * three practice rows for that day. Mirrors the `day-group` blocks in
 * `screens.jsx#ScreenPracticesExpanded`.
 */
function PathDayGroupComponent({
  group,
  totalDays = PATH_TOTAL_DAYS,
  onPracticePress,
  onDayPress,
  onReminderPress,
  reminderActive = false,
}: PathDayGroupProps) {
  const isFuture = !group.delivered;
  const letter = getHebrewLetterForDay(
    Math.min(Math.max(group.day, 1), totalDays),
  );
  const headerColor = isFuture ? "#9E9E9E" : "#F4F6FF";
  const letterColor = isFuture ? "rgba(158, 158, 158, 0.7)" : "#FFC479";

  // Stable handler for the day-header tap — replaces a fresh inline arrow.
  const handleDayPress = useCallback(() => {
    onDayPress?.(group.day);
  }, [onDayPress, group.day]);

  return (
    <View
      style={{
        marginTop: 14,
        paddingTop: 10,
        borderTopWidth: group.day === 1 ? 0 : 1,
        borderTopColor: "rgba(255, 196, 121, 0.12)",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          marginBottom: group.practices.length > 0 ? 8 : 0,
        }}
      >
        <Pressable
          onPress={group.delivered && onDayPress ? handleDayPress : undefined}
          disabled={!group.delivered || !onDayPress}
          accessibilityRole={group.delivered && onDayPress ? "button" : undefined}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
          }}
        >
          <ResponsiveText
            size="tabLabel"
            className="font-bricolage-semibold uppercase"
            style={{ color: "#FFC479" }}
            numberOfLines={1}
          >
            {STATUS_TO_COPY[group.status]}
          </ResponsiveText>

          <ResponsiveText
            size="tabLabel"
            className="font-bricolage-semibold uppercase"
            style={{
              flex: 1,
              color: headerColor,
              letterSpacing: 0.6,
            }}
            numberOfLines={1}
          >
            Day {group.day} · {group.relative}
          </ResponsiveText>
        </Pressable>
        {group.delivered && onReminderPress ? (
          <Pressable
            onPress={onReminderPress}
            accessibilityRole="button"
            accessibilityLabel={`Set reminder for Path Day ${group.day}`}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: reminderActive
                ? "rgba(255, 196, 121, 0.45)"
                : "rgba(244, 246, 255, 0.12)",
              backgroundColor: reminderActive
                ? "rgba(255, 196, 121, 0.1)"
                : "rgba(28, 31, 51, 0.6)",
            }}
          >
            <Ionicons
              name={reminderActive ? "notifications" : "notifications-outline"}
              size={17}
              color={reminderActive ? "#FFC479" : "#9E9E9E"}
            />
          </Pressable>
        ) : null}
        <ResponsiveText
          size="xlarge"
          className="font-young-serif"
          style={{
            color: letterColor,
            width: 28,
            ...HEBREW_GLYPH_STYLE,
            textAlign: "center",
          }}
          allowFontScaling={false}
        >
          {letter}
        </ResponsiveText>
      </View>
      {group.practices.map((practice, index) => (
        <PathPracticeRow
          key={`${group.day}-${practice.name}`}
          practice={practice}
          day={group.day}
          index={index}
          onSelect={onPracticePress}
        />
      ))}
    </View>
  );
}

export const PathDayGroup = memo(PathDayGroupComponent);
