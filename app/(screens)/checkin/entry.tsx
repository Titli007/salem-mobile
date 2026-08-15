import { View, Text, Pressable, Alert, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState, useEffect } from "react";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { Button } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useEmotionCheckIn } from "@/hooks";

type EmotionOption = {
  id: string;
  label: string;
  value: number; // Lighter=4, Steadier=3, Same=2, Heavier=1
};

const emotionOptions: EmotionOption[] = [
  { id: "lighter", label: "Lighter", value: 4 },
  { id: "steadier", label: "Steadier", value: 3 },
  { id: "same", label: "Still the same", value: 2 },
  { id: "heavier", label: "Heavier", value: 1 },
];

// Check-in Entry Screen (No Tabs)
export default function CheckInEntryScreen() {
  const isFocused = useIsFocused();
  const [selectedOption, setSelectedOption] = useState<string | null>("lighter");
  const {
    hasCheckedInToday,
    isSubmitting,
    error,
    submitCheckIn,
    isLoading,
  } = useEmotionCheckIn();

  // Show alert if user has already checked in today
  useEffect(() => {
    if (!isLoading && hasCheckedInToday) {
      Alert.alert(
        "Checked In Completed",
        "You've completed your check-in for today. Come back tomorrow to record how you're feeling!",
        [{ text: "OK", onPress: () => router.back() }]
      );
    }
  }, [hasCheckedInToday, isLoading]);

  // Show error if any
  useEffect(() => {
    if (error) {
      const message = error instanceof Error ? error.message : String(error);
      Alert.alert("Error", message, [{ text: "OK" }]);
    }
  }, [error]);

  const handleBack = () => {
    router.back();
  };

  const handleClose = () => {
    // router.dismissAll()
    router.replace("/(main)" as any);
  };

  const handleComplete = async () => {
    if (!selectedOption) return;

    const selected = emotionOptions.find((o) => o.id === selectedOption);
    if (!selected) return;

    const success = await submitCheckIn(selected.value);
    if (success) {
      router.back();
    }
  };

  // Show loading while checking if user already checked in
  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#F4F6FF" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader
          title="Check-in"
          onBackPress={handleBack}
          rightAction="close"
          onRightActionPress={handleClose}
        />

        {/* Prompt Card */}
        <View className="bg-night rounded-3xl p-6 mb-8">
          <ResponsiveText size="xlarge" className="text-peach font-young-serif text-center">
            How does your{"\n"}neshama feel now?
          </ResponsiveText>
        </View>

        {/* Emotion Options */}
        <View className="gap-4 mb-8">
          {emotionOptions.map((option) => {
            const isSelected = selectedOption === option.id;

            if (isSelected) {
              return (
                <Pressable
                  key={option.id}
                  onPress={() => setSelectedOption(option.id)}
                  disabled={isSubmitting}
                >
                  <LinearGradient
                    colors={["#95DCFF", "#FFC479"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ borderRadius: 24, padding: 16 }}
                  >
                    <ResponsiveText size="subheading" className="text-dark font-bricolage-bold text-center">
                      {option.label}
                    </ResponsiveText>
                  </LinearGradient>
                </Pressable>
              );
            }

            return (
              <Pressable
                key={option.id}
                onPress={() => setSelectedOption(option.id)}
                className="bg-night rounded-3xl p-4"
                disabled={isSubmitting}
              >
                <ResponsiveText size="subheading" className="text-peach font-bricolage text-center">
                  {option.label}
                </ResponsiveText>
              </Pressable>
            );
          })}
        </View>

        {/* Spacer */}
        <View className="flex-1" />

        {/* Complete Button */}
        <Button
          onPress={handleComplete}
          className="mb-8"
          disabled={isSubmitting || !selectedOption}
        >
          {isSubmitting ? "Saving..." : "Complete check-in"}
        </Button>
      </View>
    </SafeAreaView>
  );
}
