import { View, Pressable, Alert, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Input } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useState } from "react";
import { useAuth } from "@/hooks";

/**
 * Validate email format using regex pattern
 * Checks for: local-part@domain.extension format
 */
const isValidEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const { resetPassword, isLoading } = useAuth();

  const handleContinue = async () => {
    if (!email) {
      setError("Please enter your email");
      return;
    }

    // Validate email format
    if (!isValidEmail(email)) {
      setError("Please enter a valid email address");
      return;
    }

    setError("");
    try {
      await resetPassword(email);
      Alert.alert(
        "Check your email",
        "If an account exists with this email, we've sent a password reset link.",
        [
          // { text: "Back to Sign In", onPress: () => router.replace("/(auth)/login") },
          { text: "Ok", onPress: () => router.replace("/login") },
        ]
      );
    } catch (err: any) {
      setError(err?.message || "Failed to send reset email");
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
              className="text-peach font-young-serif mb-4"
            >
              Did you forget your password?
            </ResponsiveText>

            {/* Subtitle */}
            <ResponsiveText
              size="body"
              className="text-light font-bricolage mb-8"
            >
              No worries, enter your email and we will send you a link to reset it.
            </ResponsiveText>

            {/* Form */}
            <Input
              label="Email"
              placeholder="your@email.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            {error ? (
              <ResponsiveText size="body" className="text-red-400 text-center mt-4 font-bricolage">{error}</ResponsiveText>
            ) : null}

            {/* Spacer */}
            <View className="flex-1" />

            {/* Continue Button */}
            <Button onPress={handleContinue} disabled={isLoading} className="mb-4">
              {isLoading ? "Sending..." : "Continue"}
            </Button>

            {/* Create Account Link */}
            <Pressable
              onPress={() => router.replace("/(auth)/signup")}
              className="items-center mb-8"
            >
              <ResponsiveText size="body" className="text-sky font-bricolage">Don't have an account? Sign up</ResponsiveText>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
