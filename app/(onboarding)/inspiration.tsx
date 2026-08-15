import { View, Pressable, Image, ScrollView } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { GlowingAnimation } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useUserStore } from "@/stores/userStore";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";

// This is Onb-7 from Figma - Inspirational transition screen with flame
export default function InspirationScreen() {
  const { scale, isCompactHeight, height } = useResponsiveLayout();
  const { setOnboardingStep } = useUserStore();
  const { protectNavigation } = useNavigationGuard();

  // Size the flame against width preference AND available height so it doesn't
  // grow into the cards on a wide-but-short viewport (see wisdom.tsx). Opt out
  // of GlowingAnimation's width-only auto-scale via responsive={false}.
  const flameSize = Math.round(
    Math.min(
      scale({ compact: 220, regular: 280, wide: 300 }),
      height * (isCompactHeight ? 0.28 : 0.34),
    ),
  );
  const cardGap = isCompactHeight ? 12 : 24;
  const headerGap = isCompactHeight ? 16 : 32;

  const handleContinue = protectNavigation(() => {
    setOnboardingStep(8); // Moving to step 8 (voice) — bumped after path-goal insertion
    router.push("/(onboarding)/voice");
  });
  return (
    <SafeAreaView className="flex-1 bg-dark">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View className="flex-1 px-6 pt-4 justify-between">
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

          {/* Top Card */}
          <View className="bg-night rounded-5xl p-6" style={{ marginBottom: cardGap }}>
            <ResponsiveText
              size="xlarge"
              className="text-light text-center font-bricolage"
              style={{
                lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
              }}
            >
              A small flame can brighten{"\n"}even the darkest room.
            </ResponsiveText>
          </View>

          {/* Animated Flame — guaranteed vertical gap so it never touches cards */}
          <View
            className="flex-1 items-center justify-center"
            style={{ paddingVertical: cardGap }}
          >
            <GlowingAnimation shape="flame" size={flameSize} responsive={false} />
          </View>

          {/* Bottom Card */}
          <View className="bg-night rounded-5xl p-6" style={{ marginBottom: cardGap }}>
            <ResponsiveText
              size="xlarge"
              className="text-light text-center font-bricolage"
              style={{
                lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
              }}
            >
              Sometimes the light you{"\n"}search for begins with{"\n"}noticing your own breath.
            </ResponsiveText>
          </View>

          <OnboardingFooter
            primaryLabel="Continue"
            onPrimaryPress={handleContinue}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
