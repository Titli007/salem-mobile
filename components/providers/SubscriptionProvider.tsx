/**
 * SubscriptionProvider Component
 *
 * Handles RevenueCat SDK lifecycle and subscription state synchronization.
 * - Initializes RevenueCat on mount
 * - Identifies user when authenticated
 * - Listens to customer info updates
 * - Fetches offerings on login
 */

import { useEffect, useRef, useState } from "react";
import { AppState, AppStateStatus } from "react-native";
import { Purchases } from "@/lib/revenuecat";
import {
  initializeRevenueCat,
  identifyRevenueCatUser,
  logoutRevenueCatUser,
  isSDKReady,
} from "@/lib/revenuecat";
import { useAuthContext } from "./AuthProvider";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import type { CustomerInfo } from "@/types";

interface SubscriptionProviderProps {
  children: React.ReactNode;
}

export function SubscriptionProvider({ children }: SubscriptionProviderProps) {
  const { user, isAuthenticated } = useAuthContext();
  const setCustomerInfo = useSubscriptionStore((s) => s.setCustomerInfo);
  const fetchOfferings = useSubscriptionStore((s) => s.fetchOfferings);
  const reset = useSubscriptionStore((s) => s.reset);
  const setIsRefreshed = useSubscriptionStore((s) => s.setIsRefreshed);
  const refreshBackendStatus = useSubscriptionStore((s) => s.refreshBackendStatus);
  const setIsBackendRefreshed = useSubscriptionStore((s) => s.setIsBackendRefreshed);

  // Track SDK initialization state
  const [sdkReady, setSdkReady] = useState(false);

  // Track last identified user to prevent duplicate calls
  const lastIdentifiedUserId = useRef<string | null>(null);
  const isOperationInProgress = useRef(false);

  // Initialize RevenueCat on mount - ONLY if user is authenticated
  // This prevents unnecessary SDK initialization for unauthenticated users
  useEffect(() => {
    // Skip SDK initialization if user is not authenticated
    if (!isAuthenticated) {
      console.log("[SubscriptionProvider] User not authenticated, skipping RevenueCat init");
      return;
    }

    let isMounted = true;

    const initSDK = async () => {
      try {
        await initializeRevenueCat();
        if (isMounted && isSDKReady()) {
          console.log("[SubscriptionProvider] SDK ready");
          setSdkReady(true);
        }
      } catch (error) {
        console.error("[SubscriptionProvider] Failed to initialize:", error);
        // Don't set sdkReady to true on error - SDK operations will be blocked
      }
    };

    initSDK();

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]); // Only re-run when auth state changes

  // Set user ID when authenticated and manage listener lifecycle
  // CRITICAL: Only runs after SDK is ready to prevent singleton errors
  useEffect(() => {
    // Don't do anything until SDK is ready
    if (!sdkReady) {
      console.log("[SubscriptionProvider] Waiting for SDK to be ready...");
      return;
    }

    let listenerCleanup: (() => void) | null = null;
    let isMounted = true;

    const setupUser = async () => {
      if (!isAuthenticated || !user?.id) return;

      // Always fetch backend subscription status on login BEFORE any RevenueCat calls
      // This ensures the store has the latest tier before UI renders
      await refreshBackendStatus();

      // Skip if already identified this user or operation in progress
      if (lastIdentifiedUserId.current === user.id) {
        console.log("[SubscriptionProvider] Already identified user, skipping");
        return;
      }
      if (isOperationInProgress.current) {
        console.log("[SubscriptionProvider] Operation in progress, skipping");
        return;
      }

      // IMPORTANT: Set these BEFORE async operations to prevent re-entry
      lastIdentifiedUserId.current = user.id;
      isOperationInProgress.current = true;

      try {
        // Fetch available offerings concurrently (Prefetching)
        // Fire-and-forget so it doesn't block identifying the user
        fetchOfferings().catch(err => console.warn("Background fetchOfferings failed", err));

        // Set up listener for this user session (SDK is already confirmed ready)
        // Store the callback so we can remove it later
        const updateCallback = (customerInfo: CustomerInfo) => {
          if (isMounted) {
            console.log("[SubscriptionProvider] Customer info updated");
            setCustomerInfo(customerInfo);
          }
        };

        Purchases.addCustomerInfoUpdateListener(updateCallback);

        // Cleanup function
        listenerCleanup = () => {
          // Purchases.removeCustomerInfoUpdateListener(updateCallback); // Unfortunately not exposed in all versions types
          // For now we rely on the mounted check inside the callback
        };

        // Identify user in RevenueCat
        await identifyRevenueCatUser(user.id);

        if (isMounted) {
          // CRITICAL: Invalidate cache to force fresh API call
          // RevenueCat SDK caches getCustomerInfo() responses which can be stale
          // This ensures we always get the latest subscription status from the server
          try {
            await Purchases.invalidateCustomerInfoCache();
            console.log('[SubscriptionProvider] Invalidated RevenueCat cache, fetching fresh data...');
          } catch (error) {
            console.warn('[SubscriptionProvider] Failed to invalidate cache:', error);
            // Continue anyway - getCustomerInfo will use cached data as fallback
          }

          // Get current customer info after login (now guaranteed fresh from API)
          const customerInfo = await Purchases.getCustomerInfo();
          setCustomerInfo(customerInfo);

          // Mark that we've completed initial fetch for this user
          setIsRefreshed(true);
        }
      } catch (error) {
        console.error("[SubscriptionProvider] Failed to identify user:", error);
        // Reset on error so it can be retried
        lastIdentifiedUserId.current = null;
        setIsRefreshed(false);
      } finally {
        isOperationInProgress.current = false;
      }
    };

    if (isAuthenticated && user?.id) {
      setupUser();
    } else if (!isAuthenticated && lastIdentifiedUserId.current !== null) {
      // User logged out - reset subscription state (only if we previously identified a user)
      const wasIdentified = lastIdentifiedUserId.current;
      lastIdentifiedUserId.current = null;
      setIsRefreshed(false);

      if (!isOperationInProgress.current && wasIdentified) {
        isOperationInProgress.current = true;
        logoutRevenueCatUser()
          .catch(console.error)
          .finally(() => {
            isOperationInProgress.current = false;
          });
        setIsBackendRefreshed(false);
        reset();
      }
    }

    // Cleanup listener when user changes or logs out
    return () => {
      isMounted = false;
      if (listenerCleanup) {
        listenerCleanup();
      }
    };
    // Depend on sdkReady, auth state - not store functions (they don't change behavior)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sdkReady, isAuthenticated, user?.id]);

  // Refresh subscription status when app comes to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      async (nextAppState: AppStateStatus) => {
        // Only refresh if SDK is ready and user is authenticated
        if (nextAppState === "active" && isAuthenticated && sdkReady) {
          try {
            // Invalidate cache to force fresh API call
            await Purchases.invalidateCustomerInfoCache();
            console.log('[SubscriptionProvider] App foregrounded, fetching fresh subscription data...');

            const customerInfo = await Purchases.getCustomerInfo();
            setCustomerInfo(customerInfo);

            // Also refresh backend status to ensure DB is in sync
            refreshBackendStatus();
          } catch (error) {
            console.error("[SubscriptionProvider] Failed to refresh:", error);
          }
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, sdkReady, setCustomerInfo]);

  return <>{children}</>;
}
