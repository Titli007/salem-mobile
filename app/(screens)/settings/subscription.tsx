/**
 * Subscription Settings Screen
 *
 * Displays current subscription info and allows user to:
 * - View current plan and renewal date
 * - Cancel subscription (opens platform management)
 * - Change subscription (navigates to pricing)
 */

import {
  View,
  Pressable,
  Modal,
  ActivityIndicator,
  Alert,
  AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState, useEffect, useCallback } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useSubscription } from "@/hooks/useSubscription";
import { subscriptionService } from "@/services/subscriptionService";

/**
 * Format ISO date string to display format (MM/DD/YYYY)
 */
function formatDate(isoDate: string | null): string {
  if (!isoDate) return "N/A";
  try {
    const date = new Date(isoDate);
    return date.toLocaleDateString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
    });
  } catch {
    return "N/A";
  }
}

/**
 * Get plan display name from subscription type
 */
function getPlanDisplayName(type: "monthly" | "yearly" | null): string {
  if (type === "yearly") return "Yearly";
  if (type === "monthly") return "Monthly";
  return "No Plan";
}

/**
 * Get plan description from subscription type
 */
function getPlanDescription(type: "monthly" | "yearly" | null): string {
  if (type === "yearly") return "Your journey for the full year.";
  if (type === "monthly") return "Flexible monthly plan.";
  return "No active subscription.";
}

/**
 * Get period label from subscription type
 */
function getPeriodLabel(type: "monthly" | "yearly" | null): string {
  if (type === "yearly") return "/year";
  return "/month";
}

