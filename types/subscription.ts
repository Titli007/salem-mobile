/**
 * Subscription Types
 *
 * Type definitions for RevenueCat subscription integration.
 */

import type {
  PurchasesOfferings,
  PurchasesPackage,
  CustomerInfo,
} from "react-native-purchases";

// Re-export RevenueCat types for convenience
export type { PurchasesOfferings, PurchasesPackage, CustomerInfo };

// Subscription tier
export type SubscriptionTier = "monthly" | "yearly" | null;

// Store-level trial eligibility status derived from RevenueCat
export type TrialEligibilityStatus = "eligible" | "ineligible" | "unknown";

/**
 * Determine subscription tier from product ID
 * IMPORTANT: Keep in sync with webhook (supabase/functions/revenuecat-webhook/index.ts)
 */
export function getTierFromProductId(productId: string): "monthly" | "yearly" {
  const lowerId = productId.toLowerCase();
  return lowerId.includes("yearly") || lowerId.includes("annual")
    ? "yearly"
    : "monthly";
}

// Subscription status in database
export type SubscriptionStatus =
  | "active"
  | "cancelled"
  | "expired"
  | "in_trial";

export type BackendSubscriptionStatus = {
  isValid: boolean;
  status: SubscriptionStatus | "none";
  tier: SubscriptionTier;
  expiresAt: string | null;
  trialEnd: string | null;
  willRenew: boolean;
  checkedAt: string;
};

// Parsed subscription info from RevenueCat CustomerInfo
export interface SubscriptionInfo {
  isActive: boolean;
  tier: SubscriptionTier;
  expiresAt: string | null;
  willRenew: boolean;
  isInTrialPeriod: boolean;
  productIdentifier: string | null;
}

// RevenueCat webhook event types
export type RevenueCatEventType =
  | "INITIAL_PURCHASE"
  | "RENEWAL"
  | "CANCELLATION"
  | "UNCANCELLATION"
  | "NON_RENEWING_PURCHASE"
  | "EXPIRATION"
  | "BILLING_ISSUE"
  | "PRODUCT_CHANGE"
  | "TRANSFER"
  | "SUBSCRIBER_ALIAS";

// RevenueCat webhook event payload
export interface RevenueCatWebhookEvent {
  api_version: string;
  event: {
    type: RevenueCatEventType;
    app_user_id: string;
    product_id: string;
    period_type: "TRIAL" | "NORMAL" | "PROMOTIONAL";
    purchased_at_ms: number;
    expiration_at_ms: number;
    environment: "SANDBOX" | "PRODUCTION";
    is_trial_conversion: boolean;
    price: number;
    currency: string;
    store: "APP_STORE" | "PLAY_STORE";
    original_app_user_id: string;
  };
}

// Database subscription record - re-export from database types (single source of truth)
export type { Subscription as SubscriptionRecord } from "./database";
