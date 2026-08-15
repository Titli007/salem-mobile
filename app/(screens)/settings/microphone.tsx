import {
  View,
  Pressable,
  Alert,
  Linking,
  ActivityIndicator,
  AppState,
  AppStateStatus,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState, useEffect, useCallback } from "react";
import { Audio } from "expo-av";
import { Button } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useUserStore } from "@/stores/userStore";

type AudioPermissionStatus = "undetermined" | "granted" | "denied";

const permissionTitles: Record<AudioPermissionStatus, string> = {
  granted: "Microphone access granted",
  denied: "Microphone access denied",
  undetermined: "Microphone access not requested",
};

const permissionDescriptions: Record<AudioPermissionStatus, string> = {
  granted: "You can use voice input to share how you feel.",
  denied: "Microphone is blocked. Enable it in Settings to use voice input.",
  undetermined:
    "Flip the switch below to ask for microphone access. We only listen to your voice while you speak.",
};

function Toggle({
  value,
  onToggle,
  disabled = false,
}: {
  value: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const canShowActive = value && !disabled;

  return (
    <Pressable
      disabled={disabled}
      onPress={onToggle}
      className="bg-light border border-light"
      style={{
        width: 80,
        height: 34,
        borderRadius: 26,
        paddingHorizontal: 8,
        paddingVertical: 6,
        flexDirection: "row",
        justifyContent: canShowActive ? "flex-end" : "flex-start",
        alignItems: "center",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <ResponsiveText
        size="caption"
        style={{
          position: "absolute",
          width: "auto",
          textAlign: canShowActive ? "left" : "right",
          left: canShowActive ? 12 : undefined,
          right: canShowActive ? undefined : 12,
          color: "#0F1427",
          fontWeight: "600",
          textTransform: "uppercase",
        }}
      >
        {value ? "ON" : "OFF"}
      </ResponsiveText>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: value ? "#95DCFF" : "#9195A7",
          borderWidth: 1,
          borderColor: "#1C1F33",
        }}
      />
    </Pressable>
  );
}

export default function MicrophoneSettingsScreen() {
  const { onboardingData, setOnboardingData } = useUserStore();
  const [permissionStatus, setPermissionStatus] = useState<AudioPermissionStatus>("undetermined");
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  // Subtle, non-blocking flag for the silent foreground re-check (AppState
  // 'change' → 'active'). Unlike `isLoading` it does NOT replace the screen —
  // it just drives a small inline spinner next to the toggle so the user sees
  // the permission state is being refreshed after returning from Settings.
  const [isRechecking, setIsRechecking] = useState(false);

  const isVoicePreferred = onboardingData.sharingPreference === "speak";

  const checkPermission = useCallback(async () => {
    try {
      const response = await Audio.getPermissionsAsync();
      setPermissionStatus(response.status as AudioPermissionStatus);
      setCanAskAgain(response.canAskAgain ?? true);
    } catch (error) {
      console.error("Failed to fetch microphone permission:", error);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      await checkPermission();
      setIsLoading(false);
    };

    init();
  }, [checkPermission]);

  useEffect(() => {
    // Only auto-switch to text when the OS permission is DEFINITIVELY
    // blocked (user went to iOS Settings and revoked). A transient
    // "denied" — common during cold start on iOS Simulator and during
    // the first-render gap before `Audio.getPermissionsAsync()` resolves
    // — would otherwise persistently flip `sharingPreference` to
    // "write", causing the recording screen's product-level mic gate to
    // alert on every reload even when permission is granted.
    if (
      !isLoading &&
      permissionStatus === "denied" &&
      canAskAgain === false &&
      isVoicePreferred
    ) {
      setOnboardingData({ microphoneEnabled: false, sharingPreference: "write" });
    }
  }, [isLoading, permissionStatus, canAskAgain, isVoicePreferred, setOnboardingData]);

  useEffect(() => {
    if (
      !isLoading &&
      onboardingData.microphoneEnabled &&
      permissionStatus === "granted" &&
      !isVoicePreferred
    ) {
      setOnboardingData({ microphoneEnabled: true, sharingPreference: "speak" });
    }
  }, [
    isLoading,
    onboardingData.microphoneEnabled,
    permissionStatus,
    isVoicePreferred,
    setOnboardingData,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "active") {
        // Subtle inline loader while the foreground permission re-check runs;
        // doesn't block the screen.
        setIsRechecking(true);
        void checkPermission().finally(() => setIsRechecking(false));
      }
    });

    return () => subscription.remove();
  }, [checkPermission]);

  const getCurrentPreferenceText = () => (isVoicePreferred ? "speak" : "write");

  const handleBack = () => {
    router.back();
  };

  const handleToggle = useCallback(async () => {
    if (isToggling) return;

    const wantsVoice = !isVoicePreferred;
    setIsToggling(true);

    if (!wantsVoice) {
      setOnboardingData({ microphoneEnabled: false, sharingPreference: "write" });
      setIsToggling(false);
      return;
    }

    if (permissionStatus === "granted") {
      setOnboardingData({ microphoneEnabled: true, sharingPreference: "speak" });
      setIsToggling(false);
      return;
    }

    if (permissionStatus === "denied" && !canAskAgain) {
      Alert.alert(
        "Microphone blocked",
        "Microphone access is blocked. Open Settings to re-enable voice input.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ]
      );
      setIsToggling(false);
      return;
    }

    try {
      const response = await Audio.requestPermissionsAsync();
      setPermissionStatus(response.status as AudioPermissionStatus);
      setCanAskAgain(response.canAskAgain ?? true);

      if (response.status === "granted") {
        setOnboardingData({ microphoneEnabled: true, sharingPreference: "speak" });
      } else {
        Alert.alert(
          "Microphone denied",
          "Please allow microphone access to use voice input or keep the toggle off to switch to text.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch (error) {
      console.error("Failed to request microphone permission:", error);
      Alert.alert("Error", "Unable to request microphone access right now. Try again soon.");
    } finally {
      setIsToggling(false);
    }
  }, [isToggling, isVoicePreferred, permissionStatus, canAskAgain, setOnboardingData]);

  const infoText = isVoicePreferred
    ? "Voice input is active. We only listen while you are speaking, nothing is stored."
    : "Switch the toggle on to try voice input. You can always switch back to text if it does not feel right.";

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#F5D5C8" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader
          title="Microphone"
          onBackPress={handleBack}
          centerTitle
        />
{/* 
        <View className="bg-night p-4 mb-4 rounded-2xl" style={{ gap: 6 }}>
          <Text className="text-sky text-lg font-bricolage-semibold" style={{ lineHeight: 22 }}>
            {permissionTitles[permissionStatus]}
          </Text>
          <Text className="text-light text-base font-bricolage" style={{ lineHeight: 21 }}>
            {permissionDescriptions[permissionStatus]}
          </Text>
        </View> */}

        <View className="bg-night p-4 rounded-2xl flex-row items-center justify-between" style={{ gap: 16 }}>
          <View className="flex-1" style={{ gap: 8 }}>
            <ResponsiveText
              size="subheading"
              className="text-light font-bricolage-bold"
            >
              Voice input
            </ResponsiveText>
            {/* <Text className="text-light/70 text-sm font-bricolage" style={{ lineHeight: 20 }}>
              {infoText}
            </Text> */}
          </View>
          <View className="flex-row items-center" style={{ gap: 8 }}>
            {isRechecking ? (
              <ActivityIndicator size="small" color="#95DCFF" />
            ) : null}
            <Toggle value={isVoicePreferred} onToggle={handleToggle} disabled={isToggling} />
          </View>
        </View>

        {/* <Text className="text-light/70 text-base font-bricolage mt-4" style={{ lineHeight: 21 }}>
          Current preference: {getCurrentPreferenceText()}
        </Text> */}

        <View className="flex-1" />

        {/* {permissionStatus === "denied" && !canAskAgain ? (
          <Button
            onPress={() => Linking.openSettings()}
            className="mb-8"
          >
            Open Settings
          </Button>
        ) : (
          <Button onPress={handleBack} className="mb-8" disabled={isToggling}>
            Save
          </Button>
        )} */}
      </View>
    </SafeAreaView>
  );
}
