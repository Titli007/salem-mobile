import { View, Pressable, Alert, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Input } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useState } from "react";
import { useAuth } from "@/hooks";

export default function ChangePasswordScreen() {
  const [newPassword, setNewPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [error, setError] = useState("");
  const { updatePassword, isLoading } = useAuth();

  const handleContinue = async () => {
    if (!newPassword || !repeatPassword) {
      setError("Please fill in both fields");
      return;
    }

    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    if (newPassword !== repeatPassword) {
      setError("Passwords do not match");
      return;
    }

    setError("");
    try {
      await updatePassword(newPassword);
      Alert.alert(
        "Password Updated",
        "Your password has been changed successfully.",
        [{ text: "OK", onPress: () => router.replace("/(auth)/login") }]
      );
    } catch (err: any) {
      setError(err?.message || "Failed to update password");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex-1 px-6 pt-4">
            {/* Header */}
            <View className="flex-row items-center mb-8">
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
              lineHeightRatio={1.25}
              className="text-peach font-young-serif mb-8"
            >
              Change password
            </ResponsiveText>

            {/* Form */}
            <View className="gap-6">
              <Input
                label="New password"
                placeholder="••••••••"
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
              />

              <Input
                label="Repeat new password"
                placeholder="••••••••"
                value={repeatPassword}
                onChangeText={setRepeatPassword}
                secureTextEntry
              />
            </View>

            {error ? (
              <ResponsiveText size="body" className="text-red-400 text-center mt-4 font-bricolage">{error}</ResponsiveText>
            ) : null}

            {/* Spacer */}
            <View className="flex-1" />

            {/* Continue Button */}
            <Button onPress={handleContinue} disabled={isLoading} className="mb-8">
              {isLoading ? "Updating..." : "Continue"}
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
