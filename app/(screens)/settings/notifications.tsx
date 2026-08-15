import { View, Pressable, Platform, ActivityIndicator, Alert, Linking, AppState, AppStateStatus } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import * as Notifications from "expo-notifications";
import { useUserStore } from "@/stores/userStore";
import { notificationService } from "@/services/notificationService";
import { authService } from "@/services/authService";

const STORAGE_KEY = "@neshama_notification_settings";

type NotificationSetting = {
  id: string;
  label: string;
  description: string;
};

const notificationSettings: NotificationSetting[] = [
  {
    id: "reflection_ready",
    label: "Reflection Ready",
    description: "Push notification when a new reflection finishes processing.",
  },
  {
    id: "practice_reminder",
    label: "Practice Reminder",
    description: "Local reminder scheduled on your device.",
  },
];

const defaultSettings: Record<string, boolean> = {
  reflection_ready: true,
  practice_reminder: true,
};

// Custom Toggle Component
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
      onPress={onToggle}
      disabled={disabled}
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

export default function NotificationsSettingsScreen() {
  const user = useUserStore((s) => s.user);
  const [settings, setSettings] = useState<Record<string, boolean>>(defaultSettings);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<Notifications.PermissionStatus | null>(null);
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [isToggling, setIsToggling] = useState(false);

  const checkPermissions = useCallback(async () => {
    const { status, canAskAgain: nextCanAskAgain } = await Notifications.getPermissionsAsync();
    setPermissionStatus(status);
    setCanAskAgain(nextCanAskAgain ?? true);
  }, []);

  // Load saved settings and check permissions on mount
  useEffect(() => {
    const init = async () => {
      try {
        await checkPermissions();
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved) {
          setSettings(JSON.parse(saved));
        }
      } catch (error) {
        console.error("Failed to load notification settings:", error);
      } finally {
        setIsLoading(false);
      }
    };
    init();

    // Re-check permissions when app comes automatically to foreground (after returning from settings)
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState === "active") {
        checkPermissions();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [checkPermissions]);

  const isPermissionGranted = permissionStatus === "granted";

  const persistSettings = useCallback(
    async (nextSettings: Record<string, boolean>) => {
      setIsSaving(true);
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextSettings));

        if (Platform.OS === "android") {
          if (nextSettings.practice_reminder) {
            await Notifications.setNotificationChannelAsync("practice_reminders", {
              name: "Practice Reminders",
              importance: Notifications.AndroidImportance.MAX,
              vibrationPattern: [0, 250, 250, 250],
              lightColor: "#F5D5C8",
              sound: "default",
            });
          } else {
            await Notifications.deleteNotificationChannelAsync("practice_reminders");
          }
        }
      } catch (error) {
        console.error("Failed to save notification settings:", error);
      } finally {
        setIsSaving(false);
      }
    },
    [],
  );

  const toggleSetting = async (id: string) => {
    if (isToggling) return;

    const currentValue = isPermissionGranted ? settings[id] : false;
    const nextValue = !currentValue;
    setIsToggling(true);

    if (!nextValue) {
      const updatedSettings = {
        ...settings,
        [id]: nextValue,
      };
      setSettings(updatedSettings);
      await persistSettings(updatedSettings);
      setIsToggling(false);
      return;
    }

    if (isPermissionGranted) {
      const updatedSettings = {
        ...settings,
        [id]: nextValue,
      };
      setSettings(updatedSettings);
      await persistSettings(updatedSettings);
      setIsToggling(false);
      return;
    }

    if (permissionStatus === "denied" && !canAskAgain) {
      Alert.alert(
        "Notifications blocked",
        "Enable notifications from system settings to turn this on.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ],
      );
      setIsToggling(false);
      return;
    }

    try {
      const { status, canAskAgain: nextCanAskAgain } = await Notifications.requestPermissionsAsync();
      setPermissionStatus(status);
      setCanAskAgain(nextCanAskAgain ?? true);

      if (status === "granted") {
        const updatedSettings = {
          ...settings,
          [id]: nextValue,
        };
        setSettings(updatedSettings);
        await persistSettings(updatedSettings);

        // Register the push token immediately now that permission was just
        // granted, so the server gets push_token + push_enabled + platform at
        // once — rather than waiting for usePushTokenWatcher's next foreground/
        // interval tick. (OS-settings re-enables are still caught by the watcher.)
        if (user?.id) {
          try {
            const token = await notificationService.registerForPushNotifications(true);
            if (token) await authService.updatePushToken(user.id, token);
          } catch (e) {
            console.warn("[notifications] register-on-grant failed", e);
          }
        }
      } else {
        Alert.alert(
          "Notifications denied",
          "Please allow notifications in Settings to enable this.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() },
          ],
        );
      }
    } catch (error) {
      console.error("Failed to request notification permission:", error);
      Alert.alert("Error", "Unable to request notification permission right now.");
    } finally {
      setIsToggling(false);
    }
  };
  const handleBack = () => {
    router.back();
  };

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
          title="Notifications"
          onBackPress={handleBack}
          centerTitle
        />

        {/* Notification Cards */}
        <View style={{ gap: 16 }}>
          {notificationSettings.map((setting) => (
            <View
              key={setting.id}
              className="bg-night p-4"
              style={{ borderRadius: 20, gap: 20 }}
            >
              <View className="flex-row items-center" style={{ gap: 20 }}>
                {/* Text Content */}
                <View className="flex-1" style={{ gap: 4 }}>
                  <ResponsiveText size="subheading" className="text-light font-bricolage-bold">
                    {setting.label}
                  </ResponsiveText>
                  {/* <Text className="text-light text-base font-bricolage" style={{ lineHeight: 19 }}>
                    {setting.description}
                  </Text> */}
                </View>

                {/* Toggle */}
                <Toggle
                  value={isPermissionGranted ? settings[setting.id] : false}
                  onToggle={() => toggleSetting(setting.id)}
                  disabled={isToggling || isSaving}
                />
              </View>
            </View>
          ))}
        </View>

        {/* Spacer */}
        <View className="flex-1" />
      </View>

      {/* Loading Overlay */}
      {(isToggling || isSaving) && (
        <View
          className="absolute inset-0 items-center justify-center z-50"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: "rgba(28, 31, 51, 0.7)",
            elevation: 10,
          }}
        >
          <ActivityIndicator size="large" color="#F5D5C8" />
          <ResponsiveText size="body" className="text-light mt-4 font-bricolage">
            Updating...
          </ResponsiveText>
        </View>
      )}
    </SafeAreaView>
  );
}
