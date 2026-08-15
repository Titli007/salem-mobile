import { View } from "react-native";
import { BoostUpsellSection } from "./BoostUpsellSection";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface TrialUserQueueViewProps {
  queuedCount: number;
  remainingText: string;
}

export function TrialUserQueueView({ queuedCount, remainingText }: TrialUserQueueViewProps) {
  const { scale } = useResponsiveLayout();

  return (
    <>
      <BoostUpsellSection showSubscriptionNote={true} applyOpacity={true} />

      <View
        className="rounded-3xl px-5 py-4"
        style={{
          backgroundColor: "#252941"
        }}
      >
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage text-center mb-1"
          style={{
            lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
          }}
        >
          You have {queuedCount} sharing{queuedCount === 1 ? "" : "s"} waiting.
        </ResponsiveText>
        <ResponsiveText
          size="subheading"
          className="text-light/70 font-bricolage text-center"
        >
          {remainingText}
        </ResponsiveText>
      </View>
    </>
  );
}
