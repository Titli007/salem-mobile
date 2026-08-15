/**
 * RevenueCat configuration constants.
 */

/**
 * The RevenueCat entitlement identifier this app gates premium access on.
 *
 * Defaults to "pro" (the current dashboard value). If the entitlement is
 * ever renamed in the RevenueCat dashboard, set the env var
 * EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID to the new identifier — no code
 * change needed.
 *
 * Keep this in sync with the edge-function side:
 * supabase/functions/_shared/subscription-check.ts -> getRequiredEntitlementId()
 * (env var there: REVENUECAT_REQUIRED_ENTITLEMENT)
 */
export const REVENUECAT_ENTITLEMENT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID ?? "pro";
