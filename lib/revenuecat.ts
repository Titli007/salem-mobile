/**
 * RevenueCat Client Configuration
 *
 * This file initializes and exports the RevenueCat SDK for subscription management.
 * Mirrors the pattern used in lib/supabase.ts.
 */

import { Platform } from "react-native";
import Purchases, { LOG_LEVEL } from "react-native-purchases";

// API Keys - Test key works on both platforms, production keys are platform-specific
const REVENUECAT_TEST_KEY = process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY;
const REVENUECAT_IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;

let isInitialized = false;
let isConfiguring = false; // Synchronous guard to prevent re-entry
let initializationPromise: Promise<void> | null = null;
let initializationError: Error | null = null; // Track initialization errors
let currentIdentifiedUserId: string | null = null;
// In-flight identify promise + its userId. Tracked so concurrent callers
// (e.g. authService.signUp racing with SubscriptionProvider) serialize on a
// single Purchases.logIn() call instead of overlapping. Same-user callers
// share the promise; different-user callers chain after it.
let identifyInFlight: Promise<void> | null = null;
let identifyInFlightUserId: string | null = null;

/**
 * Get the appropriate API key based on environment and platform
 * Priority: Test key (dev) > Platform-specific key (production)
 */
function getApiKey(): string | undefined {
  // if (Platform.OS === "ios" && REVENUECAT_IOS_KEY) {
  //   console.log("[RevenueCat] Using iOS production API key");
  //   return REVENUECAT_IOS_KEY;
  // }

  // If we are in development, prioritize the test key if it exists
  if (__DEV__ && REVENUECAT_TEST_KEY) {
    console.log("[RevenueCat] Using test API key (Development Mode):", REVENUECAT_TEST_KEY.substring(0, 8) + "...");
    return REVENUECAT_TEST_KEY;
  }

  // In production builds (APK/AAB), we should use the platform-specific keys.
  // However, if the platform key is missing, fall back to the test key to avoid crashes.
  const platformKey =
    Platform.OS === "ios" ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY;

  if (platformKey) {
    console.log(`[RevenueCat] Using ${Platform.OS} production API key:`, platformKey.substring(0, 8) + "...");
    return platformKey;
  }

  // Fallback: If no platform key is found (e.g. env var issue), try the test key
  if (REVENUECAT_TEST_KEY) {
    console.warn(
      "[RevenueCat] Production key missing. Falling back to test key.",
    );
    return REVENUECAT_TEST_KEY;
  }

  return undefined;
}

/**
 * Initialize RevenueCat SDK
 * Should be called once on app start
 * Returns a promise that resolves when initialization is complete
 *
 * IMPORTANT: Uses synchronous guards to prevent race conditions in production builds
 * where native modules may load asynchronously.
 */
