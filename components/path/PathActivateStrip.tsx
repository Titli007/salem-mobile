import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ResponsiveText } from "@/components/shared";
import { PATH_TOTAL_DAYS } from "@/constants/path";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

interface PathActivateStripProps {
  firstLockedDay: number;
  totalDays?: number;
  onActivate: () => void;
}

/**
 * Sky-tinted inline CTA strip rendered inside the expanded Path bundle, sitting
 * between the last unlocked day and the first locked day. Communicates that
 * the remaining days are gated and offers a tap-target into the paywall.
 */
export function PathActivateStrip({
  firstLockedDay,
  totalDays = PATH_TOTAL_DAYS,
  onActivate,
}: PathActivateStripProps) {
  const { scale } = useResponsiveLayout();
  const rangeLabel =
    firstLockedDay >= totalDays
      ? `Day ${firstLockedDay}`
      : `Days ${firstLockedDay} – ${totalDays}`;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        marginTop: 6,
        marginBottom: 6,
        paddingVertical: 12,
        paddingLeft: 14,
        paddingRight: 6,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: "rgba(149, 220, 255, 0.35)",
        backgroundColor: "rgba(149, 220, 255, 0.06)",
      }}
    >
      <Ionicons name="lock-closed" size={16} color="#95DCFF" />
      <ResponsiveText
        size="small"
        className="font-bricolage-semibold"
        style={{
          flex: 1,
          color: "#95DCFF",
          lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
        }}
      >
        Continue with Shalem to walk {rangeLabel}
      </ResponsiveText>
      <Pressable
        onPress={onActivate}
        accessibilityRole="button"
        accessibilityLabel={`Activate to unlock ${rangeLabel}`}
        style={
          {
            paddingVertical: 10,
            paddingHorizontal: 16,
            borderRadius: 999,
            backgroundColor: "#95DCFF",
            // opacity: pressed ? 0.85 : 1,
          }
        }
      >
        <ResponsiveText
          size="small"
          className="font-bricolage-bold"
          style={{
            color: "#18201B",
            lineHeight: scale({ compact: 15, regular: 16, wide: 17 }),
          }}
        >
          Activate
        </ResponsiveText>
      </Pressable>
    </View>
  );
}
