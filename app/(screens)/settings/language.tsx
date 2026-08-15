import { View, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ScreenHeader, ResponsiveText } from "@/components/shared";

export default function LanguageSettingsScreen() {
  const handleBack = () => {
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader
          title="Language"
          onBackPress={handleBack}
          centerTitle
        />

        {/* Content */}
        <ResponsiveText size="subheading" className="text-light font-bricolage-medium mb-6">
          App language
        </ResponsiveText>

        {/* Current Language Display */}
        <View style={{ gap: 8 }}>
          <ResponsiveText size="body" className="text-light font-bricolage">
            Current language
          </ResponsiveText>
          <View
            className="bg-night border border-peach flex-row items-center justify-between"
            style={{ borderRadius: 20, padding: 16, minHeight: 56 }}
          >
            <ResponsiveText size="xlarge" className="text-light font-bricolage">
              English
            </ResponsiveText>
            <Ionicons name="checkmark" size={24} color="#FFC479" />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
