import { View, Pressable, Image } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Chip } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useState } from "react";
import { useUserStore } from "@/stores/userStore";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";

const sharingOptions: { id: "speak" | "write"; label: string }[] = [
  { id: "speak", label: "Speak freely" },
  { id: "write", label: "Write it out" },
];

export default function SharingScreen() {
  const { scale } = useResponsiveLayout();
  const { onboardingData, setOnboardingData, setOnboardingStep } =
    useUserStore();
  const [selected, setSelected] = useState<"speak" | "write" | null>(
    onboardingData.sharingPreference || null,
  );
  const { protectNavigation } = useNavigationGuard();

  const handleContinue = protectNavigation(() => {
    if (selected) {
      setOnboardingData({ sharingPreference: selected });
      console.log("Selected pref: ", selected);

      // Skip microphone and notification screens - go directly to sharing
      // Microphone permissions will be handled when user actually tries to record
      setOnboardingData({ microphoneEnabled: selected === "speak" });

      if (selected === "speak") {
        // Go directly to voice recording
        router.push({
          pathname: "/(sharing)/recording",
          params: { isOnboarding: "true" }
        });
      } else {
        // Go directly to text input
        router.push({
          pathname: "/(sharing)/text",
          params: { isOnboarding: "true" }
        });
      }
    }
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
          {/* <Text className="text-sky text-xl font-bricolage">Final step</Text> */}
        </View>

        {/* Question */}
        <ResponsiveText
          size="title"
          className="text-peach font-young-serif font-normal mb-4"
          style={{
            lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
          }}
        >
          How would you like to share what's on your neshama?
        </ResponsiveText>

        <ResponsiveText
          size="body"
          className="text-light/70 font-bricolage mb-8"
          lineHeightRatio={1.5}
        >
          Your words will become the seed for your first personalized reflection
          — rooted in timeless Jewish wisdom.
        </ResponsiveText>

        {/* Options */}
        <View className="gap-4">
          {sharingOptions.map((option) => (
            <Chip
              key={option.id}
              label={option.label}
              selected={selected === option.id}
              onToggle={() => setSelected(option.id)}
              fullWidth
            />
          ))}
        </View>

        {/* Spacer */}
        <View className="flex-1" />

        <OnboardingFooter
          primaryLabel="Continue"
          onPrimaryPress={handleContinue}
          primaryDisabled={!selected}
        />
      </View>
    </SafeAreaView>
  );
}
