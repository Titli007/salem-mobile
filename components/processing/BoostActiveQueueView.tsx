import { View } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface BoostActiveQueueViewProps {
  queuedCount: number;
  boostDay: number | null;
  remainingText: string;
}

export function BoostActiveQueueView({ queuedCount, boostDay, remainingText }: BoostActiveQueueViewProps) {
  const { scale } = useResponsiveLayout();

  return (
    <View
      className="rounded-3xl px-5 py-4"
      style={{
        backgroundColor: "#252941"
      }}
    >
      <View
        className="self-center px-3 py-1 rounded-full mb-3"
        style={{ backgroundColor: "rgba(201, 168, 76, 0.18)" }}
      >
        <ResponsiveText
          size="small"
          className="text-peach font-bricolage font-semibold tracking-[0.25em]"
        >
          7 DAYS OF LIGHT · DAY {boostDay ?? "-"}
        </ResponsiveText>
      </View>

      <ResponsiveText
        size="subheading"
        className="text-light font-bricolage text-center mb-1"
        style={{
          lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
        }}
      >
        You have {queuedCount} sharing{queuedCount === 1 ? "" : "s"} waiting.
      </ResponsiveText>
      <ResponsiveText
        size="body"
        className="text-light/70 font-bricolage text-center"
      >
        {remainingText}
      </ResponsiveText>
    </View>
  );
}
