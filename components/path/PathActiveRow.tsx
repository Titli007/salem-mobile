import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ResponsiveText } from "@/components/shared";
import { PATH_TOTAL_DAYS } from "@/constants/path";

import { PathPulseDot } from "./PathPulseDot";

interface PathActiveRowProps {
  currentDay: number;
  totalDays?: number;
  intention: string;
  onPress?: () => void;
}

/**
 * Slim, pill-shaped Path status row that sits in the home screen as its
 * own section — independent of the "Return to your wholeness" hero. Matches
 * the visual style of the existing 7-Days-of-Light boost banner so the two
 * indicators stack cleanly when both are active.
 *
 *   [● PATH · BE MORE PATIENT WITH MY KIDS              3/7  ›]
 */
export function PathActiveRow({
  currentDay,
  totalDays = PATH_TOTAL_DAYS,
  intention,
  onPress,
}: PathActiveRowProps) {
  const safeDay = Math.min(Math.max(currentDay, 1), totalDays);

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`Path day ${safeDay} of ${totalDays}. ${intention}.`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: 16,
        backgroundColor: "rgba(255, 196, 121, 0.06)",
        borderWidth: 1,
        borderColor: "rgba(255, 196, 121, 0.32)",
      }}
    >
      <PathPulseDot size={7} />
      <ResponsiveText
        size="tabLabel"
        className="font-bricolage-semibold uppercase"
        style={{
          color: "#FFC479",
          letterSpacing: 0.8,
        }}
      >
        Path
      </ResponsiveText>
      <ResponsiveText
        size="tabLabel"
        className="font-bricolage-semibold uppercase"
        style={{
          color: "#FFC479",
          letterSpacing: 0.8,
          opacity: 0.6,
        }}
      >
        ·
      </ResponsiveText>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ResponsiveText
          size="tabLabel"
          className="font-bricolage-semibold uppercase"
          style={{
            color: "#F4F6FF",
            letterSpacing: 0.8,
          }}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {intention}
        </ResponsiveText>
      </View>
      <ResponsiveText
        size="tabLabel"
        className="font-bricolage-semibold"
        style={{
          color: "#FFC479",
          letterSpacing: 0.6,
        }}
      >
        {safeDay}/{totalDays}
      </ResponsiveText>
      <Ionicons name="chevron-forward" size={14} color="#FFC479" />
    </Pressable>
  );
}
