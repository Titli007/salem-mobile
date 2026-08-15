import { View } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface BoostUpsellSectionProps {
  showSubscriptionNote?: boolean;
  applyOpacity?: boolean;
}

export function BoostUpsellSection({ showSubscriptionNote = false, applyOpacity = false }: BoostUpsellSectionProps) {
  const { scale } = useResponsiveLayout();

  return (
    <View
      className="rounded-3xl px-5 py-4 mt-8"
      style={{
        backgroundColor: "#252941",
        opacity: applyOpacity ? 0.5 : 1,
      }}
    >
      <ResponsiveText
        size="subheading"
        className="text-light font-bricolage text-center"
        style={{
          lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
        }}
      >
        <ResponsiveText size="body" className="text-peach">Some weeks are heavier.{"\n"}</ResponsiveText>
        When 3 days feels too long to wait, bring the stories closer.
        For 7 days, your reflections arrive within 24 hours.
      </ResponsiveText>
      <ResponsiveText size="body" className="text-light/70 text-center opacity-50 mt-2">
        {showSubscriptionNote && "Available with subscription"}
      </ResponsiveText>
    </View>
  );
}
