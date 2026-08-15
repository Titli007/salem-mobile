import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { boostService, type BoostStatus } from '@/services/boostService';
import { lockBoostService, type LockBoostStatus } from '@/services/lockBoostService';
import { useAuthContext } from '@/components/providers/AuthProvider';
import { FEATURE_FLAGS } from '@/constants/featureFlags';

const UNIFIED_STATUS_KEY = 'unifiedBoostLockStatus';

export interface UnifiedBoostLockStatus {
  // Boost status
  boost: BoostStatus | null;
  // Lock status
  lock: LockBoostStatus | null;
  // Combined computed states
  isReady: boolean;
  isLocked: boolean;
  queuedCount: number;
  userType: "trial" | "regular" | "boostActive" | "boostExpired";
  boostDay: number | null;
  boostDaysRemaining: number | null;
  remainingText: string;
  canShowBoostOffer: boolean;
}

export interface UseUnifiedBoostLockStatusResult {
  // Data
  status: UnifiedBoostLockStatus | null;
  
  // Loading states
  isLoading: boolean;
  isInitialLoad: boolean;
  isRefreshing: boolean;
  
  // Error states
  isError: boolean;
  error: unknown;
  boostError: unknown;
  lockError: unknown;
  
  // Actions
  refetch: () => Promise<void>;
  activateBoost: (userId: string) => Promise<any>;
  isActivating: boolean;
}

// Helper to calculate user type
function calculateUserType(boost: BoostStatus | null): "trial" | "regular" | "boostActive" | "boostExpired" {
  if (!boost) return "regular";
  if (boost.subscriptionStatus === "trial") return "trial";
  if (boost.isActive) return "boostActive";
  if (boost.subscriptionStatus === "active" && !boost.canActivate) return "boostExpired";
  if (boost.subscriptionStatus === "active") return "regular";
  return "regular"; // fallback
}

// Helper to calculate boost day
function calculateBoostDay(boostStartedAt?: string): number | null {
  if (!boostStartedAt) return null;
  const start = new Date(boostStartedAt);
  const now = new Date();
  const diffTime = Math.abs(now.getTime() - start.getTime());
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}

// Helper to format remaining time
function formatRemainingTime(ms: number): string {
  if (ms <= 0) return "soon";
  const hours = ms / (1000 * 60 * 60);
  const days = hours / 24;
  const weeks = days / 7;
  const months = days / 30;

  if (months >= 1)
    return `${Math.ceil(months)} month${Math.ceil(months) > 1 ? "s" : ""}`;
  if (weeks >= 1)
    return `${Math.ceil(weeks)} week${Math.ceil(weeks) > 1 ? "s" : ""}`;
  if (days >= 1)
    return `${Math.ceil(days)} day${Math.ceil(days) > 1 ? "s" : ""}`;
  return `${Math.ceil(hours)} hour${Math.ceil(hours) > 1 ? "s" : ""}`;
}

// Helper to generate remaining text
function generateRemainingText(lock: LockBoostStatus | null): string {
  if (!lock) return "Your reflection arrives soon.";
  
  if (lock.queuedReflectionDueIn) {
    return `Your reflection arrives in ${lock.queuedReflectionDueIn}.`;
  }
  if (lock.queuedReflectionDueAt) {
    return `Reflection due at ${lock.queuedReflectionDueAt}.`;
  }
  if (lock.lockInExpiresIn) {
    return `Lock lifts in ${lock.lockInExpiresIn}.`;
  }
  if (lock.lastReflectionAvailableIn) {
    return `Your reflection arrives in ${lock.lastReflectionAvailableIn}.`;
  }
  
  return "Your reflection arrives soon.";
}

export function useUnifiedBoostLockStatus(): UseUnifiedBoostLockStatusResult {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();

  // Combined query that fetches both boost and lock status
  const query = useQuery({
    queryKey: [UNIFIED_STATUS_KEY, user?.id ?? ''],
    queryFn: async (): Promise<UnifiedBoostLockStatus> => {
      if (!user?.id) {
        throw new Error('User ID required');
      }

      console.log('[UnifiedBoostLockStatus] Fetching unified status for user:', user.id);
      
      // Add minimum delay to show loader for better UX
      const delayPromise = new Promise(resolve => setTimeout(resolve, 800));
      
      // Fetch both statuses in parallel
      const [boostPromise, lockPromise] = await Promise.allSettled([
        FEATURE_FLAGS.SEVEN_DAYS_OF_LIGHT ? boostService.checkStatus(user.id) : Promise.resolve(null),
        lockBoostService.fetchStatus()
      ]);

      let boost: BoostStatus | null = null;
      let lock: LockBoostStatus | null = null;
      let boostError: unknown = null;
      let lockError: unknown = null;

      if (boostPromise.status === 'fulfilled') {
        boost = boostPromise.value;
        console.log('[UnifiedBoostLockStatus] Boost status received:', boost);
      } else {
        boostError = boostPromise.reason;
        console.warn('[UnifiedBoostLockStatus] Boost status failed:', boostError);
      }

      if (lockPromise.status === 'fulfilled') {
        lock = lockPromise.value;
        console.log('[UnifiedBoostLockStatus] Lock status received:', lock);
      } else {
        lockError = lockPromise.reason;
        console.warn('[UnifiedBoostLockStatus] Lock status failed:', lockError);
      }

      // Wait for minimum delay
      await delayPromise;

      // Calculate derived states
      const userType = calculateUserType(boost);
      const boostDay = calculateBoostDay(boost?.boostStartedAt);
      const boostDaysRemaining = boostDay !== null ? Math.max(0, 7 - boostDay) : null;
      const isReady = Boolean(lock?.unviewedReflectionId);
      const isLocked = Boolean(lock?.isLockInPeriod);
      const queuedCount = lock?.queueCount ?? 0;
      const remainingText = generateRemainingText(lock);
      const canShowBoostOffer = Boolean(boost?.canActivate && queuedCount > 0);

      return {
        boost,
        lock,
        isReady,
        isLocked,
        queuedCount,
        userType,
        boostDay,
        boostDaysRemaining,
        remainingText,
        canShowBoostOffer,
      };
    },
    staleTime: 30 * 1000, // 30 seconds
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => {
      // Retry on network errors but not on auth errors
      if (error instanceof Error && error.message.includes('User ID required')) {
        return false;
      }
      return failureCount < 3;
    },
    enabled: Boolean(user?.id),
  });

  // Boost activation mutation
  const activateMutation = useMutation({
    mutationFn: (userId: string) => boostService.activate(userId),
    onSuccess: () => {
      // Invalidate unified status to refetch both boost and lock
      queryClient.invalidateQueries({ queryKey: [UNIFIED_STATUS_KEY] });
    },
    onError: (error) => {
      console.error('[UnifiedBoostLockStatus] Failed to activate boost:', error);
    },
  });

  return {
    // Data
    status: query.data ?? null,
    
    // Loading states with granular control
    isLoading: query.isLoading,
    isInitialLoad: query.isLoading && !query.isFetching,
    isRefreshing: query.isFetching && !query.isLoading,
    
    // Error states
    isError: query.isError,
    error: query.error,
    boostError: query.error,
    lockError: query.error,
    
    // Actions
    refetch: async () => {
      await query.refetch();
    },
    activateBoost: activateMutation.mutateAsync,
    isActivating: activateMutation.isPending,
  };
}
