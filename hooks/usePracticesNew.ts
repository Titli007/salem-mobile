/**
 * usePractices Hook
 *
 * Manages practice data using TanStack Query for caching and mutations.
 * Follows the same pattern as useEmotionCheckIn for consistency.
 * Uses edge functions to avoid SSL 525 errors.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { practicesService } from '@/services/practicesService';
import { useUserStore } from '@/stores/userStore';
import { useBoostStatus } from '@/hooks/useBoostStatus';
import type { PracticeProgress } from '@/types';

// Practice interface (matches the old hook for compatibility)
export interface Practice {
  id: string;
  name: "Echo" | "Naming" | "Walking";
  title: string;
  description: string;
  when: string;
  dayNumber: number;
  date: Date;
  dateLabel: string;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  isReleased?: boolean;
  reflectionId: string;
  theme: string | null;
  tags: string[];
  completionCount: number;
  lastCompletedAt: string | null;
  reflectionDate: string;
}

const PRACTICES_KEY = 'practices';

// Practice timing labels
const PRACTICE_TIMING = {
  normal: {
    0: "Now — under 60 seconds",
    1: "Within 24 hours", 
    2: "In the situation itself",
  },
  boost: {
    0: "Now — under 60 seconds",
    1: "Within 6 hours",
    2: "Within 12 hours",
  }
} as const;

export function usePractices() {
  const { user } = useUserStore();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const { boostStatus } = useBoostStatus(userId);
  const isBoostActive = Boolean(boostStatus?.isActive);

  // Query for practices data. isBoostActive is part of the queryKey so the
  // cache doesn't serve stale timing when the user activates/deactivates boost.
  const query = useQuery({
    queryKey: [PRACTICES_KEY, userId, isBoostActive],
    queryFn: () => {
      if (!userId) throw new Error('User ID required');
      return practicesService.getPractices(userId, isBoostActive);
    },
    enabled: Boolean(userId),
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  });

  // Mutation for marking practice as complete
  const completeMutation = useMutation({
    mutationFn: async (practiceId: string) => {
      if (!userId) throw new Error('User ID required');
      return practicesService.markPracticeComplete(userId, practiceId);
    },
    onSuccess: () => {
      // Invalidate and refetch practices data
      queryClient.invalidateQueries({ queryKey: [PRACTICES_KEY, userId] });
    },
  });

  // Mutation for releasing a practice
  const releaseMutation = useMutation({
    mutationFn: async ({ reflectionId, practiceIndex }: { 
      reflectionId: string; 
      practiceIndex: number; 
    }) => {
      if (!userId) throw new Error('User ID required');
      return practicesService.releasePractice(userId, reflectionId, practiceIndex);
    },
    onSuccess: () => {
      // Invalidate and refetch practices data
      queryClient.invalidateQueries({ queryKey: [PRACTICES_KEY, userId] });
    },
  });

  /**
   * Get practice timing with boost consideration
   */
  const getPracticeTiming = (practiceIndex: number): string => {
    return isBoostActive ? PRACTICE_TIMING.boost[practiceIndex as keyof typeof PRACTICE_TIMING.boost]
                         : PRACTICE_TIMING.normal[practiceIndex as keyof typeof PRACTICE_TIMING.normal];
  };

  /**
   * Enhanced practices with boost timing
   */
  const enhancedPractices = query.data?.practices.map(practice => ({
    ...practice,
    when: getPracticeTiming(practice.dayNumber),
  })) || [];

  /**
   * Mark a practice as complete
   */
  const markComplete = async (practiceId: string): Promise<boolean> => {
    if (!userId) {
      console.error('User ID required for practice completion');
      return false;
    }

    try {
      await completeMutation.mutateAsync(practiceId);
      return true;
    } catch (error) {
      console.error('Failed to mark practice complete:', error);
      return false;
    }
  };

  /**
   * Release a practice (make it available)
   */
  const releasePractice = async (reflectionId: string, practiceIndex: number): Promise<boolean> => {
    if (!userId) {
      console.error('User ID required for practice release');
      return false;
    }

    try {
      await releaseMutation.mutateAsync({ reflectionId, practiceIndex });
      return true;
    } catch (error) {
      console.error('Failed to release practice:', error);
      return false;
    }
  };

  /**
   * Force refresh practices data
   */
  const refresh = async (): Promise<void> => {
    if (!userId) return;
    await query.refetch();
  };

  return {
    // State
    practices: enhancedPractices,
    currentPractice: query.data?.currentPractice || null,
    currentDayInCycle: query.data?.currentDayInCycle || -1,
    hasActiveCycle: query.data?.hasActiveCycle || false,
    reflection: query.data?.reflection || null,
    isLoading: query.isLoading,
    isCompleting: completeMutation.isPending,
    isReleasing: releaseMutation.isPending,
    error: query.error || completeMutation.error || releaseMutation.error,
    // Actions
    markComplete,
    releasePractice,
    refresh,
    refetch: query.refetch,
    // Boost status
    isBoostActive: Boolean(boostStatus?.isActive),
  };
}
