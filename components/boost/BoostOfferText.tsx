import { View } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface BoostOfferTextProps {
  note?: string;
  disabled?: boolean;
  isTrial?: boolean;
}

export function BoostOfferText({ note, disabled, isTrial }: BoostOfferTextProps) {
  const { scale } = useResponsiveLayout();

  return (
    <View
      className={`rounded-3xl px-5 py-4 ${disabled ? "opacity-60" : ""}`}
      style={{
        backgroundColor: "#252941",
        opacity: isTrial ? 0.5 : 1,
      }}
    >
      <ResponsiveText
        size="body"
        className="text-peach font-young-serif text-center mb-2"
      >
        Some weeks are heavier.
      </ResponsiveText>
      <ResponsiveText
        size="small"
        className="text-light/80 font-bricolage text-center"
        style={{
          lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
        }}
      >
        When 3 days feels too long to wait, bring the stories closer. For 7 days, your
        reflections arrive within 24 hours.
      </ResponsiveText>
      {note ? (
        <ResponsiveText
          size="caption"
          className="text-light/40 font-bricolage text-center italic mt-2"
        >
          {note}
        </ResponsiveText>
      ) : null}
    </View>
  );
}
