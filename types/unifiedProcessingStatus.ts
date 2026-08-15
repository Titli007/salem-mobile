// Backend response interface for get-lock-boost-status edge function
export interface UnifiedProcessingStatus {
  // Original lock/boost data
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
  
  // Enhanced computed values (moved from frontend)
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
