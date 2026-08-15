import { View, Pressable, ScrollView, Image } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Chip, Input } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useState } from "react";
import { useUserStore } from "@/stores/userStore";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { BRAND } from '@/constants/brand';

const identityOptions = [
  "Female",
  "Male",
  "Prefer not to say",
  "Non-binary / Genderqueer",
  "Other",
];

export default function IdentityScreen() {
  const { scale } = useResponsiveLayout();
  const { onboardingData, setOnboardingData, setOnboardingStep } = useUserStore();
  const [selected, setSelected] = useState<string | null>(onboardingData.identity || null);
  const [otherText, setOtherText] = useState(onboardingData.identityOther || "");
  const { protectNavigation } = useNavigationGuard();

  const handleSelect = (option: string) => {
    setSelected(option);
    if (option !== "Other") {
      setOtherText("");
    }
  };

  const handleContinue = protectNavigation(() => {
    setOnboardingData({
      identity: selected || "",
      identityOther: selected === "Other" ? otherText.trim() : undefined,
    });
    setOnboardingStep(3); // Moving to step 3 (needs)
    router.push("/(onboarding)/needs");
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
          className="text-peach font-young-serif font-normal mb-4"
          style={{
            lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
          }}
        >
          How do you identify?
        </ResponsiveText>

        <ResponsiveText
          size="body"
          className="text-light/70 font-bricolage mb-6"
        >
          This helps {BRAND.name} tailor your experience with warmth and respect.
        </ResponsiveText>

        {/* Options */}
        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          <View className="gap-4 mb-4">
            {identityOptions.map((option) => (
              <Chip
                key={option}
                label={option}
                selected={selected === option}
                onToggle={() => handleSelect(option)}
                fullWidth
              />
            ))}
          </View>

          {selected === "Other" && (
            <Input
              label="Specify Other"
              placeholder="How do you identify?"
              value={otherText}
              onChangeText={setOtherText}
              className="mt-4"
            />
          )}
        </ScrollView>

        <OnboardingFooter
          primaryLabel="Continue"
          onPrimaryPress={handleContinue}
          primaryDisabled={!selected || (selected === "Other" && !otherText.trim())}
        />
      </View>
    </SafeAreaView>
  );
}
