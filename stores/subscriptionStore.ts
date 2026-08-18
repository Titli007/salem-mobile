/**
 * Subscription Store
 *
 * Zustand store for managing subscription state with persistence.
 * Mirrors the pattern used in userStore.ts.
 */

import { Platform } from "react-native";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  getTierFromProductId,
  type PurchasesOfferings,
  type PurchasesPackage,
  type CustomerInfo,
  type SubscriptionTier,
  type BackendSubscriptionStatus,
  type TrialEligibilityStatus,
} from "@/types";
import { subscriptionService } from "@/services/subscriptionService";
import { syncAppsFlyerAttributionWithRevenueCat } from "@/services/attributionSyncService";
import { supabase } from "@/lib/supabase";
import { REVENUECAT_ENTITLEMENT_ID } from "@/constants/revenueCat";

/**
 * Module-level guard set against concurrent `subscribeToRealtimeUpdates`
 * calls for the same userId. Multiple components (useSubscription is
 * mounted on Profile, Home, paywall, settings, etc.) can fire the
 * subscribe effect in the same tick. Without this guard, two concurrent
 * calls both clear the early-return check (store state hasn't been set
 * yet) and each try to `.on("postgres_changes", …)` on the same channel
 * — Supabase reuses channels by name globally, and the second `.on()`
 * throws "cannot add callbacks after subscribe()".
 *
 * Using a closure-scoped Set instead of a state flag because zustand
 * `set()` is synchronous from the caller's perspective but the next
 * `get()` from a parallel call inside the same microtask may still see
 * the old value (the snapshot is captured at function entry).
 */
const subscribingUsers = new Set<string>();

/**
 * purchase() result:
 *  - true               : entitlement is active, user is paid
 *  - false              : purchase failed or user cancelled (error in store)
 *  - "ALREADY_PURCHASED": Google/Apple says product is already owned; treated as success
 *  - "PENDING"          : Google Play accepted the purchase but the bank hasn't
 *                         confirmed capture yet (common on Revolut / neobank
 *                         debit cards). Caller should route to a waiting screen
 *                         and rely on the customerInfoUpdate listener to flip
 *                         entitlement.active when the bank settles.
 */
export type PurchaseResult = boolean | "ALREADY_PURCHASED" | "PENDING";

interface SubscriptionState {
  // State
  offerings: PurchasesOfferings | null;
  customerInfo: CustomerInfo | null;
  backendStatus: BackendSubscriptionStatus | null;
  trialEligibility: Record<string, TrialEligibilityStatus>;
  isLoading: boolean;
  error: string | null;
  _hasHydrated: boolean;
  isRefreshed: boolean;
  isBackendRefreshed: boolean;
  realtimeChannel: RealtimeChannel | null;
  realtimeUserId: string | null;
  /**
   * True when the last purchasePackage call returned PENDING and we have not
   * yet seen an active entitlement via the customerInfoUpdate listener. Guards
   * the purchase() action from issuing another Google Play call that would
   * generate another bank pre-authorization on the same SKU. Cleared
   * automatically by setCustomerInfo when active entitlements appear, and by
   * clearInFlightPendingPurchase when the user explicitly abandons the wait.
   * NOT persisted: on app restart we rely on Google Play's own native guard
   * ("you already have a pending purchase") rather than a stale store flag.
   */
  inFlightPendingPurchase: boolean;
  isBackdoorActive: boolean;

