import React from "react";
import { View, Pressable } from "react-native";
import { router } from "expo-router";
import { useSubscription } from "@/hooks/useSubscription";
import { ResponsiveText } from "@/components/shared";

export function SubscriptionExpiredBanner() {
  const { hasActiveSubscription, backendStatus, isLoading } = useSubscription();

  // If loading or has active subscription, don't show
  if (isLoading || hasActiveSubscription) return null;

  // If we have a backend status but it's invalid (expired), show banner
  // OR if we have no backend status at all (and no active sub), show banner
  // This covers:
  // 1. Expired subscription
  // 2. Cancelled subscription
  // 3. Payment failed
  const isExpired = backendStatus && !backendStatus.isValid;
  const noSubscription = !backendStatus && !hasActiveSubscription;

  if (!isExpired && !noSubscription) return null;

  return (
    <View className="mt-1 mb-4">
      <View className="flex flex-row items-center">
        {/* Neutral text replaces the red alert language */}
        <ResponsiveText size="small" className="text-slate-500 font-normal">
          Subscription ended.{" "}
        </ResponsiveText>

        {/* Subtle inline button with a simple underline indicator */}
        <Pressable
          onPress={() => router.push("/(paywall)/renew")}
          className="active:opacity-60 transition-opacity ml-1"
        >
          <ResponsiveText size="small" className="text-slate-400 font-bold border-b border-slate-700">
            Renew
          </ResponsiveText>
        </Pressable>
      </View>
    </View>
  );
}
