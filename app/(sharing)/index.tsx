import { View, Pressable } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { GlowingAnimation } from "@/components/ui";
import { useUserStore } from "@/stores/userStore";
import { useEffect } from "react";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import {
  ScreenContainer,
  StackLayout,
  BottomActionBar,
  ResponsiveText,
} from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

// Sharing - Choice Screen
export default function SharingChoiceScreen() {
  const params = useLocalSearchParams<{ isOnboarding?: string; isFirstShare?: string }>();
  const isOnboarding = params.isOnboarding === "true";
  const isFirstShare = params.isFirstShare === "true";

  const { onboardingData } = useUserStore();
  const { scale } = useResponsiveLayout();
  // GlowingAnimation auto-scales — pass the regular-width target.
  const orbSize = 180;

  useEffect(() => {
    if (!isOnboarding) return;

    if (onboardingData.sharingPreference === "write") {
      router.replace({
        pathname: "/(sharing)/text",
        params: { isOnboarding: "true" },
      });
      return;
    }

    if (onboardingData.sharingPreference === "speak") {
      router.replace({
        pathname: "/(sharing)/recording",
        params: { isOnboarding: "true" },
      });
    }
  }, [isOnboarding, onboardingData.sharingPreference]);


  const handleSpeak = () => {
    router.push({
      pathname: "/(sharing)/recording",
      params: isOnboarding
        ? { isOnboarding: "true" }
        : isFirstShare
          ? { isFirstShare: "true" }
          : undefined,
    });
  };

  const handleWrite = () => {
    router.push({
      pathname: "/(sharing)/text",
      params: isOnboarding
        ? { isOnboarding: "true" }
        : isFirstShare
          ? { isFirstShare: "true" }
          : undefined,
    });
  };

  const handleClose = () => {
    if (isOnboarding) {
      router.replace({ pathname: "/(onboarding)/notifications" });
    } else if (isFirstShare) {
      // First share flow - go back to paywall
      router.replace({ pathname: "/(paywall)" });
    } else {
      router.replace({ pathname: "/(main)" });
    }
  };

  return (
    <ScreenContainer>
      <ScreenHeader
        title="Share"
        onBackPress={() => router.back()}
        centerTitle
        rightAction="close"
        onRightActionPress={handleClose}
      />

      {/* Prompt Card */}
      <View
        className="bg-night rounded-3xl"
        style={{
          padding: scale({ compact: 16, regular: 20, wide: 24 }),
          marginBottom: scale({ compact: 12, regular: 20, wide: 24 }),
        }}
      >
        <ResponsiveText
          size="heading"
          className="text-peach font-young-serif"
          style={{ textAlign: "center" }}
        >
          What is on your{"\n"}neshama today?
        </ResponsiveText>
      </View>

      {/* Instruction Card */}
      <View
        className="bg-night rounded-3xl"
        style={{
          padding: scale({ compact: 16, regular: 20, wide: 24 }),
          marginBottom: scale({ compact: 16, regular: 24, wide: 32 }),
        }}
      >
        <ResponsiveText
          size="body"
          className="text-light font-bricolage"
          style={{ textAlign: "center" }}
        >
          Share what's weighing on you —{"\n"}whatever comes to mind.{"\n"}Just
          60 seconds to be heard.
        </ResponsiveText>
      </View>

      {/* StackLayout guarantees the gap between the orb column and the
          bottom CTA so they cannot overlap on short devices. */}
      <StackLayout
        align="center"
        minGap={scale({ compact: 20, regular: 32, wide: 40 })}
        bottom={
          <BottomActionBar>
            <Pressable onPress={handleWrite}>
              <ResponsiveText
                size="body"
                className="text-sky font-bricolage"
                style={{ textAlign: "center" }}
              >
                Or write it out
              </ResponsiveText>
            </Pressable>
          </BottomActionBar>
        }
      >
        <Pressable
          onPress={handleSpeak}
          className="items-center"
          style={{ flex: 1, justifyContent: "center" }}
        >
          <GlowingAnimation shape="orb" size={orbSize} />
          <ResponsiveText
            size="body"
            className="text-light/70 font-bricolage"
            style={{ marginTop: 16, textAlign: "center" }}
          >
            Tap to speak
          </ResponsiveText>
        </Pressable>
      </StackLayout>
    </ScreenContainer>
  );
}
