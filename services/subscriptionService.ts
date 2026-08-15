/**
 * Subscription Service
 *
 * Handles all RevenueCat subscription operations.
 * Mirrors the pattern used in authService.ts.
 *
 * IMPORTANT: All SDK methods check isSDKReady() before calling Purchases methods
 * to prevent "singleton instance" errors in production builds.
 */

import { Linking, Platform } from "react-native";
import { Purchases, isSDKReady, waitForInitialization } from "@/lib/revenuecat";
import { supabase } from "@/lib/supabase";
import { clientLogService } from "@/services/clientLogService";
import { REVENUECAT_ENTITLEMENT_ID } from "@/constants/revenueCat";
import {
  getTierFromProductId,
  type PurchasesOfferings,
  type PurchasesPackage,
  type CustomerInfo,
  type SubscriptionInfo,
  type BackendSubscriptionStatus,
  type TrialEligibilityStatus,
} from "@/types";

/**
 * Platform-specific URLs for subscription management
 * Users must manage subscriptions through App Store / Play Store
 */
const SUBSCRIPTION_MANAGEMENT_URLS = {
  ios: "https://apps.apple.com/account/subscriptions",
  android: "https://play.google.com/store/account/subscriptions",
} as const;

/**
 * Ensure SDK is ready before calling methods
 * Throws if SDK not initialized after waiting
 */
async function ensureSDKReady(): Promise<void> {
  // Try waiting for initialization first
  const initialized = await waitForInitialization();

  if (!initialized || !isSDKReady()) {
    throw new Error("RevenueCat SDK not initialized. Please try again.");
  }
}

/**
 * Parse CustomerInfo into a simplified SubscriptionInfo object
 */
function parseCustomerInfo(customerInfo: CustomerInfo): SubscriptionInfo {
  const activeEntitlements = Object.values(customerInfo.entitlements.active);
  const hasActive = activeEntitlements.length > 0;

  if (!hasActive) {
    return {
      isActive: false,
      tier: null,
      expiresAt: null,
      willRenew: false,
      isInTrialPeriod: false,
      productIdentifier: null,
    };
  }

  // Get the configured entitlement, or the first active one as a fallback
  const entitlement =
    customerInfo.entitlements.active[REVENUECAT_ENTITLEMENT_ID] ??
    activeEntitlements[0];

  const productId = entitlement.productIdentifier;
  const tier = getTierFromProductId(productId);

  return {
    isActive: true,
    tier,
    expiresAt: entitlement.expirationDate ?? null,
    willRenew: entitlement.willRenew ?? false,
    isInTrialPeriod: entitlement.periodType === "TRIAL",
    productIdentifier: productId,
  };
}

// Shared in-flight request so concurrent callers (provider mount, customer-info
// update, app-state refresh, realtime channel, post-auth checks) collapse into a
// single get-subscription-status edge-function invocation instead of N.
let inFlightBackendStatus: Promise<BackendSubscriptionStatus | null> | null = null;

// Short TTL cache so rapid SEQUENTIAL callers (e.g. the home screen refreshing
// on every focus) reuse a very recent result instead of re-hitting the edge
// function. Bypassed with { forceRefresh: true } on paths that must see a change
// immediately (realtime DB updates, post-purchase, post-renew).
const BACKEND_STATUS_TTL_MS = 5000;
let lastBackendStatus: {
  value: BackendSubscriptionStatus | null;
  at: number;
} | null = null;

