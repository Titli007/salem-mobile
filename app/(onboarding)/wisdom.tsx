import { View, Pressable, Image } from "react-native";
import { useState } from "react";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { GlowingAnimation } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useUserStore } from "@/stores/userStore";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { BRAND } from '@/constants/brand';

// This is Onb-5 from Figma - Explanation/transition screen
export default function WisdomScreen() {
  const { scale, isCompactHeight, height } = useResponsiveLayout();
  const { setOnboardingStep } = useUserStore();
  const { protectNavigation } = useNavigationGuard();

  // Size the orb against BOTH the width preference and the available height.
  // GlowingAnimation's own width-based auto-scale ignores height, so on a
  // wide-but-short viewport (e.g. iPad in a windowed/portrait layout) it grew
  // to ~1.22x while the flex-1 area was squeezed, crowding the cards; on a
  // tall phone the same orb floated with large gaps. Capping to a fraction of
  // viewport height keeps it proportional everywhere, so we opt out of the
  // component's own scaling with `responsive={false}`.
  // Tighten the stacked margins when vertical space is scarce so the orb
  // column keeps real breathing room instead of collapsing against the cards.
  const headerGap = isCompactHeight ? 16 : 32;
  const cardGap = isCompactHeight ? 12 : 24;

  // Measured height of the flex-1 orb column. The width/height-fraction sizing
  // below doesn't know how tall the cards actually render, so on short screens
  // with tall cards the orb could exceed its column and touch the bottom card.
  // Capping to the measured area (minus its padding) guarantees the gap holds.
  const [orbAreaHeight, setOrbAreaHeight] = useState(0);
  const orbSize = Math.round(
    Math.min(
      scale({ compact: 180, regular: 220, wide: 240 }),
      height * (isCompactHeight ? 0.24 : 0.3),
      orbAreaHeight > 0 ? orbAreaHeight - cardGap * 2 : Infinity,
    ),
  );

  const handleContinue = protectNavigation(() => {
    setOnboardingStep(5); // Moving to step 5 (challenges)
    router.push("/(onboarding)/challenges");
  });
  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        {/* Header - Back button only, no step counter */}
        <View style={{ marginBottom: headerGap }}>
          <Pressable
            onPress={() => router.back()}
            className="w-11 h-11 rounded-full bg-night items-center justify-center"
          >
            <Image
              source={require("@/assets/icons/Back_Button.png")}
              className="w-11 h-11"
              resizeMode="contain"
            />
          </Pressable>
        </View>

        {/* Info Card */}
        <View className="bg-night rounded-5xl p-6" style={{ marginBottom: cardGap }}>
          <ResponsiveText
            size="xlarge"
            className="text-peach text-center font-young-serif"
            style={{
              lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
            }}
          >
            {BRAND.name} brings you personalized reflections shaped by timeless Jewish wisdom.
          </ResponsiveText>
        </View>

        {/* AI Orb — min vertical gap guaranteed so it never touches the cards */}
        <View
          className="flex-1 items-center justify-center"
          style={{ paddingVertical: cardGap }}
          onLayout={(e) => setOrbAreaHeight(e.nativeEvent.layout.height)}
        >
          <GlowingAnimation shape="orb" size={orbSize} responsive={false} />
        </View>

        {/* Bottom Card */}
        <View className="bg-night rounded-5xl p-6" style={{ marginBottom: cardGap }}>
          <ResponsiveText
            size="subheading"
            className="text-light text-center font-bricolage"
            style={{
              lineHeight: scale({ compact: 24, regular: 28, wide: 30 }),
            }}
          >
            Stories, insight, and a{"\n"}gentle practice to support{"\n"}your inner life.
          </ResponsiveText>
        </View>

        <OnboardingFooter
          primaryLabel="Continue"
          onPrimaryPress={handleContinue}
        />
      </View>
    </SafeAreaView>
  );
}
