import { View, Text, Pressable, ScrollView } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { PaywallFooter } from "@/components/paywall/PaywallFooter";
import { ResponsiveText } from "@/components/shared";
import { useUserStore } from "@/stores/userStore";

export default function PaywallVoiceScreen() {
  const { onboardingData, setOnboardingData } = useUserStore();

  const handleContinue = () => {
    // Mark that we're starting first share flow
    setOnboardingData({ isFirstShareFlow: true });

    console.log("[PaywallVoice] Preference:", onboardingData.sharingPreference);
    console.log("[PaywallVoice] Full onboarding data:", JSON.stringify(onboardingData));

    // Continue to Paywall 3 (pricing)
    router.push("/(paywall)/pricing?isFirstShare=true");
  };

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} className="flex-1 bg-dark">
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View className="flex-1 px-6 pt-6 justify-between">

          {/* Header */}
          <View className="flex-row items-center mb-7">
            <Pressable
              onPress={() => router.back()}
              className="w-11 h-11 rounded-full bg-light items-center justify-center"
            >
              <Ionicons name="chevron-back" size={24} color="#1C1F33" />
            </Pressable>
          </View>

          {/* Title */}
          <ResponsiveText
            size="title"
            lineHeightRatio={1.31}
            className="text-peach font-young-serif font-normal"
          >
            This journey begins with your voice.
          </ResponsiveText>

          {/* Info Cards */}
          <View className="gap-4 flex-1 justify-center -mt-4">
            {/* Card 1 */}
            <View className="bg-night rounded-[30px] px-6 py-8 items-center justify-center min-h-[84px]">
              <ResponsiveText size="subheading" className="text-light font-bricolage-semibold text-center">
                You share what's on your heart{"\n"}— in your own words
              </ResponsiveText>
            </View>

            {/* Card 2 */}
            <View className="bg-night rounded-[30px] px-6 py-8 items-center justify-center min-h-[84px]">
              <ResponsiveText size="subheading" className="text-light font-bricolage-semibold text-center">
                Together, we create a reflection{"\n"}that's truly yours.
              </ResponsiveText>
            </View>

            {/* Card 3 */}
            <View className="bg-night rounded-[30px] px-6 py-8 items-center justify-center min-h-[84px]">
              <ResponsiveText size="subheading" className="text-light font-bricolage-semibold text-center">
                Just your truth — held with{"\n"}wisdom.
              </ResponsiveText>
            </View>
          </View>


          <PaywallFooter
            primaryLabel="This feels right"
            onPrimaryPress={handleContinue}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
