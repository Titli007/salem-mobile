import { View, Pressable, ScrollView, Image } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Chip } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useState } from "react";
import { useUserStore } from "@/stores/userStore";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";

// Options from Figma Onb-6
const challengeOptions = [
  "Stress",
  "Uncertainty",
  "Feeling overwhelmed",
  "Relationships",
  "Loss of direction",
  "Something else...",
];

export default function ChallengesScreen() {
  const { scale } = useResponsiveLayout();
  const { onboardingData, setOnboardingData, setOnboardingStep } = useUserStore();
  const [selected, setSelected] = useState<string[]>(onboardingData.challenges || []);
  const { protectNavigation } = useNavigationGuard();

  const toggleOption = (option: string) => {
    setSelected((prev) =>
      prev.includes(option)
        ? prev.filter((o) => o !== option)
        : [...prev, option]
    );
  };

  const handleContinue = protectNavigation(() => {
    setOnboardingData({ challenges: selected });
    setOnboardingStep(6); // Moving to step 6 (path-goal — Path v0.1 insertion)
    router.push("/(onboarding)/path-goal" as any);
  });

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        {/* Header */}
        <View className="flex-row items-center justify-between mb-8">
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

        {/* Question */}
        <ResponsiveText
          size="title"
          className="text-peach font-young-serif mb-8"
          style={{
            lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
          }}
        >
          What has been weighing on your neshama lately?
        </ResponsiveText>

        {/* Options */}
        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          <View className="gap-4">
            {challengeOptions.map((option) => (
              <Chip
                key={option}
                label={option}
                selected={selected.includes(option)}
                onToggle={() => toggleOption(option)}
                fullWidth
              />
            ))}
          </View>
        </ScrollView>

        <OnboardingFooter
          primaryLabel="Continue"
          onPrimaryPress={handleContinue}
          primaryDisabled={selected.length === 0}
        />
      </View>
    </SafeAreaView>
  );
}
