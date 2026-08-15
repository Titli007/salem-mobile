import { View, Pressable, Image } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Input } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useState } from "react";
import { useUserStore } from "@/stores/userStore";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";

export default function NameScreen() {
  const { scale } = useResponsiveLayout();
  const { onboardingData, setOnboardingData, setOnboardingStep } = useUserStore();
  const [name, setName] = useState(onboardingData.name || "");
  const { protectNavigation } = useNavigationGuard();

  const handleContinue = protectNavigation(() => {
    setOnboardingData({ name: name.trim() });
    setOnboardingStep(2); // Moving to step 2 (identity)
    router.push("/(onboarding)/identity");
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
          className="text-peach font-young-serif font-normal mb-8"
          style={{
            lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
          }}
        >
          What should we call you?
        </ResponsiveText>

        {/* Input */}
        <Input
          label="Your name"
          placeholder="Enter your name"
          value={name}
          onChangeText={setName}
          className="mb-8"
          autoFocus={true}
        />

        {/* Spacer */}
        <View className="flex-1" />

        <OnboardingFooter
          primaryLabel="Continue"
          onPrimaryPress={handleContinue}
          primaryDisabled={!name.trim()}
        />
      </View>
    </SafeAreaView>
  );
}
