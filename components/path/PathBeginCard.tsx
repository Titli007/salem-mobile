import { View } from "react-native";

import { Button, GlowingAnimation } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

import { PathOrb } from "./PathOrb";

interface PathBeginCardProps {
  variant?: "begin" | "walk_another" | "when_youre_ready";
  /** Optional meta line shown only on the "Walk another" variant. */
  meta?: string;
  primaryLabel: string;
  secondaryLabel?: string;
  onPrimaryPress: () => void;
  onSecondaryPress?: () => void;
}

const COPY_BY_VARIANT: Record<
  Required<PathBeginCardProps>["variant"],
  { headline: string; body?: string }
> = {
  begin: {
    headline: "Begin a Path.",
    body: "Choose one intention. Walk it for 7 days. One reflection a morning.",
  },
  walk_another: {
    headline: "Walk another?",
  },
  when_youre_ready: {
    headline: "When you’re ready.",
    body: "Begin a 7-day Path whenever a question is calling — there’s no rush.",
  },
};

/**
 * Center card on the home screen for non-active Path states (Begin / Walk
 * another / When you're ready). Mirrors `screens.jsx#HomeCenterCard`.
 */
export function PathBeginCard({
  variant = "begin",
  meta,
  primaryLabel,
  secondaryLabel,
  onPrimaryPress,
  onSecondaryPress,
}: PathBeginCardProps) {
  const { scale } = useResponsiveLayout();
  const { headline, body } = COPY_BY_VARIANT[variant];

  return (
    <View
      className="bg-night rounded-3xl"
      style={{ paddingVertical: 24, paddingHorizontal: 20 }}
    >
      <View className="items-center" style={{ marginBottom: 14 }}>
        {/* <PathOrb size={56} dim={variant === "walk_another"} /> */}
         <GlowingAnimation shape="orb" size={180} />
      </View>
      <ResponsiveText
        size="xlarge"
        className="font-young-serif text-light text-center"
        style={{
          lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
          marginBottom: body ? 8 : 18,
        }}
      >
        {headline}
      </ResponsiveText>
      {body ? (
        <ResponsiveText
          size="small"
          className="font-bricolage text-center"
          style={{
            color: "#9E9E9E",
            lineHeight: scale({ compact: 18, regular: 19, wide: 20 }),
            marginBottom: 18,
          }}
        >
          {body}
        </ResponsiveText>
      ) : null}
      {meta ? (
        <ResponsiveText
          size="caption"
          className="font-bricolage text-center"
          style={{
            color: "#9E9E9E",
            marginBottom: 16,
          }}
        >
          {meta}
        </ResponsiveText>
      ) : null}
      <Button
        onPress={onPrimaryPress}
        color={variant === "walk_another" ? "peach" : "sky"}
        className="w-full"
      >
        {primaryLabel}
      </Button>
      {secondaryLabel && onSecondaryPress ? (
        <View style={{ marginTop: 8, alignItems: "center" }}>
          <ResponsiveText
            size="small"
            className="font-bricolage-semibold"
            onPress={onSecondaryPress}
            style={{
              color: "#95DCFF",
              paddingVertical: 8,
            }}
          >
            {secondaryLabel}
          </ResponsiveText>
        </View>
      ) : null}
    </View>
  );
}
