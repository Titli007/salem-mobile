/**
 * PathHomeCenterCard
 *
 * Renders the Path-side variants of the home center card:
 *   - open_path_day      → "Day N is here · Open Day N"
 *   - walk_another       → "Walk another? · Choose a new intention"
 *   - when_youre_ready   → "When you're ready. · Begin a Path"
 *   - begin_a_path       → "Begin a Path. · Begin a Path"
 *
 * Pure presentation; the home screen passes in the right callbacks based on
 * the typed view-model descriptor.
 */

import { Pressable, View } from "react-native";

import { Button, GlowingAnimation } from "@/components/ui";
import { PathOrb } from "@/components/path";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export type PathHomeCardVariant =
  | "open_path_day"
  | "walk_another"
  | "when_youre_ready"
  | "begin_a_path";

interface PathHomeCenterCardProps {
  variant: PathHomeCardVariant;
  /** Day number — only used by `open_path_day`. */
  currentDay?: number;
  /** Subline shown by `walk_another`. */
  meta?: string;
  onPrimaryPress: () => void;
  onSeeAllPath?: () => void;
  onSecondaryPress?: () => void;
}

const COPY: Record<
  PathHomeCardVariant,
  { headline: (day?: number) => string; body?: string; ctaPrefix?: string }
> = {
  open_path_day: {
    headline: (day = 1) => `Day ${day} is here.`,
    body: "Stay with what arrived this morning.",
    ctaPrefix: "Open Day",
  },
  walk_another: {
    headline: () => "Walk another?",
    body: "A new intention. Seven more mornings.",
  },
  when_youre_ready: {
    headline: () => "When you’re ready.",
    body: "Begin a 7-day Path whenever a question is calling — there’s no rush.",
  },
  begin_a_path: {
    headline: () => "Begin a Path.",
    body: "Choose one intention. Walk it for 7 days. One reflection a morning.",
  },
};

export function PathHomeCenterCard({
  variant,
  currentDay,
  meta,
  onPrimaryPress,
  onSeeAllPath,
  onSecondaryPress,
}: PathHomeCenterCardProps) {
  const { scale } = useResponsiveLayout();
  const config = COPY[variant];
  const headline = config.headline(currentDay);
  const body = config.body;

  const primaryLabel =
    variant === "open_path_day"
      ? `${config.ctaPrefix} ${currentDay ?? 1}`
      : variant === "walk_another"
        ? "Choose a new intention"
        : "Begin a Path";

  const secondaryLabel =
    variant === "walk_another"
      ? "Not yet"
      : variant === "when_youre_ready"
        ? "Maybe later"
        : variant === "begin_a_path"
          ? "Maybe later"
          : "See full Path ›";

  const secondaryHandler =
    variant === "open_path_day" ? onSeeAllPath : onSecondaryPress;

  return (
    <View className="items-center w-full" style={{ gap: 14 }}>
      {/* <PathOrb size={48} dim={variant === "walk_another"} />
       */}
      <GlowingAnimation shape="orb" size={50} />
      <ResponsiveText
        size="xlarge"
        className="text-light font-young-serif text-center"
        style={{
          lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
        }}
      >
        {headline}
      </ResponsiveText>
      {body ? (
        <ResponsiveText
          size="small"
          className="text-light/60 font-bricolage text-center"
          style={{
            lineHeight: scale({ compact: 18, regular: 19, wide: 20 }),
            paddingHorizontal: 12,
          }}
        >
          {body}
        </ResponsiveText>
      ) : null}
      {meta ? (
        <ResponsiveText
          size="caption"
          className="text-light/50 font-bricolage text-center"
          style={{
            lineHeight: scale({ compact: 15, regular: 16, wide: 17 }),
          }}
        >
          {meta}
        </ResponsiveText>
      ) : null}

      <Button
        onPress={onPrimaryPress}
        color={variant === "walk_another" ? "peach" : "sky"}
        className="px-8"
      >
        {primaryLabel}
      </Button>

      {secondaryHandler ? (
        <Pressable onPress={secondaryHandler} style={{ paddingVertical: 4 }}>
          <ResponsiveText
            size="small"
            className="font-bricolage-bold"
            style={{
              color: "#95DCFF",
            }}
          >
            {secondaryLabel}
          </ResponsiveText>
        </Pressable>
      ) : null}
    </View>
  );
}
