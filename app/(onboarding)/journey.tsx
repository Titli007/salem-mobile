import {
  View,
  Pressable,
  ScrollView,
  BackHandler,
  ImageBackground,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, GlowingAnimation } from "@/components/ui";
import { BannerWithText } from "@/components/ui/BannerWithText";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useCallback } from "react";

export default function JourneyScreen() {
  const { scale, height, isCompactHeight } = useResponsiveLayout();
  const isSmallDevice = height < 760;

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          BackHandler.exitApp(); // Exit the app on back press from this screen
          return true;
        },
      );

      return () => backHandler.remove();
    }, []),
  );

  const handleLogin = () => {
    router.push("/(auth)/login");
  };

  const handleBeginJourney = () => {
    router.push("/(onboarding)/name");
  };

  // GlowingAnimation auto-scales — pass the regular-width target and the
  // component handles compact (~78%) and wide (~122%) internally.
  const orbSize = 240;
  const orbTopMargin = isSmallDevice ? 56 : 114;

  return (
    <SafeAreaView
      edges={["top", "left", "right", "bottom"]}
      className="flex-1 bg-dark"
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View className="flex-1 px-6">
          {/* Title Card with Background Image */}
          {/* <View style={{ marginTop: 24 }}>
            <BannerWithText svgSource="welcome" />
          </View> */}
          <ImageBackground
            source={require("@/assets/images/spark_spark_bg.png")}
            className="mt-4 w-full h-24 justify-center"
            resizeMode="stretch"
          >
            <ResponsiveText
              size="heading"
              className="text-center text-dark font-young-serif"
            >
              Return to your wholeness
            </ResponsiveText>
          </ImageBackground>

          {/* Orb Animation */}
          <View className="items-center" style={{ marginTop: orbTopMargin }}>
            <GlowingAnimation shape="orb" size={orbSize} />
          </View>

          {/* Description Card — minHeight (not fixed h) so text can breathe
              and the card shrinks on short devices instead of clipping. */}
          <View className="flex-1 justify-center">
            <View
              className="bg-night items-center justify-center rounded-[30px] py-6 px-4"
              style={{ minHeight: isCompactHeight ? 104 : 126 }}
            >
              <ResponsiveText
                size="subheading"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
                }}
              >
                Shalem means whole. A return to yourself, gently.
              </ResponsiveText>
            </View>
          </View>

          {/* Spacer to match other onboarding button placement */}
          <View className="mb-2" />

          <OnboardingFooter
            primaryLabel="Begin the journey"
            onPrimaryPress={handleBeginJourney}
            secondaryLabel="I already have an account"
            onSecondaryPress={handleLogin}
            secondaryPlacement="below"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
