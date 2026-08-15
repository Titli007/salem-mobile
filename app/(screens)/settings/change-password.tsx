import { View, Pressable, Alert } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Input } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useState } from "react";
import { useAuth } from "@/hooks";
import { supabase } from "@/lib/supabase";

export default function ChangePasswordScreen() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [error, setError] = useState("");
  const [isReauthenticating, setIsReauthenticating] = useState(false);
  const { updatePassword, isLoading } = useAuth();

  const handleContinue = async () => {
    if (!currentPassword || !newPassword || !repeatPassword) {
      setError("Please fill in all fields");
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
    setIsReauthenticating(true);

    try {
      // Re-authenticate before changing the password. Supabase's updateUser
      // relies on the active session token — without this check, anyone with
      // physical access to an unlocked phone could change the account
      // password and lock the owner out.
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userData.user?.email) {
        setError("Could not verify your account. Please sign out and back in.");
        return;
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: userData.user.email,
        password: currentPassword,
      });

      if (signInErr) {
        setError("Current password is incorrect");
        return;
      }

      await updatePassword(newPassword);
      Alert.alert(
        "Password Updated",
        "Your password has been changed successfully.",
        [{ text: "OK", onPress: () => router.back() }]
      );
    } catch (err: any) {
      setError(err?.message || "Failed to update password");
    } finally {
      setIsReauthenticating(false);
    }
  };

  const submitting = isLoading || isReauthenticating;

  return (
    <SafeAreaView className="flex-1 bg-dark">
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
            label="Current password"
            placeholder="••••••••"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
          />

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
        <Button onPress={handleContinue} disabled={submitting} className="mb-8">
          {submitting ? "Updating..." : "Continue"}
        </Button>
      </View>
    </SafeAreaView>
  );
}
