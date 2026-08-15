/**
 * ShareHomeCenterCard
 *
 * Pure-presentation extraction of the existing `lockBoostStatus`-driven home
 * center card. Identical visuals to what shipped pre-Path-v0.1 — this file
 * only exists so the new `<HomeCenterCardSwitch />` can compose Share and
 * Path variants behind a single API.
 *
 * No data fetching, no service calls — it consumes a `ShareHomeCardProps`
 * descriptor and renders.
 */

import { ActivityIndicator, Image, Pressable, View } from "react-native";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

interface ShareHomeCardCommonProps {
  /** Body copy (server-formatted via `lockBoostStatus.homeMessage`). */
  message: string;
  iconName: string | null;
  /** "See All" tap target — always reflections list. */
  onSeeAll: () => void;
  /** Optional Path shortcut shown when regular share state owns the main card. */
  onBeginPath?: () => void;
}

export interface ShareHomeCardProps extends ShareHomeCardCommonProps {
  variant: "share_generating" | "share_ready" | "share_queued" | "share_locked";
  buttonLabel?: string;
  onPrimaryPress?: () => void;
  /** Right-side meta (queued countdown, lock countdown). */
  meta?: string | null;
}

export interface ShareHomeLoadingProps {
  variant: "loading" | "error";
  onRetry?: () => void;
  onBeginPath?: () => void;
}

type Props = ShareHomeCardProps | ShareHomeLoadingProps;

const ICON_MAP: Record<string, any> = {
  Main_Microphone: require("@/assets/icons/Main_Microphone.png"),
  Main_light_bulb: require("@/assets/icons/Main_light_bulb.png"),
  Main_fire: require("@/assets/icons/Main_fire.png"),
  Main_time: require("@/assets/icons/Main_time.png"),
};

function resolveIcon(name: string | null) {
  return ICON_MAP[name ?? ""] ?? ICON_MAP.Main_Microphone;
}

export function ShareHomeCenterCard(props: Props) {
  const { scale } = useResponsiveLayout();

  if (props.variant === "loading") {
    return (
      <View className="items-center w-full" style={{ gap: 12 }}>
        <ActivityIndicator size="small" color="#95DCFF" />
        <ResponsiveText size="small" className="text-light font-bricolage">
          Loading…
        </ResponsiveText>
        {props.onBeginPath ? (
          <BeginPathShortcut onPress={props.onBeginPath} />
        ) : null}
      </View>
    );
  }

  if (props.variant === "error") {
    return (
      <View className="items-center w-full" style={{ gap: 12 }}>
        <ResponsiveText
          size="small"
          className="text-light/70 font-bricolage text-center"
          style={{
            lineHeight: scale({ compact: 19, regular: 20, wide: 22 }),
          }}
        >
          We couldn’t load your home. Pull down to refresh.
        </ResponsiveText>
        {props.onRetry ? (
          <Pressable
            onPress={props.onRetry}
            className="bg-sky rounded-3xl px-6 py-2"
          >
            <ResponsiveText size="small" className="text-dark font-bricolage-bold">
              Retry
            </ResponsiveText>
          </Pressable>
        ) : null}
        {props.onBeginPath ? (
          <BeginPathShortcut onPress={props.onBeginPath} />
        ) : null}
      </View>
    );
  }

  // After the loading/error early returns, props is narrowed to ShareHomeCardProps.
  const {
    message,
    iconName,
    buttonLabel,
    onPrimaryPress,
    onSeeAll,
    meta,
    onBeginPath,
  } = props as ShareHomeCardProps;

  return (
    <View className="items-center w-full" style={{ gap: 16 }}>
      <View className="w-full items-center" style={{ gap: 16 }}>
        <Image
          source={resolveIcon(iconName)}
          className="w-14 h-14"
          resizeMode="contain"
        />
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage font-medium text-center"
          style={{
            lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
          }}
        >
          {message}
        </ResponsiveText>
        {meta ? (
          <ResponsiveText
            size="small"
            className="text-light/60 font-bricolage text-center"
            style={{
              lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
            }}
          >
            {meta}
          </ResponsiveText>
        ) : null}
        {buttonLabel && onPrimaryPress ? (
          <Pressable
            onPress={onPrimaryPress}
            className="bg-sky rounded-3xl px-8 py-3"
          >
            <ResponsiveText size="body" className="text-dark font-bricolage-bold">
              {buttonLabel}
            </ResponsiveText>
          </Pressable>
        ) : null}
      </View>

      <Pressable onPress={onSeeAll} style={{ marginTop: 4 }}>
        <ResponsiveText
          size="body"
          className="font-bricolage-bold"
          style={{ color: "#95DCFF" }}
        >
          See All
        </ResponsiveText>
      </Pressable>
      {onBeginPath ? <BeginPathShortcut onPress={onBeginPath} /> : null}
    </View>
  );
}

function BeginPathShortcut({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 4 }}>
      <ResponsiveText
        size="small"
        className="font-bricolage-bold"
        style={{
          color: "#F3B49F",
        }}
      >
        Or begin a 7-day Path ›
      </ResponsiveText>
    </Pressable>
  );
}