export async function initializeRevenueCat(): Promise<void> {
  // Check if already initialized successfully
  if (isInitialized) {
    return;
  }

  // Return existing promise if initialization is in progress
  if (initializationPromise) {
    return initializationPromise;
  }

  // Synchronous guard: if configure() is being called, wait and retry
  if (isConfiguring) {
    console.log("[RevenueCat] Initialization in progress, waiting...");
    await new Promise((resolve) => setTimeout(resolve, 100));
    return initializeRevenueCat(); // Retry after waiting
  }

  const apiKey = getApiKey();

  if (!apiKey) {
    console.warn(
      `[RevenueCat] Missing API key. Subscription features disabled.`,
    );
    initializationError = new Error("Missing RevenueCat API key");
    return;
  }

  // Set synchronous guard BEFORE creating the promise
  isConfiguring = true;

  // Create and store the initialization promise
  initializationPromise = (async () => {
    try {
      // Configure SDK - this is the critical call that must only happen once.
      // pendingTransactionsForPrepaidPlansEnabled: Android-only. When true, the
      // SDK resolves purchasePackage with empty entitlements for prepaid-plan
      // purchases that Google Play put in PENDING (vs hanging on the promise).
      // Auto-renewing subscriptions in PENDING surface via PAYMENT_PENDING_ERROR
      // (code 20) regardless of this flag; the store handles both paths.
      Purchases.configure({
        apiKey,
        pendingTransactionsForPrepaidPlansEnabled: true,
      });

      try {
        // Set custom log handler FIRST to prevent undefined errors
        // This is needed for react-native-purchases v9.6+
        // DO NOT call setLogLevel before setLogHandler as it will cause customLogHandler errors
        if (typeof Purchases.setLogHandler === "function") {
          Purchases.setLogHandler((logLevel, message) => {
            // Map RevenueCat log levels to console methods
            switch (logLevel) {
              case LOG_LEVEL.VERBOSE:
              case LOG_LEVEL.DEBUG:
                console.log(`[RevenueCat] ${message}`);
                break;
              case LOG_LEVEL.INFO:
                console.info(`[RevenueCat] ${message}`);
                break;
              case LOG_LEVEL.WARN:
                console.warn(`[RevenueCat] ${message}`);
                break;
              case LOG_LEVEL.ERROR:
                // Allow-list of known non-actionable RC errors — device/Play
                // state, not our integration. Downgrade to warn so they
                // don't flood Sentry as errors (warn is a noop in prod).
                //   - "subscriber was not found" / "404": user not yet
                //     identified server-side; benign on cold start.
                //   - BILLING_UNAVAILABLE / PurchaseNotAllowedError: Google
                //     Play Billing unavailable on device (no Play Store, not
                //     signed in, emulator without Play, restricted profile,
                //     region issue). Fixable only by the user.
                if (
                  message.includes("The subscriber was not found") ||
                  message.includes("404") ||
                  message.includes("BILLING_UNAVAILABLE") ||
                  message.includes("PurchaseNotAllowedError")
                ) {
                  console.warn(`[RevenueCat] ${message}`);
                } else {
                  console.error(`[RevenueCat] ${message}`);
                }
                break;
            }
          });

          // VERBOSE only in dev. In production the SDK should not spend cycles
          // generating verbose log strings (and the console bridge no-ops
          // log/info/debug anyway). WARN still surfaces real RC problems.
          Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.VERBOSE : LOG_LEVEL.WARN);
        }
      } catch (error) {
        // Ignore log configuration errors - not critical
        console.warn("[RevenueCat] Could not configure logging:", error);
      }

      isInitialized = true;
      initializationError = null;
      console.log("[RevenueCat] Initialized successfully");
    } catch (error) {
      // Reset flags on error so retry is possible
      isConfiguring = false;
      initializationPromise = null;
      initializationError = error as Error;
      console.error("[RevenueCat] Initialization failed:", error);
      throw error;
    }
  })();

  return initializationPromise;
}

/**
 * Wait for RevenueCat to be initialized
 * Safe to call multiple times - will resolve immediately if already initialized
 * Will TRIGGER initialization if not started yet (fixes race condition)
 */
export async function waitForInitialization(): Promise<boolean> {
  // Already initialized - return immediately
  if (isInitialized) return true;

  // Initialization in progress - wait for it
  if (initializationPromise) {
    try {
      await initializationPromise;
      return isInitialized;
    } catch {
      return false;
    }
  }

  // NOT STARTED - trigger initialization now
  // This fixes the race condition where pricing.tsx might call
  // fetchOfferings() before SubscriptionProvider has started init
  try {
    await initializeRevenueCat();
    return isInitialized;
  } catch {
    return false;
  }
}

/**
 * Check if RevenueCat is initialized
 */
export function isRevenueCatInitialized(): boolean {
  return isInitialized;
}

/**
 * Identify user with RevenueCat (call after auth).
 *
 * Race-safety contract:
 *  - SDK init: awaits waitForInitialization() instead of returning silently
 *    when uninitialized. waitForInitialization() auto-triggers init if it
 *    hasn't started, so this is safe to call mid-signup BEFORE
 *    SubscriptionProvider has had a chance to mount.
 *  - Concurrent same-user callers (signUp + SubscriptionProvider firing
 *    simultaneously) share a single in-flight promise instead of one
 *    no-opping. All callers `await` the same logIn result.
 *  - Concurrent different-user callers (account switch) chain after the
 *    in-flight promise so Purchases.logIn() calls never overlap.
 *  - Errors propagate to callers (which all already try/catch). No
 *    user-visible exceptions surface from this function.
 */
