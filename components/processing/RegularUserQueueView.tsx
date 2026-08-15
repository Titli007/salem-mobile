import { View } from "react-native";
import { BoostUpsellSection } from "./BoostUpsellSection";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface RegularUserQueueViewProps {
  queuedCount: number;
  remainingText: string;
  showUpsell?: boolean;
  isActivatingBoost?: boolean;
}

export function RegularUserQueueView({ queuedCount, remainingText, showUpsell = false, isActivatingBoost }: RegularUserQueueViewProps) {
  const { scale } = useResponsiveLayout();

  if (!showUpsell) return null;

  if (isActivatingBoost) {
    return (
      <BoostUpsellSection showSubscriptionNote={false} applyOpacity={false} />
    );
  }

  const sharingLabel = `sharing${queuedCount === 1 ? "" : "s"}`;

  return (
    <View
      className="rounded-3xl px-5 py-4"
      style={{
        backgroundColor: "#252941",
      }}
    >
      <ResponsiveText
        size="xlarge"
        className="text-light font-bricolage text-center mb-1"
        style={{
          lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
        }}
      >
        You have {queuedCount} {sharingLabel} waiting.
      </ResponsiveText>
      <ResponsiveText
        size="subheading"
        className="text-light/70 font-bricolage text-center"
      >
        {remainingText}
      </ResponsiveText>
    </View>
  );
}