export default function SubscriptionSettingsScreen() {
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isOpeningManagement, setIsOpeningManagement] = useState(false);
  const { scale } = useResponsiveLayout();

  const {
    hasActiveSubscription,
    activeSubscriptionType,
    expirationDate,
    willRenew,
    isLoading,
    isBackendRefreshed,
    error,
    refresh,
    refreshBackendStatus,
    getMonthlyPackage,
    getYearlyPackage,
    formatPrice,
    fetchOfferings,
  } = useSubscription();

  // Fetch fresh data on mount
  useEffect(() => {
    refresh();
    refreshBackendStatus();
    fetchOfferings();
  }, [refresh, refreshBackendStatus, fetchOfferings]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        refreshBackendStatus();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [refreshBackendStatus]);

  // Get price based on current plan type
  const currentPackage =
    activeSubscriptionType === "yearly"
      ? getYearlyPackage()
      : getMonthlyPackage();
  const currentPrice = formatPrice(currentPackage) || (
    activeSubscriptionType === "yearly" ? "$85.99" : "$12.99"
  );

  const handleBack = useCallback(() => {
    router.back();
  }, []);

  const handleCancelSubscription = useCallback(() => {
    setShowCancelModal(true);
  }, []);

  const handleConfirmCancel = useCallback(async () => {
    setShowCancelModal(false);
    setIsOpeningManagement(true);

    try {
      const success = await subscriptionService.openManageSubscriptions();
      if (!success) {
        Alert.alert(
          "Unable to Open",
          "We couldn't open subscription management. Please go to your device's Settings > Subscriptions to manage your subscription.",
          [{ text: "OK" }]
        );
      }
    } catch (error) {
      console.error("[SubscriptionSettings] Failed to open management:", error);
      Alert.alert(
        "Error",
        "Something went wrong. Please try again or go to your device's Settings to manage subscriptions.",
        [{ text: "OK" }]
      );
    } finally {
      setIsOpeningManagement(false);
    }
  }, []);

  const handleStaySubscribed = useCallback(() => {
    setShowCancelModal(false);
  }, []);

  const handleChangeSubscription = useCallback(() => {
    router.push("/(paywall)/renew");
  }, []);

  const cardRadius = scale({ compact: 18, regular: 20, wide: 24 });

  if (!isBackendRefreshed) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#95DCFF" />
        <ResponsiveText size="body" className="text-light mt-4 font-bricolage">
          Syncing your subscription...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  // Show loading state
  if (isLoading && !hasActiveSubscription) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#95DCFF" />
        <ResponsiveText size="body" className="text-light mt-4 font-bricolage">
          Loading subscription...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  // Show error state
  if (error && !hasActiveSubscription) {
    return (
      <SafeAreaView className="flex-1 bg-dark px-6">
        <View className="mt-4">
          <ScreenHeader title="Subscription" onBackPress={handleBack} centerTitle />
        </View>
        <View className="flex-1 items-center justify-center">
          <ResponsiveText size="body" className="text-light text-center font-bricolage mb-4">
            Unable to load subscription info.
          </ResponsiveText>
          <Button onPress={refresh}>Try Again</Button>
        </View>
      </SafeAreaView>
    );
  }

  // No active subscription
  if (!hasActiveSubscription) {
    return (
      <SafeAreaView className="flex-1 bg-dark px-6">
        <View className="mt-4">
          <ScreenHeader title="Subscription" onBackPress={handleBack} centerTitle />
        </View>
        <View className="flex-1 items-center justify-center">
          <ResponsiveText
            size="subheading"
            className="text-light text-center font-bricolage mb-4"
          >
            No active subscription
          </ResponsiveText>
          <ResponsiveText size="body" className="text-light/70 text-center font-bricolage mb-8">
            Subscribe to access all features
          </ResponsiveText>
          <Button onPress={handleChangeSubscription}>View Plans</Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader title="Subscription" onBackPress={handleBack} centerTitle />

        {/* Subscription Card */}
        <View
          className="bg-night p-4"
          style={{ borderRadius: cardRadius, gap: 16 }}
        >
          {/* Plan Info */}
          <View style={{ gap: 8 }}>
            <ResponsiveText
              size="subheading"
              className="text-light font-bricolage-bold"
            >
              Your Plan
            </ResponsiveText>
            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.31}
            >
              {willRenew
                ? `Will renew on ${formatDate(expirationDate)}.`
                : `Expires on ${formatDate(expirationDate)}. Will not renew.`}
            </ResponsiveText>
          </View>

          {/* Plan Chip */}
          <View
            className="bg-night border border-peach flex-row items-center justify-between"
            style={{ borderRadius: 16, padding: 16 }}
          >
            {/* Left side - Plan details */}
            <View>
              <ResponsiveText
                size="xlarge"
                className="text-peach font-bricolage-semibold"
              >
                {getPlanDisplayName(activeSubscriptionType)}
              </ResponsiveText>
              <ResponsiveText
                size="small"
                className="text-light font-bricolage"
              >
                {getPlanDescription(activeSubscriptionType)}
              </ResponsiveText>
            </View>

            {/* Right side - Price */}
            <View className="flex-row items-center" style={{ gap: 2 }}>
              <ResponsiveText
                size="heading"
                className="text-sky font-bricolage-semibold"
                lineHeightRatio={1.29}
              >
                {currentPrice}
              </ResponsiveText>
              <ResponsiveText
                size="caption"
                className="text-light font-bricolage"
                lineHeightRatio={1.33}
              >
                {getPeriodLabel(activeSubscriptionType)}
              </ResponsiveText>
            </View>
          </View>
        </View>

        {/* Spacer */}
        <View className="flex-1" />

        {/* Cancel Subscription Link */}
        <Pressable
          onPress={handleCancelSubscription}
          disabled={isOpeningManagement}
          className="items-center mb-4"
        >
          {isOpeningManagement ? (
            <ActivityIndicator size="small" color="#95DCFF" />
          ) : (
            <ResponsiveText
              size="subheading"
              className="text-sky font-bricolage"
            >
              Cancel subscription
            </ResponsiveText>
          )}
        </Pressable>

        {/* Change Subscription Button */}
        <Button onPress={handleChangeSubscription} className="mb-8">
          Change subscription
        </Button>
      </View>

      {/* Cancel Subscription Modal */}
      <Modal
        visible={showCancelModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCancelModal(false)}
      >
        <View className="flex-1 bg-dark/75 justify-end">
          <View
            className="bg-night border border-sky"
            style={{
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              padding: 24,
              gap: 16,
            }}
          >
            {/* Header Row */}
            <View className="flex-row items-start" style={{ gap: 16 }}>
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage-bold flex-1"
              >
                Are you sure you want to go?
              </ResponsiveText>
              <Pressable onPress={() => setShowCancelModal(false)}>
                <Ionicons name="close" size={24} color="#F4F6FF" />
              </Pressable>
            </View>

            {/* Description */}
            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.31}
            >
              You will lose access to stories, insight, and a gentle practice to
              support your inner life.
            </ResponsiveText>

            {/* Info about where cancellation happens */}
            <ResponsiveText
              size="small"
              className="text-light/70 font-bricolage"
            >
              You'll be taken to your device's subscription settings to complete
              the cancellation.
            </ResponsiveText>

            {/* Cancel Subscription Link */}
            <Pressable onPress={handleConfirmCancel} className="items-center">
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage"
              >
                Cancel subscription
              </ResponsiveText>
            </Pressable>

            {/* Stay Button */}
            <Button onPress={handleStaySubscribed}>
              Stay and continue journey
            </Button>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
