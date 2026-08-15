import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lockBoostService } from '@/services/lockBoostService';
import { boostService } from '@/services/boostService';
import { useAuthContext } from '@/components/providers/AuthProvider';
import type { UnifiedProcessingStatus } from '@/types/unifiedProcessingStatus';

const UNIFIED_STATUS_KEY = 'unifiedProcessingStatus';

export interface UseUnifiedProcessingStatusResult {
  // Data - directly from backend, no calculations needed
  status: UnifiedProcessingStatus | null;
  
  // Loading states
  isLoading: boolean;
  isInitialLoad: boolean;
  isRefreshing: boolean;
  
  // Error states
  isError: boolean;
  error: unknown;
  
  // Actions
  refetch: () => Promise<void>;
  activateBoost: (userId: string) => Promise<any>;
  isActivating: boolean;
}

export function useUnifiedProcessingStatus(): UseUnifiedProcessingStatusResult {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();

  // Single query to get all computed status from backend
  const query = useQuery({
    queryKey: [UNIFIED_STATUS_KEY, user?.id ?? ''],
    queryFn: async (): Promise<UnifiedProcessingStatus> => {
      if (!user?.id) {
        throw new Error('User ID required');
      }

      console.log('[UnifiedProcessingStatus] Fetching unified status from backend for user:', user.id);
      
      // Add minimum delay to show loader for better UX
      const delayPromise = new Promise(resolve => setTimeout(resolve, 800));
      
      // Single API call to get all computed values
      const statusPromise = lockBoostService.fetchStatus();
      
      const [status] = await Promise.allSettled([statusPromise]);
      
      if (status.status === 'fulfilled') {
        console.log('[UnifiedProcessingStatus] Unified status received:', status.value);
      } else {
        console.error('[UnifiedProcessingStatus] Failed to fetch unified status:', status.reason);
        throw status.reason;
      }

      // Wait for minimum delay
      await delayPromise;

      return status.value as UnifiedProcessingStatus;
    },
    staleTime: 30 * 1000, // 30 seconds
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    // Self-heal: while a synchronous (realtime) reflection is generating, poll
    // so the screen recovers on its own. Previously the screen fetched once on
    // mount and never again — if the reflection got stuck in 'processing' the
    // user was trapped on an infinite loader until a full app restart (and even
    // then it persisted, because the row was bad server-side). Combined with
    // the reconcile_stuck_reflections cron flipping a dead row to 'error',
    // this lets get-lock-boost-status drop it from the preparing state and the
    // UI moves on within seconds. We only poll the short-lived realtime/loading
    // states — never 'queued' (hours-long, shows its own countdown) or 'ready'
    // — so this does not drain battery.
    refetchInterval: (query) => {
      const data = query.state.data as UnifiedProcessingStatus | undefined;
      if (!data) return 8000;
      return data.processingType === 'loading' || data.processingType === 'realtime'
        ? 8000
        : false;
    },
    refetchIntervalInBackground: false,
    retry: (failureCount, error) => {
      // Retry on network errors but not on auth errors
      if (error instanceof Error && error.message.includes('User ID required')) {
        return false;
      }
      return failureCount < 3;
    },
    enabled: Boolean(user?.id),
  });

  // Boost activation mutation (still needed for user action)
  const activateMutation = useMutation({
    mutationFn: (userId: string) => boostService.activate(userId),
    onSuccess: () => {
      // Invalidate unified status to refetch
      queryClient.invalidateQueries({ queryKey: [UNIFIED_STATUS_KEY] });
    },
    onError: (error) => {
      console.error('[UnifiedProcessingStatus] Failed to activate boost:', error);
    },
  });

  return {
    // Data - directly from backend
    status: query.data ?? null,
    
    // Loading states with granular control
    isLoading: query.isLoading,
    isInitialLoad: query.isLoading && !query.isFetching,
    isRefreshing: query.isFetching && !query.isLoading,
    
    // Error states
    isError: query.isError,
    error: query.error,
    
    // Actions
    refetch: async () => {
      await query.refetch();
    },
    activateBoost: activateMutation.mutateAsync,
    isActivating: activateMutation.isPending,
  };
}
