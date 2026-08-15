/**
 * useSubscription Hook
 *
 * Provides subscription state and actions to components.
 * Combines subscriptionStore with computed values for easy access.
 */

import { useMemo, useCallback, useEffect } from "react";
import {
  useSubscriptionStore,
  selectHasActiveSubscription,
  selectActiveSubscriptionType,
  selectIsTrialEligible,
  selectExpirationDate,
  selectWillRenew,
} from "@/stores/subscriptionStore";
import type { PurchasesPackage } from "@/types";
import { useUserStore } from "@/stores/userStore";

export function useSubscription() {
  // State from store with individual selectors for stability
  const offerings = useSubscriptionStore((s) => s.offerings);
  const customerInfo = useSubscriptionStore((s) => s.customerInfo);
  const backendStatus = useSubscriptionStore((s) => s.backendStatus);
  const trialEligibility = useSubscriptionStore((s) => s.trialEligibility);
  const isLoading = useSubscriptionStore((s) => s.isLoading);
  const _hasHydrated = useSubscriptionStore((s) => s._hasHydrated);
  const isRefreshed = useSubscriptionStore((s) => s.isRefreshed);
  const isBackendRefreshed = useSubscriptionStore((s) => s.isBackendRefreshed);
  const error = useSubscriptionStore((s) => s.error);
  const subscribeToRealtimeUpdates = useSubscriptionStore((s) => s.subscribeToRealtimeUpdates);
  const resubscribeRealtimeUpdates = useSubscriptionStore((s) => s.resubscribeRealtimeUpdates);
  const unsubscribeFromRealtimeUpdates = useSubscriptionStore((s) => s.unsubscribeFromRealtimeUpdates);
  const userId = useUserStore((s) => s.user?.id ?? null);

  // Actions
  const fetchOfferings = useSubscriptionStore((s) => s.fetchOfferings);
  const purchase = useSubscriptionStore((s) => s.purchase);
  const restore = useSubscriptionStore((s) => s.restore);
  const refresh = useSubscriptionStore((s) => s.refresh);
  const refreshBackendStatus = useSubscriptionStore((s) => s.refreshBackendStatus);
  const clearError = useSubscriptionStore((s) => s.clearError);
  const reset = useSubscriptionStore((s) => s.reset);

  // Computed values using selectors
  const hasActiveSubscription = useMemo(
    () => selectHasActiveSubscription({ customerInfo, backendStatus } as any),
    [customerInfo, backendStatus]
  );

  const activeSubscriptionType = useMemo(
    () => selectActiveSubscriptionType({ customerInfo, backendStatus } as any),
    [customerInfo, backendStatus]
  );

  const isTrialEligible = useMemo(
    () =>
      selectIsTrialEligible({
        customerInfo,
        backendStatus,
        trialEligibility,
      } as any),
    [customerInfo, backendStatus, trialEligibility]
  );

  const expirationDate = useMemo(
    () => selectExpirationDate({ customerInfo, backendStatus } as any),
    [customerInfo, backendStatus]
  );

  const willRenew = useMemo(
    () => selectWillRenew({ customerInfo, backendStatus } as any),
    [customerInfo, backendStatus]
  );

  // Keep subscription UI in sync with backend changes
  useEffect(() => {
    if (!userId) {
      unsubscribeFromRealtimeUpdates();
      return;
    }

    subscribeToRealtimeUpdates(userId);

    return () => {
      unsubscribeFromRealtimeUpdates();
    };
  }, [userId, subscribeToRealtimeUpdates, unsubscribeFromRealtimeUpdates]);

  // Helper to check if user can upgrade to yearly
  const canUpgradeToYearly = useMemo(
    () => hasActiveSubscription && activeSubscriptionType === "monthly",
    [hasActiveSubscription, activeSubscriptionType]
  );

  // Get specific packages from offerings with robust fallback logic
  const getMonthlyPackage = useCallback((): PurchasesPackage | undefined => {
    // 1. Try current offering (standard practice)
    const currentPackages = offerings?.current?.availablePackages;
    if (currentPackages) {
      const pkg = currentPackages.find(
        (p: PurchasesPackage) =>
          p.packageType === "MONTHLY" ||
          p.product.identifier.toLowerCase().includes("monthly") ||
          p.product.identifier === "neshama_monthly" ||
          p.product.identifier === "neshama_monthly:monthly-base" ||
          p.product.identifier === "shalem_monthly" ||
          p.product.identifier === "shalem_monthly:monthly-base" ||
          p.product.identifier === "shalem_premium_monthly" ||
          p.product.identifier === "shalem_premium_monthly:monthly-base"
      );
      if (pkg) return pkg;
    }

    // 2. Fallback: Search all offerings (useful if 'current' is not set in dashboard)
    if (offerings?.all) {
      for (const offeringId in offerings.all) {
        const pkg = offerings.all[offeringId].availablePackages.find(
          (p: PurchasesPackage) =>
            p.packageType === "MONTHLY" ||
            p.product.identifier.toLowerCase().includes("monthly") ||
            p.product.identifier === "neshama_monthly" ||
            p.product.identifier === "neshama_monthly:monthly-base" ||
            p.product.identifier === "shalem_monthly" ||
            p.product.identifier === "shalem_monthly:monthly-base" ||
            p.product.identifier === "shalem_premium_monthly" ||
            p.product.identifier === "shalem_premium_monthly:monthly-base"
        );
        if (pkg) return pkg;
      }
    }

    return undefined;
  }, [offerings]);

  const getYearlyPackage = useCallback((): PurchasesPackage | undefined => {
    // 1. Try current offering
    const currentPackages = offerings?.current?.availablePackages;
    if (currentPackages) {
      const pkg = currentPackages.find(
        (p: PurchasesPackage) =>
          p.packageType === "ANNUAL" ||
          p.product.identifier.toLowerCase().includes("yearly") ||
          p.product.identifier.toLowerCase().includes("annual") ||
          p.product.identifier === "neshama_yearly" ||
          p.product.identifier === "neshama_yearly:yearly-base" ||
          p.product.identifier === "shalem_yearly" ||
          p.product.identifier === "shalem_yearly:yearly-base" ||
          p.product.identifier === "shalem_premium_yearly" ||
          p.product.identifier === "shalem_premium_yearly:yearly-base"
      );
      if (pkg) return pkg;
    }

    // 2. Fallback: Search all offerings
    if (offerings?.all) {
      for (const offeringId in offerings.all) {
        const pkg = offerings.all[offeringId].availablePackages.find(
          (p: PurchasesPackage) =>
            p.packageType === "ANNUAL" ||
            p.product.identifier.toLowerCase().includes("yearly") ||
            p.product.identifier.toLowerCase().includes("annual") ||
            p.product.identifier === "neshama_yearly" ||
            p.product.identifier === "neshama_yearly:yearly-base" ||
            p.product.identifier === "shalem_yearly" ||
            p.product.identifier === "shalem_yearly:yearly-base" ||
            p.product.identifier === "shalem_premium_yearly" ||
            p.product.identifier === "shalem_premium_yearly:yearly-base"
        );
        if (pkg) return pkg;
      }
    }

    return undefined;
  }, [offerings]);

  // Get package by type
  const getPackageByType = useCallback(
    (type: "monthly" | "yearly"): PurchasesPackage | undefined => {
      return type === "monthly" ? getMonthlyPackage() : getYearlyPackage();
    },
    [getMonthlyPackage, getYearlyPackage]
  );

  // Format price for display
  const formatPrice = useCallback((pkg: PurchasesPackage | undefined): string => {
    if (!pkg) return "";
    return pkg.product.priceString;
  }, []);

  return {
    // State
    offerings,
    customerInfo,
    backendStatus,
    trialEligibility,
    isLoading,
    isHydrated: _hasHydrated,
    isRefreshed,
    isBackendRefreshed,
    error,

    // Computed values
    hasActiveSubscription,
    activeSubscriptionType,
    isTrialEligible,
    expirationDate,
    willRenew,
    canUpgradeToYearly,

    // Actions
    fetchOfferings,
    purchase,
    restore,
    refresh,
    refreshBackendStatus,
    resubscribeRealtimeUpdates,
    clearError,
    reset,

    // Helpers
    getMonthlyPackage,
    getYearlyPackage,
    getPackageByType,
    formatPrice,
    trialEligibilityMap: trialEligibility,
  };
}

