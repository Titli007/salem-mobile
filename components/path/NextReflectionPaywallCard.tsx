import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { PATH_TOTAL_DAYS } from "@/constants/path";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

interface NextReflectionPaywallCardProps {
  /** The first locked day — what the headline names ("Day 3 awaits."). */
  nextDay: number;
  /** Total days in the Path arc (defaults to 7). */
  totalDays?: number;
  /** Total number of locked days remaining. */
  lockedCount: number;
  /** Override the eyebrow ("NEXT REFLECTION" vs "NEXT PRACTICE"). */
  eyebrow?: string;
  /** Override the body unit ("reflections" vs "practices"). */
  unitLabel?: string;
  onActivate: () => void;
}

const NUMBER_WORDS = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
];

function formatRemaining(count: number, unit: string): string {
  const word =
    count >= 0 && count < NUMBER_WORDS.length
      ? NUMBER_WORDS[count]
      : String(count);
  const noun = count === 1 ? unit.replace(/s$/, "") : unit;
  const verb = count === 1 ? "to walk through." : "more to walk through.";
  return count === 1
    ? `${word} ${noun} ${verb}`
    : `${word} more ${noun} to walk through.`;
}

/**
 * Stand-alone paywall card rendered between the Path bundle and the rest of
 * the list when the next Path day is gated behind a trial→paid upgrade.
 *
 * Visual: sky lock + "NEXT REFLECTION" eyebrow, peach "Day N awaits."
 * headline, short body, peach full-width CTA. Mirrors the design reference
 * provided for trial users.
 */
export function NextReflectionPaywallCard({
  nextDay,
  totalDays = PATH_TOTAL_DAYS,
  lockedCount,
  eyebrow = "NEXT REFLECTION",
  unitLabel = "reflections",
  onActivate,
}: NextReflectionPaywallCardProps) {
  const { scale } = useResponsiveLayout();
  const safeDay = Math.min(Math.max(nextDay, 1), totalDays);
  const safeLocked = Math.max(lockedCount, 1);
  const remainingText = formatRemaining(safeLocked, unitLabel);

  return (
    <View
      style={{
        marginBottom: 16,
        padding: 22,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: "rgba(149, 220, 255, 0.45)",
        backgroundColor: "rgba(149, 220, 255, 0.04)",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          marginBottom: 10,
        }}
      >
        <Ionicons name="lock-closed" size={16} color="#95DCFF" />
        <ResponsiveText
          size="caption"
          className="font-bricolage-semibold uppercase"
          style={{
            color: "#95DCFF",
            letterSpacing: 1.4,
          }}
        >
          {eyebrow}
        </ResponsiveText>
      </View>

      <ResponsiveText
        size="title"
        className="font-young-serif"
        style={{
          color: "#FFC479",
          lineHeight: scale({ compact: 32, regular: 36, wide: 40 }),
          marginBottom: 12,
        }}
      >
        Day {safeDay} awaits.
      </ResponsiveText>

      <ResponsiveText
        size="body"
        className="font-bricolage text-light/80"
        style={{
          lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
          marginBottom: 18,
        }}
      >
        {remainingText}
        {"\n"}
        Activate Shalem to continue your Path.
      </ResponsiveText>

      <Button color="peach" onPress={onActivate}>
        Activate to continue
      </Button>
    </View>
  );
}