export const subscriptionService = {
  /**
   * Get available subscription offerings (products)
   * Waits for SDK initialization before calling
   */
  async getOfferings(): Promise<PurchasesOfferings | null> {
    await ensureSDKReady();
    const offerings = await Purchases.getOfferings();
    return offerings;
  },

  /**
   * Purchase a subscription package
   * Waits for SDK initialization before calling
   */
  async purchasePackage(pkg: PurchasesPackage): Promise<CustomerInfo> {
    await ensureSDKReady();

    const purchaseStartedAt = Date.now();
    console.log("[SubscriptionService] purchasePackage start", {
      ts: purchaseStartedAt,
      platform: Platform.OS,
      productId: pkg.product?.identifier,
      packageType: pkg.packageType,
    });
    void clientLogService.log({
      level: "info",
      event: "subscription_purchase_started",
      message: "RevenueCat purchase started",
      tag: "purchasePackage",
      context: {
        productId: pkg.product?.identifier ?? null,
        packageType: pkg.packageType ?? null,
        platform: Platform.OS,
      },
    });

    const { customerInfo } = await Purchases.purchasePackage(pkg);
    const paymentSheetDismissedTs = Date.now();
    console.log("[SubscriptionService] purchasePackage returned (payment sheet dismissed)", {
      ts: paymentSheetDismissedTs,
      elapsedSecs: (paymentSheetDismissedTs - purchaseStartedAt) / 1000,
      activeEntitlements: Object.keys(customerInfo.entitlements.active).length,
      entitlements: Object.keys(customerInfo.entitlements.active),
    });
    void clientLogService.log({
      level: "info",
      event: "subscription_purchase_completed",
      message: "RevenueCat purchase completed",
      tag: "purchasePackage",
      context: {
        productId: pkg.product?.identifier ?? null,
        packageType: pkg.packageType ?? null,
        activeEntitlements: Object.keys(customerInfo.entitlements.active),
        elapsedSecs: (paymentSheetDismissedTs - purchaseStartedAt) / 1000,
        platform: Platform.OS,
      },
    });
    console.log("[SubscriptionService] purchasePackage completed", {
      ts: Date.now(),
      totalElapsedSecs: (Date.now() - purchaseStartedAt) / 1000,
      activeEntitlements: Object.keys(customerInfo.entitlements.active).length,
      entitlements: Object.keys(customerInfo.entitlements.active),
    });
    return customerInfo;
  },

  /**
   * Restore previous purchases
   * Waits for SDK initialization before calling
   */
  async restorePurchases(): Promise<CustomerInfo> {
    await ensureSDKReady();
    if (Platform.OS === "android") {
      const syncResult = await (Purchases as any).syncPurchases?.();

      if (syncResult?.entitlements?.active) {
        return syncResult as CustomerInfo;
      }

      return await Purchases.getCustomerInfo();
    }

    return await Purchases.restorePurchases();
  },

  /**
   * Get current customer info
   * Waits for SDK initialization before calling
   */
  async getCustomerInfo(): Promise<CustomerInfo> {
    await ensureSDKReady();
    try {
      await Purchases.invalidateCustomerInfoCache();
    } catch (error) {
      console.warn("[SubscriptionService] Failed to invalidate RC cache before getCustomerInfo", error);
    }

    const customerInfo = await Purchases.getCustomerInfo();
    return customerInfo;
  },

  /**
   * Get parsed subscription info
   */
  async getSubscriptionInfo(): Promise<SubscriptionInfo> {
    const customerInfo = await this.getCustomerInfo();
    return parseCustomerInfo(customerInfo);
  },

  /**
   * Check store-level trial eligibility for the given products via RevenueCat
   */
  async checkTrialEligibility(
    productIdentifiers: string[]
  ): Promise<Record<string, TrialEligibilityStatus>> {
    if (!productIdentifiers?.length) {
      return {};
    }

    try {
      await ensureSDKReady();
    } catch (error) {
      console.warn(
        "[SubscriptionService] Unable to check trial eligibility – SDK not ready",
        error
      );
      return {};
    }

    try {
      const eligibilityMap =
        await Purchases.checkTrialOrIntroductoryPriceEligibility(
          productIdentifiers
        );

      const introStatusEnum = (Purchases as any)?.INTRO_ELIGIBILITY_STATUS;
      const eligibleCode =
        introStatusEnum?.INTRO_ELIGIBILITY_STATUS_ELIGIBLE ?? 2;
      const ineligibleCode =
        introStatusEnum?.INTRO_ELIGIBILITY_STATUS_INELIGIBLE ?? 1;

      const normalized: Record<string, TrialEligibilityStatus> = {};

      for (const productId of productIdentifiers) {
        const rcStatus = eligibilityMap?.[productId]?.status;
        let status: TrialEligibilityStatus = "unknown";

        if (rcStatus === eligibleCode) {
          status = "eligible";
        } else if (rcStatus === ineligibleCode) {
          status = "ineligible";
        }

        normalized[productId] = status;
      }

      return normalized;
    } catch (error) {
      console.warn(
        "[SubscriptionService] Failed to fetch trial eligibility from RevenueCat",
        error
      );
      return {};
    }
  },

  /**
   * Check if user has active entitlement
   */
  async hasActiveSubscription(
    entitlementId: string = REVENUECAT_ENTITLEMENT_ID
  ): Promise<boolean> {
    const customerInfo = await this.getCustomerInfo();
    return (
      typeof customerInfo.entitlements.active[entitlementId] !== "undefined"
    );
  },

  /**
   * Sync subscription status to Supabase
   * Called after purchase/restore to keep backend in sync
   */
  async syncWithSupabase(
    userId: string,
    customerInfo: CustomerInfo
  ): Promise<void> {
    try {
      console.log("[SubscriptionService] Syncing subscription via Edge Function...");
      void clientLogService.log({
        level: "info",
        event: "subscription_sync_started",
        message: "Syncing subscription to Supabase",
        tag: "syncWithSupabase",
        context: {
          userId,
          activeEntitlements: Object.keys(customerInfo.entitlements.active),
        },
      });

      const { data, error } = await supabase.functions.invoke("sync-subscription", {
        body: {
          // We don't strictly need to send body as the EF verifies against RC directly,
          // but we could send the RC ID to help if needed. For now, EF relies on user ID mapping.
        }
      });

      if (error) {
        console.error("[SubscriptionService] Failed to sync subscription (Edge Function):", error);
        // Don't throw here to avoid blocking UI if sync fails (e.g. offline)
        // But logging is important.
        void clientLogService.logError({
          event: "subscription_sync_failed",
          error,
          tag: "syncWithSupabase",
          context: {
            userId,
            activeEntitlements: Object.keys(customerInfo.entitlements.active),
          },
        });
        return;
      }

      console.log("[SubscriptionService] Successfully synced subscription:", data);
      void clientLogService.log({
        level: "info",
        event: "subscription_sync_completed",
        message: "Subscription synced to Supabase",
        tag: "syncWithSupabase",
        context: {
          userId,
          activeEntitlements: Object.keys(customerInfo.entitlements.active),
        },
      });

    } catch (err) {
      console.error("[SubscriptionService] Unexpected error syncing subscription:", err);
      void clientLogService.logError({
        event: "subscription_sync_exception",
        error: err,
        tag: "syncWithSupabase",
        context: {
          userId,
          activeEntitlements: Object.keys(customerInfo.entitlements.active),
        },
      });
    }
  },

  /**
   * Fetch subscription status from Supabase (no RevenueCat call)
   * Falls back to checking RevenueCat if no backend record exists yet
   */
  async getBackendSubscriptionStatus(
    options?: { forceRefresh?: boolean },
  ): Promise<BackendSubscriptionStatus | null> {
    const force = options?.forceRefresh ?? false;

    // 1) TTL cache: serve a very recent result without another round-trip,
    //    unless the caller explicitly needs fresh data.
    if (
      !force &&
      lastBackendStatus &&
      Date.now() - lastBackendStatus.at < BACKEND_STATUS_TTL_MS
    ) {
      console.log(
        "[SubscriptionService] getBackendSubscriptionStatus: serving cached result (within TTL)",
      );
      return lastBackendStatus.value;
    }

    // 2) Coalesce: if a request is already running, every other caller awaits
    //    the SAME promise instead of firing another edge-function call.
    if (inFlightBackendStatus) {
      console.log(
        "[SubscriptionService] getBackendSubscriptionStatus: joining in-flight request",
      );
      return inFlightBackendStatus;
    }

    inFlightBackendStatus = this._fetchBackendSubscriptionStatus()
      .then((value) => {
        lastBackendStatus = { value, at: Date.now() };
        return value;
      })
      .finally(() => {
        inFlightBackendStatus = null;
      });

    return inFlightBackendStatus;
  },

  // Drop the cached status (call on logout / user switch so one user's status
  // can't briefly leak to the next within the TTL window).
  clearBackendStatusCache() {
    lastBackendStatus = null;
  },

  async _fetchBackendSubscriptionStatus(): Promise<BackendSubscriptionStatus | null> {
    // A FunctionsFetchError ("Failed to send a request to the Edge Function")
    // is a CLIENT-side network blip (DNS/offline/request aborted on
    // backgrounding) — not a backend failure. The Edge Function is healthy and
    // the RevenueCat fallback below already keeps the user unaffected. Treat
    // these as transient: retry once, then log at WARN level under a distinct
    // event so the system-health-monitor (which only alerts on level=error)
    // stops paging on self-healed network hiccups.
    const TRANSIENT_NEEDLES = [
      "Failed to send a request to the Edge Function",
      "FunctionsFetchError",
      "Network request failed",
      "subscription_status_timeout",
    ];
    const isTransientFetchError = (err: unknown): boolean => {
      const name = (err as { name?: string } | null)?.name ?? "";
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "";
      return (
        name === "FunctionsFetchError" ||
        TRANSIENT_NEEDLES.some((needle) => message.includes(needle))
      );
    };

    const SUBSCRIPTION_INVOKE_TIMEOUT_MS = 8000;
    const invokeWithTimeout = async () => {
      const timeoutPromise = new Promise<{ data: null; error: Error }>(
        (resolve) => {
          setTimeout(
            () =>
              resolve({
                data: null,
                error: new Error("subscription_status_timeout"),
              }),
            SUBSCRIPTION_INVOKE_TIMEOUT_MS,
          );
        },
      );
      return Promise.race([
        supabase.functions.invoke("get-subscription-status"),
        timeoutPromise,
      ]);
    };

    try {
      // Attempt the call up to twice; only retry transient fetch failures.
      let data: unknown = null;
      let error: unknown = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const result = await invokeWithTimeout();
        data = result.data;
        error = result.error;
        if (!error) break;
        if (attempt < 2 && isTransientFetchError(error)) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        break;
      }

      if (error) {
        const transient = isTransientFetchError(error);
        console.error("[SubscriptionService] getBackendSubscriptionStatus error:", error);
        console.log("[SubscriptionService] Falling back to RevenueCat customer info check");

        // Defer the backend-error log until after the RC fallback so we can
        // downgrade error → warn for the legit free-user case (no active
        // entitlement anywhere). Without this, every intermittent 500 for a
        // free user trips the hourly health-alert email even though the user
        // experience is identical to a successful "no subscription" response.
        const errMessage = error instanceof Error ? error.message : String(error);

        // Fallback: if backend call fails, try to refresh RevenueCat info.
        // This is for the window right after purchase when the webhook hasn't
        // synced yet AND for the free-user classification used below.
        let rcCheckSucceeded = false;
        let rcHasActiveEntitlement = false;
        let rcResult: BackendSubscriptionStatus | null = null;

        try {
          await ensureSDKReady();
          const customerInfo = await Purchases.getCustomerInfo();
          rcCheckSucceeded = true;
          rcHasActiveEntitlement =
            Object.keys(customerInfo.entitlements.active).length > 0;

          if (rcHasActiveEntitlement) {
            console.log("[SubscriptionService] RevenueCat fallback: found active subscription");
            // Backend was down but the user IS paid (RC confirms) — no need
            // to fire the error log; user is unaffected.
            void clientLogService.log({
              level: "info",
              event: "subscription_status_rc_fallback_active",
              message: "RevenueCat fallback found active subscription",
              tag: "getBackendSubscriptionStatus",
              context: {
                activeEntitlements: Object.keys(customerInfo.entitlements.active),
                transient,
              },
            });
            const activeEnt = Object.values(customerInfo.entitlements.active)[0];
            rcResult = {
              isValid: true,
              status: "active" as const,
              tier: (getTierFromProductId(activeEnt.productIdentifier) === "monthly" ? "monthly" : "yearly") as any,
              expiresAt: activeEnt.expirationDate,
              trialEnd: null,
              willRenew: activeEnt.willRenew ?? true,
              checkedAt: new Date().toISOString(),
            };
          }
        } catch (rcError) {
          console.error("[SubscriptionService] RevenueCat fallback also failed:", rcError);
          // Both backend AND RC are down — this is a real outage, page it.
          void clientLogService.logError({
            event: "subscription_status_rc_fallback_failed",
            error: rcError,
            tag: "getBackendSubscriptionStatus",
          });
        }

        // Decide what to log for the original backend failure now that we
        // know whether the user actually has access.
        if (transient) {
          // WARN (not error) → does not trip the health-alert email.
          void clientLogService.log({
            level: "warn",
            event: "subscription_status_backend_unreachable",
            message: errMessage,
            tag: "getBackendSubscriptionStatus",
            context: { transient: true },
          });
        } else if (rcCheckSucceeded && !rcHasActiveEntitlement) {
          // RC ran and definitively says this user has NO active entitlement.
          // The backend 500 changed nothing about the user's experience —
          // they'd be told "no subscription" either way. Warn instead of
          // error so the hourly monitor stops paging on intermittent 500s
          // for free users.
          void clientLogService.log({
            level: "warn",
            event: "subscription_status_backend_unreachable_freeuser",
            message: errMessage,
            tag: "getBackendSubscriptionStatus",
            context: { transient: false, rcConfirmedFree: true },
          });
        } else {
          // Non-transient backend failure AND we couldn't confirm user is free
          // (RC check failed, or RC found something we should react to).
          // Genuine outage signal — keep error-level alert + email.
          void clientLogService.logError({
            event: "subscription_status_backend_failed",
            error,
            tag: "getBackendSubscriptionStatus",
          });
        }

        if (rcResult) return rcResult;
        return null;
      }

      void clientLogService.log({
        level: "info",
        event: "subscription_status_backend_success",
        message: "Fetched subscription status from backend",
        tag: "getBackendSubscriptionStatus",
        context: {
          isValid: (data as BackendSubscriptionStatus | null)?.isValid ?? null,
          status: (data as BackendSubscriptionStatus | null)?.status ?? null,
          tier: (data as BackendSubscriptionStatus | null)?.tier ?? null,
        },
      });
      return data as BackendSubscriptionStatus;
    } catch (err) {
      console.error("[SubscriptionService] getBackendSubscriptionStatus unexpected error:", err);
      void clientLogService.logError({
        event: "subscription_status_unexpected_error",
        error: err,
        tag: "getBackendSubscriptionStatus",
      });
      return null;
    }
  },

  /**
   * Open the platform's subscription management page
   * Users must manage (cancel/modify) subscriptions through App Store / Play Store
   * RevenueCat does not allow programmatic cancellation
   */
  async openManageSubscriptions(): Promise<boolean> {
    try {
      const url =
        Platform.OS === "ios"
          ? SUBSCRIPTION_MANAGEMENT_URLS.ios
          : SUBSCRIPTION_MANAGEMENT_URLS.android;

      const canOpen = await Linking.canOpenURL(url);
      if (!canOpen) {
        console.warn("[SubscriptionService] Cannot open subscription management URL");
        return false;
      }

      await Linking.openURL(url);
      console.log("[SubscriptionService] Opened subscription management");
      return true;
    } catch (error) {
      console.error("[SubscriptionService] Failed to open subscription management:", error);
      return false;
    }
  },
};
