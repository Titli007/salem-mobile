import { View, BackHandler } from "react-native";
import { router, Redirect, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { PaywallFooter } from "@/components/paywall/PaywallFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useUserStore } from "@/stores/userStore";
import { useCallback } from "react";

export default function PaywallScreen1() {
  const { user, hasCompletedOnboarding, hasCompletedFirstShare } = useUserStore();
  const { scale } = useResponsiveLayout();

  const handleContinue = () => {
    // Always continue to Paywall 2
    router.push("/(paywall)/voice");
  };

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          // Prevent going back from the first paywall screen
          return true;
        },
      );
      return () => backHandler.remove();
    }, []),
  );

  if (user && hasCompletedOnboarding && hasCompletedFirstShare) {
    return <Redirect href="/(paywall)/pricing" />;
  }

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        {/* Top: title + subtitle (fixed at top) */}
        <ResponsiveText
          size="title"
          className="text-peach font-young-serif mb-1"
          style={{
            // young-serif has tall caps; ~1.25 ratio (matches every other
            // title in the app) keeps the glyph tops from clipping. The old
            // 30/34/38 was ~1.06 and cut off the top of the heading.
            lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
          }}
        >
          How Shalem Works
        </ResponsiveText>
        <ResponsiveText
          size="small"
          className="text-light font-bricolage"
          style={{
            lineHeight: scale({ compact: 18, regular: 20, wide: 22 }),
          }}
        >
          Two ways to walk. Both are yours.
        </ResponsiveText>

        {/* Middle: cards vertically centered in the available space
            between the title block and the footer. */}
        <View className="flex-1 justify-center">
          <View className="gap-3">
            {/* Card 1 — Your Path */}
            <View className="bg-night rounded-[20px] px-5 py-4 items-center gap-2">
              <ResponsiveText
                size="xlarge"
                className="text-light font-young-serif text-center"
                style={{
                  lineHeight: scale({ compact: 24, regular: 28, wide: 30 }),
                }}
              >
                Your Path
              </ResponsiveText>
              <ResponsiveText
                size="caption"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 17, regular: 19, wide: 21 }),
                }}
              >
                A 7-day arc on what you’re walking toward. One story each day,
                three guided practices to carry it forward. Optional — set one
                anytime.
              </ResponsiveText>
            </View>

            {/* Card 2 — Your Rhythm */}
            <View className="bg-night rounded-[20px] px-5 py-4 items-center gap-2">
              <ResponsiveText
                size="xlarge"
                className="text-light font-young-serif text-center"
                style={{
                  lineHeight: scale({ compact: 24, regular: 28, wide: 30 }),
                }}
              >
                Your Rhythm
              </ResponsiveText>
              <ResponsiveText
                size="caption"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 17, regular: 19, wide: 21 }),
                }}
              >
                Share what's on your heart. A personalized reflection comes back with three guided practices to carry it – up to three times a day, whenever you need them.
              </ResponsiveText>
            </View>

            {/* Card 3 — 1,278 Stories */}
            <View className="bg-night rounded-[20px] px-5 py-4 items-center gap-2">
              <ResponsiveText
                size="xlarge"
                className="text-light font-young-serif text-center"
                style={{
                  lineHeight: scale({ compact: 24, regular: 28, wide: 30 }),
                }}
              >
                1,278 Stories
              </ResponsiveText>
              <ResponsiveText
                size="caption"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 17, regular: 19, wide: 21 }),
                }}
              >
                Drawn from Torah, Talmud, Midrash, and Hasidic tradition.
                Listen in four narrated voices.
              </ResponsiveText>
            </View>
          </View>
        </View>

        {/* Bottom: floating footer pinned to the bottom of the screen. */}
        <View className="w-full items-stretch pt-2">
          <ResponsiveText
            size="small"
            className="text-light font-bricolage text-center mb-3"
            style={{
              lineHeight: scale({ compact: 18, regular: 20, wide: 22 }),
            }}
          >
            Your journey begins when you share{"\n"}what’s on your heart.
          </ResponsiveText>
          <PaywallFooter
            primaryLabel="Continue to begin"
            onPrimaryPress={handleContinue}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