export function identifyRevenueCatUser(userId: string): Promise<void> {
  if (!userId) {
    console.warn("[RevenueCat] identifyRevenueCatUser called with empty userId");
    return Promise.resolve();
  }

  // Fast path: already identified this user and nothing pending.
  if (currentIdentifiedUserId === userId && identifyInFlight === null) {
    return Promise.resolve();
  }

  // Same user already in flight — share the promise.
  if (identifyInFlight !== null && identifyInFlightUserId === userId) {
    return identifyInFlight;
  }

  // Chain onto whatever is pending (none, same-user, or different-user) so
  // logIn calls never overlap. .catch swallows any prior error so our own
  // attempt still runs.
  const previous: Promise<void> = identifyInFlight ?? Promise.resolve();
  const ourPromise: Promise<void> = previous
    .catch(() => undefined)
    .then(async () => {
      // Another caller may have already identified us during the wait.
      if (currentIdentifiedUserId === userId) return;

      const ready = await waitForInitialization();
      if (!ready) {
        console.warn(
          "[RevenueCat] SDK not ready; identify skipped for",
          userId,
        );
        return;
      }

      try {
        await Purchases.logIn(userId);
        currentIdentifiedUserId = userId;
        console.log("[RevenueCat] User identified:", userId);
      } catch (error) {
        // Reset tracker so the next caller can retry. We re-throw so existing
        // try/catch blocks in signUp/signIn/Google/Provider still see it and
        // can log to Sentry — but no user-visible error surfaces because
        // every call site already swallows it.
        if (currentIdentifiedUserId === userId) {
          currentIdentifiedUserId = null;
        }
        console.error("[RevenueCat] Failed to identify user:", error);
        throw error;
      }
    });

  // Synchronously claim the slot BEFORE returning so the next caller in this
  // tick sees us as in-flight (the .then above hasn't run yet).
  identifyInFlight = ourPromise;
  identifyInFlightUserId = userId;

  // Clear the slot when our promise settles, but only if it's still us — a
  // later call may have already chained on top and replaced the slot.
  void ourPromise.finally(() => {
    if (identifyInFlight === ourPromise) {
      identifyInFlight = null;
      identifyInFlightUserId = null;
    }
  });

  return ourPromise;
}

/**
 * Logout user from RevenueCat (call after sign out)
 * Only logs out if user was previously identified/logged in
 */
export async function logoutRevenueCatUser(): Promise<void> {
  if (!isInitialized) {
    currentIdentifiedUserId = null;
    return;
  }

  // If an identify is still pending (user-switch race), let it settle before
  // tearing down — otherwise we can call Purchases.logOut() mid-logIn and
  // leave the native SDK in an ambiguous state.
  if (identifyInFlight !== null) {
    try {
      await identifyInFlight;
    } catch {
      // The pending identify failed; we're logging out anyway.
    }
  }

  try {
    // Check if user is anonymous before logging out
    // Calling logOut on an anonymous user causes a console error from the SDK
    const customerInfo = await Purchases.getCustomerInfo();
    if (customerInfo.originalAppUserId.startsWith("$RCAnonymous")) {
      console.log("[RevenueCat] User is already anonymous, skipping logOut");
      currentIdentifiedUserId = null;
      return;
    }

    // Reset tracker before call
    currentIdentifiedUserId = null;

    // Always attempt native logout to clear persistent device state
    await Purchases.logOut();
    console.log("[RevenueCat] User session cleared successfully");
  } catch (error) {
    // Expected if already logged out or anonymous, don't treat as error
    console.log("[RevenueCat] User already logged out or anonymous");
    currentIdentifiedUserId = null;
  }
}

/**
 * Get the initialization error if any
 * Useful for showing error states in UI
 */
export function getInitializationError(): Error | null {
  return initializationError;
}

/**
 * Check if SDK is truly ready for use
 * Returns true only if initialized AND no errors
 */
export function isSDKReady(): boolean {
  return isInitialized && initializationError === null;
}

interface RevenueCatAttributePayload {
  email?: string | null;
  name?: string | null;
}

/**
 * Sync subscriber attributes (email/name) to RevenueCat.
 * Called after onboarding captures manual identity info so dashboards show real users.
 */
export async function updateRevenueCatSubscriberAttributes(
  attributes: RevenueCatAttributePayload,
): Promise<void> {
  const ready = await waitForInitialization();

  if (!ready) {
    console.warn("[RevenueCat] Cannot update attributes before initialization");
    return;
  }

  // Wait for any pending identify so attributes attach to the identified
  // customer rather than the anonymous one. RevenueCat does migrate
  // anonymous attributes on logIn, but waiting keeps the timeline clean
  // (and avoids a brief window where dashboards show anonymous + attrs).
  if (identifyInFlight !== null) {
    try {
      await identifyInFlight;
    } catch {
      // Identify failed; we'll still set attributes on whichever customer
      // the SDK currently has — they'll migrate when identify retries.
    }
  }

  const email = attributes.email?.trim() || null;
  const name = attributes.name?.trim() || null;

  try {
    if (email) {
      await Purchases.setEmail(email);
    }

    if (name) {
      await Purchases.setDisplayName(name);
    }

    // Custom attributes help with advanced targeting in RevenueCat dashboards
    await Purchases.setAttributes({
      neshama_user_email: email,
      neshama_user_name: name,
    });
  } catch (error) {
    console.warn("[RevenueCat] Failed to update subscriber attributes", error);
  }
}

// Re-export Purchases for direct access if needed
export { Purchases };
export default Purchases;
