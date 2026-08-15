import { supabase } from '@/lib/supabase';

export interface LockBoostStatus {
  // Original fields
  isLockInPeriod: boolean;
  lockInExpiresIn: string | null;
  queueCount: number;
  isBoostActivated: boolean;
  lastReflectionAvailableIn: string | null;
  queuedReflectionDueAt: string | null;
  queuedReflectionDueIn: string | null;
  homeMessage: string;
  unviewedReflectionId: string | null;
  iconName: string | null;
  
  // Enhanced fields from backend
  processingType: "loading" | "realtime" | "queued" | "ready";
  isReady: boolean;
  isLocked: boolean;
  remainingText: string;
  userType: "trial" | "regular" | "boostActive" | "boostExpired";
  boostDay: number | null;
  boostDaysRemaining: number | null;
  boostSummaryText: string;
  canShowBoostOffer: boolean;
  subscriptionStatus: "active" | "trial" | "none";
  canActivate: boolean;
  cooldownDaysRemaining: number;
}

export const lockBoostService = {
  async fetchStatus(): Promise<LockBoostStatus> {
    // Auth gate: belt-and-braces against the case where the React Query
    // `enabled` flag was true when the request was scheduled but the
    // session cleared (sign-out, refresh token expiry) before we got here.
    // Without this guard the edge function 401s and surfaces as a
    // "Network request failed" / 401 Sentry event during sign-out teardown.
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      throw new Error("not_authenticated");
    }

    const { data, error } = await supabase.functions.invoke<LockBoostStatus>(
      'get-lock-boost-status',
      { body: {} }
    );

    if (error) {
      // Surfaced to UI via react-query; no need for a separate Sentry event.
      console.warn('[LockBoostService] Failed to fetch lock/boost status:', error);
      throw new Error(`Failed to load lock/boost status: ${error.message}`);
    }

    return data as LockBoostStatus;
  },
};