  // Actions
  fetchOfferings: () => Promise<void>;
  purchase: (pkg: PurchasesPackage, userId: string) => Promise<PurchaseResult>;
  clearInFlightPendingPurchase: () => void;
  restore: (userId: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  refreshBackendStatus: (force?: boolean) => Promise<void>;
  clearError: () => void;
  setCustomerInfo: (info: CustomerInfo) => void;
  setBackendStatus: (status: BackendSubscriptionStatus | null) => void;
  setTrialEligibility: (map: Record<string, TrialEligibilityStatus>) => void;
  reset: () => void;
  setHasHydrated: (value: boolean) => void;
  setIsRefreshed: (value: boolean) => void;
  setIsBackendRefreshed: (value: boolean) => void;
  subscribeToRealtimeUpdates: (userId: string) => Promise<void>;
  /**
   * Force-resubscribe the realtime channel. Use when the socket may have
   * dropped silently — typically on AppState 'active' after a long
   * background period. Triggers an immediate fresh fetch via the
   * `SUBSCRIBED` callback path, so callers don't also need to refresh.
   */
  resubscribeRealtimeUpdates: (userId: string) => Promise<void>;
  unsubscribeFromRealtimeUpdates: () => Promise<void>;
}

// Define the keys that should be persisted
// We do NOT persist isLoading or error (transient state)
type PersistedState = Pick<SubscriptionState, "customerInfo" | "backendStatus" | "offerings">;

function extractProductIdentifiers(offerings: PurchasesOfferings | null): string[] {
  if (!offerings) return [];

  const identifiers = new Set<string>();
  const addPackages = (packages: PurchasesPackage[] | undefined) => {
    packages?.forEach((pkg) => {
      if (pkg.product?.identifier) {
        identifiers.add(pkg.product.identifier);
      }
    });
  };

  addPackages(offerings.current?.availablePackages);

  if (offerings.all) {
    Object.values(offerings.all).forEach((offering) => {
      addPackages(offering.availablePackages);
    });
  }

  return Array.from(identifiers);
}

export const useSubscriptionStore = create<SubscriptionState>()(
  persist(
    (set, get) => ({
      // Initial state
      offerings: null,
      customerInfo: null,
      backendStatus: null,
      trialEligibility: {},
      isLoading: false,
      error: null,
      _hasHydrated: false,
      isRefreshed: false,
      isBackendRefreshed: false,
      realtimeChannel: null,
      realtimeUserId: null,
      inFlightPendingPurchase: false,
      isBackdoorActive: false,

      // Fetch available offerings
      fetchOfferings: async () => {
        if (get().isBackdoorActive) {
          console.log("[SubscriptionStore] Backdoor is active, skipping fetchOfferings.");
          return;
        }
        set({ isLoading: true, error: null });
        try {
          const offerings = await subscriptionService.getOfferings();
          set({ offerings, isLoading: false });

          const productIdentifiers = extractProductIdentifiers(offerings);
          if (productIdentifiers.length > 0) {
            if (Platform.OS !== "ios") {
              const placeholderEligibility = productIdentifiers.reduce(
                (acc, id) => {
                  acc[id] = "unknown";
                  return acc;
                },
                {} as Record<string, TrialEligibilityStatus>
              );
              set({ trialEligibility: placeholderEligibility });
            } else {
              subscriptionService
                .checkTrialEligibility(productIdentifiers)
                .then((map) => {
                  set({ trialEligibility: map });
                })
                .catch((err) => {
                  console.warn(
                    "[SubscriptionStore] Failed to fetch trial eligibility:",
                    err
                  );
                  set({ trialEligibility: {} });
                });
            }
          } else {
            set({ trialEligibility: {} });
          }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Failed to fetch offerings";
          console.error("[SubscriptionStore] fetchOfferings error:", err);
          set({ error: message, isLoading: false });
        }
      },

      // Purchase a package
      purchase: async (pkg: PurchasesPackage, userId: string) => {
        // Guard: if the previous purchase returned PENDING and the bank hasn't
        // settled yet (customerInfoUpdate listener hasn't cleared the flag),
        // refuse to start another Google Play purchase. Without this guard,
        // repeated taps on the paywall generate multiple bank pre-authorizations
        // for the same SKU (Revolut-tester incident).
        if (get().inFlightPendingPurchase) {
          const pendingMsg =
            "Your last purchase is still being confirmed by your bank. Wait a moment, or tap Restore Purchase.";
          console.log("[SubscriptionStore] purchase blocked: prior purchase still PENDING");
          set({ error: pendingMsg, isLoading: false });
          return "PENDING" as const;
        }

        set({ isLoading: true, error: null });
        try {
          // Safety-net timeout for a genuinely stuck SDK (network outage, etc).
          // With pendingTransactionsForPrepaidPlansEnabled enabled and code-20
          // handling below, the SDK should respond promptly even for PENDING,
          // so this timeout should not fire under normal slow-bank conditions.
          const purchaseTimeoutMs = 180000;
          const timeoutPromise = new Promise<never>((_, reject) => {
            const timeoutId = setTimeout(() => {
              clearTimeout(timeoutId);
              reject(new Error("Purchase timed out"));
            }, purchaseTimeoutMs);
          });

          const customerInfo = (await Promise.race([
            subscriptionService.purchasePackage(pkg),
            timeoutPromise,
          ])) as CustomerInfo;

          const activeKeys = Object.keys(customerInfo.entitlements.active);
          const hasActiveEntitlement = activeKeys.length > 0;

          set({ customerInfo });
          console.log("[SubscriptionStore] purchasePackage returned", {
            ts: Date.now(),
            activeEntitlements: activeKeys,
            hasActiveEntitlement,
          });

          // Fire background syncs regardless of PENDING vs active — the
          // Welcome screen and SubscriptionProvider listener will reconcile
          // once Google moves the transaction to PURCHASED.
          syncAppsFlyerAttributionWithRevenueCat("purchase").catch((error) => {
            console.warn("[SubscriptionStore] Failed to sync attribution after purchase", error);
          });
          subscriptionService.syncWithSupabase(userId, customerInfo).catch((err) => {
            console.warn("[SubscriptionStore] Background sync failed:", err);
          });

          // Empty entitlements after a successful purchasePackage means the
          // SDK accepted the purchase but Google Play has it in PENDING (most
          // commonly: prepaid plans with pendingTransactionsForPrepaidPlansEnabled
          // returning before the bank confirms capture).
          if (!hasActiveEntitlement) {
            console.log("[SubscriptionStore] purchasePackage returned empty entitlements — treating as PENDING");
            set({ isLoading: false, inFlightPendingPurchase: true });
            return "PENDING" as const;
          }

          set({ isLoading: false });
          return true;
        } catch (err: any) {
          // User cancelled - not an error, just return false
          if (err?.userCancelled) {
            set({ isLoading: false });
            return false;
          }

          const errorCode = String(err?.code);

          // PENDING auto-renewing subscription: Google Play accepted the
          // purchase but the bank hasn't confirmed capture (common on Revolut
          // and other neobank debit cards). The SDK surfaces this as code 20.
          // Set the in-flight guard so retaps don't generate new pre-auths.
          // 20: PAYMENT_PENDING_ERROR
          if (errorCode === "20") {
            console.log("[SubscriptionStore] purchase PENDING (code 20) — bank has not confirmed yet");
            set({ isLoading: false, error: null, inFlightPendingPurchase: true });
            return "PENDING" as const;
          }

          // Check for "already purchased" or "receipt in use" error codes
          // 6: PRODUCT_ALREADY_PURCHASED_ERROR
          // 7: RECEIPT_ALREADY_IN_USE_ERROR
          // 13: RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR
          if (errorCode === "6" || errorCode === "7" || errorCode === "13") {
            console.log("[SubscriptionStore] Product already purchased, treating as success. Code:", errorCode);

            try {
              // Refresh customer info to ensure local state is updated
              const customerInfo = await subscriptionService.getCustomerInfo();
              set({ customerInfo });

              // Sync with Supabase in background
              subscriptionService.syncWithSupabase(userId, customerInfo).catch(syncErr => {
                console.warn("[SubscriptionStore] Background sync failed after 'already purchased' check:", syncErr);
              });
            } catch (refreshErr) {
              console.warn("[SubscriptionStore] Failed to refresh customer info after 'already purchased' error:", refreshErr);
            }

            set({ isLoading: false, error: null });
            return "ALREADY_PURCHASED" as const;
          }

          const isTimedOut = err instanceof Error && err.message === "Purchase timed out";
          const message = isTimedOut
            ? "The purchase is taking too long to confirm. Please try again in a moment."
            : err instanceof Error
              ? err.message
              : "Purchase failed";
          console.error("[SubscriptionStore] purchase error:", err);
          set({ error: message, isLoading: false });
          return false;
        }
      },

      clearInFlightPendingPurchase: () => set({ inFlightPendingPurchase: false }),

      // Restore purchases
      restore: async (userId: string) => {
        if (get().isBackdoorActive) {
          console.log("[SubscriptionStore] Backdoor is active, skipping restore.");
          return false;
        }
        set({ isLoading: true, error: null });
        try {
          const customerInfo = await subscriptionService.restorePurchases();
          const hasActiveEntitlement =
            Object.keys(customerInfo.entitlements.active).length > 0;

          // Update local state immediately
          set({ customerInfo, isLoading: false });

          if (!hasActiveEntitlement) {
            return false;
          }

          // Sync with Supabase after confirmed active entitlement
          await subscriptionService.syncWithSupabase(userId, customerInfo);

          return true;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Restore failed";
          console.error("[SubscriptionStore] restore error:", err);
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Refresh customer info
      refresh: async () => {
        if (get().isBackdoorActive) {
          console.log("[SubscriptionStore] Backdoor is active, skipping refresh.");
          return;
        }
        set({ isLoading: true });
        try {
          const customerInfo = await subscriptionService.getCustomerInfo();
          set({ customerInfo, isLoading: false });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Refresh failed";
          console.error("[SubscriptionStore] refresh error:", err);
          set({ error: message, isLoading: false });
        }
      },

      refreshBackendStatus: async (force = false) => {
        if (get().isBackdoorActive) {
          console.log("[SubscriptionStore] Backdoor is active, skipping refreshBackendStatus.");
          set({ isBackendRefreshed: true });
          return;
        }
        set({ isLoading: true, error: null });
        try {
          const backendStatus = await subscriptionService.getBackendSubscriptionStatus({
            forceRefresh: force,
          });
          console.log("[SubscriptionStore] backend status refresh result:", backendStatus);
          set({ backendStatus, isLoading: false, isBackendRefreshed: backendStatus !== null });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Backend subscription refresh failed";
          console.error("[SubscriptionStore] refreshBackendStatus error:", err);
          // Set isBackendRefreshed to true on failure so the UI is not blocked from rendering.
          set({ error: message, isLoading: false, isBackendRefreshed: true });
        }
      },

      clearError: () => set({ error: null }),

      setCustomerInfo: (info: CustomerInfo) => {
        // Clear the in-flight PENDING guard the moment we see an active
        // entitlement. This is the natural unlock signal that the bank
        // confirmed the previously-pending capture — Google moved the
        // transaction to PURCHASED, RevenueCat fired customerInfoUpdate,
        // SubscriptionProvider relayed it here.
        const becameActive =
          get().inFlightPendingPurchase &&
          Object.keys(info.entitlements?.active ?? {}).length > 0;
        set(becameActive
          ? { customerInfo: info, inFlightPendingPurchase: false }
          : { customerInfo: info });
      },

      setBackendStatus: (status: BackendSubscriptionStatus | null) =>
        set({ backendStatus: status }),

      setTrialEligibility: (map) => set({ trialEligibility: map }),

      reset: () => {
        // Drop the service-level TTL cache so a previous user's status can't
        // leak to the next within the cache window.
        subscriptionService.clearBackendStatusCache();
        // Actually tear down the realtime channel — nulling the ref alone left
        // a live channel that fired getBackendSubscriptionStatus() after logout
        // (401). removeChannel is async; fire-and-forget is fine here.
        const orphanChannel = get().realtimeChannel;
        if (orphanChannel) {
          void supabase.removeChannel(orphanChannel);
        }
        set({
          offerings: null,
          customerInfo: null,
          backendStatus: null,
          trialEligibility: {},
          isLoading: false,
          error: null,
          isBackendRefreshed: false,
          realtimeChannel: null,
          realtimeUserId: null,
          inFlightPendingPurchase: false,
          isBackdoorActive: false,
        });
      },

      setHasHydrated: (value: boolean) => set({ _hasHydrated: value }),

      // New action to track if we've fetched fresh data
      setIsRefreshed: (value: boolean) => set({ isRefreshed: value }),

      setIsBackendRefreshed: (value: boolean) => set({ isBackendRefreshed: value }),

      subscribeToRealtimeUpdates: async (userId: string) => {
        if (!userId) return;

        // Synchronous lock — bail out if another caller is already mid-subscribe
        // for this user. Set BEFORE any await so a parallel call in the same
        // microtask sees the claim. See `subscribingUsers` comment above.
        if (subscribingUsers.has(userId)) return;

        const currentChannel = get().realtimeChannel;
        const currentUser = get().realtimeUserId;

        if (currentChannel && currentUser === userId) {
          return;
        }

        subscribingUsers.add(userId);

        try {
          // Cleanup existing channel if any
          if (currentChannel) {
            await supabase.removeChannel(currentChannel);
          }

          // Defensive: if a channel with this name still lingers in the
          // Supabase client registry (e.g. from a previous mount that
          // didn't unmount cleanly, or after Fast Refresh in dev), remove
          // it before creating a fresh one. Without this, `supabase.channel()`
          // returns the old already-subscribed instance and `.on()` throws.
          const existing = supabase
            .getChannels()
            .find((c) => c.topic === `realtime:subscription-status-${userId}`);
          if (existing) {
            await supabase.removeChannel(existing);
          }

          const handleRefresh = async () => {
            try {
              // Force: a DB change just fired this — bypass the TTL cache so we
              // never return a value captured before the change.
              const backendStatus = await subscriptionService.getBackendSubscriptionStatus({
                forceRefresh: true,
              });
              set({ backendStatus, isBackendRefreshed: true });
            } catch (err) {
              console.error("[SubscriptionStore] realtime refresh error:", err);
            }
          };

          const channel = supabase
            .channel(`subscription-status-${userId}`)
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: "subscriptions",
                filter: `user_id=eq.${userId}`,
              },
              () => {
                handleRefresh();
              }
            );

          // Set state BEFORE subscribe() to prevent race conditions
          set({ realtimeChannel: channel, realtimeUserId: userId });

          channel.subscribe((status) => {
            if (status === "SUBSCRIBED") {
              handleRefresh();
            }
          });
        } finally {
          subscribingUsers.delete(userId);
        }
      },

      resubscribeRealtimeUpdates: async (userId: string) => {
        if (!userId) return;
        // Tear down the current channel unconditionally — even if it
        // claims to be SUBSCRIBED, the underlying WebSocket may have
        // dropped during background and won't deliver postgres_changes
        // until we rebuild it.
        const currentChannel = get().realtimeChannel;
        if (currentChannel) {
          await supabase.removeChannel(currentChannel);
        }
        set({ realtimeChannel: null, realtimeUserId: null });
        await get().subscribeToRealtimeUpdates(userId);
      },

      unsubscribeFromRealtimeUpdates: async () => {
        const currentChannel = get().realtimeChannel;
        if (currentChannel) {
          await supabase.removeChannel(currentChannel);
        }
        set({ realtimeChannel: null, realtimeUserId: null });
      },
    }),
    {
      name: "shalem-subscription-store",
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist customerInfo, backendStatus, and offerings. NOT isLoading, error, or isRefreshed (transient)
      partialize: (state): PersistedState => ({
        customerInfo: state.customerInfo,
        backendStatus: state.backendStatus,
        offerings: state.offerings,
      }),
      // Called when store finishes hydrating from AsyncStorage
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

// Selectors (computed values as functions)
export const selectHasActiveSubscription = (
  state: SubscriptionState
): boolean => {
  if (state.isBackdoorActive) return true;
  // 1. Check backend status (primary source of truth for features)
  if (state.backendStatus?.isValid === true) return true;

  // 2. Check RevenueCat directly (immediate feedback after purchase/restore)
  const hasProEntitlement =
    state.customerInfo?.entitlements?.active[REVENUECAT_ENTITLEMENT_ID] !== undefined;
  if (hasProEntitlement) return true;

  // 3. Fallback: Check if ANY entitlement is active (safety measure)
  const hasAnyEntitlement = Object.keys(state.customerInfo?.entitlements?.active ?? {}).length > 0;
  return hasAnyEntitlement;
};

export const selectActiveSubscriptionType = (
  state: SubscriptionState
): SubscriptionTier => {
  return state.backendStatus?.tier ?? null;
};

export const selectIsTrialEligible = (state: SubscriptionState): boolean => {
  const trialStatuses = Object.values(state.trialEligibility);

  if (trialStatuses.length > 0) {
    return trialStatuses.some((status) => status === "eligible");
  }

  // User is eligible for trial if they've never had a subscription
  if (!state.customerInfo) return true;
  // Check if user has any entitlements (past or present)
  const allEntitlements = Object.keys(state.customerInfo.entitlements.all);
  return allEntitlements.length === 0;
};

export const selectExpirationDate = (
  state: SubscriptionState
): string | null => {
  return state.backendStatus?.expiresAt ?? null;
};

export const selectWillRenew = (state: SubscriptionState): boolean => {
  return state.backendStatus?.willRenew ?? false;
};

export const useSubscriptionHasHydrated = () =>
  useSubscriptionStore((state) => state._hasHydrated);
