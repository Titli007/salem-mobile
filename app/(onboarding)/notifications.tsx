import { View, Pressable, Image, Platform, ActivityIndicator } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ResponsiveText } from "@/components/shared";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import * as Notifications from "expo-notifications";
import { useUserStore } from "@/stores/userStore";
import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useCallback } from "react";
import { useNotificationToken } from "@/hooks/useNotificationToken";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { useSharingStore } from "@/stores/sharingStore";
import { useLockBoostStatus } from "@/hooks/useLockBoostStatus";
import { ensureOnboardingPath } from "@/utils/ensureOnboardingPath";
import { BRAND } from '@/constants/brand';

export const NOTIFICATION_VETO_KEY = "@neshama_notification_veto";

export default function NotificationsScreen() {
  const { scale, isCompactHeight } = useResponsiveLayout();
  const { setOnboardingData, user, onboardingData } = useUserStore();
  const { submitSharingInBackground } = useSharingStore();
  const { refetch: refetchLockBoostStatus } = useLockBoostStatus();
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(true);
  const [permissionStatus, setPermissionStatus] = useState<Notifications.PermissionStatus | null>(null);
  const [ctaMode, setCtaMode] = useState<"checking" | "decision" | "continue">("checking");
  const [shouldEnableNotifications, setShouldEnableNotifications] = useState(false);
  const [hasStartedReflectionGeneration, setHasStartedReflectionGeneration] = useState(false);
  const { registerToken } = useNotificationToken({
    userId: user?.id ?? null,
    isAuthenticated: !!user?.id,
    isReady: true,
  });
  const { protectNavigation } = useNavigationGuard();

  const refreshPermissionStatus = useCallback(async () => {
    setIsCheckingStatus(true);
    try {
      const { status } = await Notifications.getPermissionsAsync();
      setPermissionStatus(status);
      if (status === "granted") {
        setShouldEnableNotifications(true);
        setCtaMode("continue");
      } else {
        setShouldEnableNotifications(false);
        setCtaMode("decision");
      }
    } catch (error) {
      console.warn("[Notifications] Failed to check permission status", error);
      setPermissionStatus(null);
      setShouldEnableNotifications(false);
      setCtaMode("decision");
    } finally {
      setIsCheckingStatus(false);
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshPermissionStatus();
    }, [refreshPermissionStatus])
  );

  const handleAllowNotifications = async () => {
    if (isLoading) return;
    
    setIsLoading(true);
    
    try {
      let finalStatus: string;
      let canAskAgain = true;

      if (Platform.OS === "ios") {
        // On iOS, requestPermissionsAsync with explicit options is more reliable
        const result = await Notifications.requestPermissionsAsync({
          ios: {
            allowAlert: true,
            allowBadge: true,
            allowSound: true,
          },
        });
        finalStatus = result.status;
        canAskAgain = result.canAskAgain;

        if (finalStatus !== "granted" && !canAskAgain) {
          setOnboardingData({ notificationsEnabled: false });
          setShouldEnableNotifications(false);
          setCtaMode("continue");
          setIsLoading(false);
          return;
        }
      } else {
        // Keep original working logic for Android
        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        finalStatus = existingStatus;

        // Only ask if permissions have not already been determined
        if (existingStatus !== "granted") {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }

        if (finalStatus === "denied") {
          setOnboardingData({ notificationsEnabled: false });
          setShouldEnableNotifications(false);
          setCtaMode("continue");
          setIsLoading(false);
          return;
        }
      }

      const granted = finalStatus === "granted";
      if (granted) {
        setShouldEnableNotifications(true);
        setOnboardingData({ notificationsEnabled: true });
        setPermissionStatus("granted" as Notifications.PermissionStatus);
        setCtaMode("continue");
      } else {
        // Permission not granted but no error - treat as "maybe later"
        setShouldEnableNotifications(false);
        setOnboardingData({ notificationsEnabled: false });
        setCtaMode("continue");
      }

      setIsLoading(false);

    } catch (error) {
      setIsLoading(false);
      console.error("Error requesting notification permission:", error);
      setOnboardingData({ notificationsEnabled: false });
      setShouldEnableNotifications(false);
      setCtaMode("continue");
      setIsCheckingStatus(false);
    }
  };

  const handleMaybeLater = protectNavigation(async () => {
    if (isLoading) return;
    
    setIsLoading(true);
    
    setOnboardingData({ notificationsEnabled: false });

    // Store a persistent veto to prevent auto-prompting on app start
    try {
      await AsyncStorage.setItem(NOTIFICATION_VETO_KEY, "true");
    } catch (e) {
      console.error("Failed to save notification veto:", e);
    }

    setShouldEnableNotifications(false);
    setCtaMode("continue");
    
    // Create the selected Path after checkout, before leaving onboarding.
    await createOnboardingPathAfterPayment();

    // Generate reflection in background before navigating
    await generateReflectionInBackground();
    
    setIsLoading(false);

    router.replace("/(main)");
  });

  // Generate reflection in background - called after user makes notification choice
  const generateReflectionInBackground = async () => {
    if (hasStartedReflectionGeneration || !user?.id) {
      console.log("[Notifications] Skipping reflection generation - already started or no user");
      return;
    }

    setHasStartedReflectionGeneration(true);
    console.log("[Notifications] Starting background reflection generation");

    const voice = (onboardingData.voice as any) || "Liora";
    let attemptCount = 0;
    const maxAttempts = 5;

    const attemptGeneration = () => {
      console.log(`[Notifications] Background generation attempt ${attemptCount + 1}/${maxAttempts}`);

      submitSharingInBackground(user.id, voice, (reflectionId, error) => {
        if (error) {
          const isSubscriptionError = error.includes("subscription") || error.includes("402");

          if (isSubscriptionError && attemptCount < maxAttempts - 1) {
            attemptCount++;
            console.warn(`[Notifications] Subscription not synced, retrying (${attemptCount}/${maxAttempts})`);
            setTimeout(attemptGeneration, 2000);
          } else {
            console.error("[Notifications] Background generation failed:", error);
          }
        } else {
          console.log("[Notifications] Background reflection generated successfully:", reflectionId);
          refetchLockBoostStatus();
        }
      }, onboardingData.firstCheckIn || undefined);
    };

    // Start generation after a short delay
    setTimeout(attemptGeneration, 500);
  };

  const createOnboardingPathAfterPayment = async () => {
    await ensureOnboardingPath(onboardingData, {
      retries: 5,
      retryDelayMs: 2000,
      source: "Notifications",
    });
  };

  const handleContinue = protectNavigation(async () => {
    if (isLoading) return;

    setIsLoading(true);

    try {
      if (user?.id) {
        const { setHasCompletedFirstShare } = useUserStore.getState();
        setHasCompletedFirstShare(true);

        const { error: updateError } = await supabase
          .from("users")
          .update({ has_completed_first_share: true })
          .eq("id", user.id);

        if (updateError) {
          console.error("[Notifications] Failed to update has_completed_first_share:", updateError);
        } else {
          console.log("[Notifications] Successfully marked first share as complete");
        }
      }

      if (shouldEnableNotifications) {
        setOnboardingData({ notificationsEnabled: true });

        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            name: "default",
            importance: Notifications.AndroidImportance.MAX,
          });
        }

        try {
          await registerToken();
        } catch (error) {
          console.error("[Notifications] Failed to register push token:", error);
        }
      } else {
        setOnboardingData({ notificationsEnabled: false });
      }

      // Create the selected Path after checkout, before leaving onboarding.
      await createOnboardingPathAfterPayment();

      // Generate reflection in background before navigating
      await generateReflectionInBackground();

      router.replace("/(main)");
    } catch (error) {
      console.error("[Notifications] Failed to continue onboarding:", error);
      setIsLoading(false);
    }
  });

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6">
        {/* Header */}
        <View
          className="flex-row items-center justify-between"
          style={{ marginTop: 24 }}
        >
          <Pressable onPress={() => router.replace("/(main)")}>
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
          className="text-peach font-young-serif"
          style={{
            lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
            marginTop: 24,
          }}
        >
          Would you like {BRAND.name} to gently remind you when your next reflection
          is ready?
        </ResponsiveText>

        {/* Info Card - positioned after title */}
        <View
          className="bg-night flex-row items-center"
          style={{
            minHeight: isCompactHeight ? 104 : 126,
            borderRadius: 30,
            paddingHorizontal: 24,
            paddingVertical: scale({ compact: 18, regular: 24, wide: 24 }),
            gap: 24,
            marginTop: isCompactHeight ? 24 : 40,
          }}
        >
          <Image
            source={require("@/assets/icons/Notification.png")}
            style={{ width: 40, height: 40 }}
            resizeMode="contain"
          />
          <ResponsiveText
            size="xlarge"
            className="text-light font-bricolage flex-1"
            style={{
              lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
            }}
          >
            Like a quiet knock at your door — your soul's light is waiting.
          </ResponsiveText>
        </View>

        {/* Spacer - pushes buttons to bottom */}
        <View className="flex-1" />

        {ctaMode === "checking" || isCheckingStatus ? (
          <View className="items-center pb-12 pt-6">
            <ActivityIndicator size="large" color="#F5D5C8" />
            <ResponsiveText
              size="body"
              className="text-light mt-4 font-bricolage"
            >
              Checking notification status...
            </ResponsiveText>
          </View>
        ) : ctaMode === "decision" ? (
          <OnboardingFooter
            primaryLabel="Allow notifications"
            onPrimaryPress={handleAllowNotifications}
            primaryDisabled={isLoading}
            primaryLoading={isLoading}
            secondaryLabel="Maybe later"
            onSecondaryPress={handleMaybeLater}
            secondaryPlacement="above"
          />
        ) : (
          <OnboardingFooter
            primaryLabel="Continue"
            onPrimaryPress={handleContinue}
            primaryDisabled={isLoading}
            primaryLoading={isLoading}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
