/**
 * usePractices Hook
 *
 * Manages practice data using TanStack Query for caching and mutations.
 * Follows the same pattern as useEmotionCheckIn for consistency.
 * Uses edge functions to avoid SSL 525 errors.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { practicesService, type Practice } from '@/services/practicesService';
import { useUserStore } from '@/stores/userStore';
import { useBoostStatus } from '@/hooks/useBoostStatus';
import type { PracticeProgress } from '@/types';
import {
  getAutoCompleteWindowMs,
  formatRelativeUnlock,
} from '@/utils/pathPracticeTiming';

// Re-export Practice interface for convenience
export type { Practice } from '@/services/practicesService';

const PRACTICES_KEY = 'practices';

type PracticeIndex = 0 | 1 | 2;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Practice timing labels & unlock offsets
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

const UNLOCK_OFFSETS = {
  normal: [0, DAY_MS, 2 * DAY_MS] as const,
  boost: [0, 6 * HOUR_MS, 12 * HOUR_MS] as const,
} as const;

const BOOST_CYCLE_WINDOW_MS = 12 * HOUR_MS;

const getPracticeIndex = (value: number): PracticeIndex => {
  if (value === 1) return 1;
  if (value === 2) return 2;
  return 0;
};

const formatDateLabel = (date: Date, todayStart: Date) => {
  const diffDays = Math.floor(
    (date.getTime() - todayStart.getTime()) / DAY_MS,
  );

  if (diffDays === 0) return "TODAY";
  if (diffDays === 1) return "TOMORROW";
  if (diffDays === -1) return "YESTERDAY";

  return date
    .toLocaleDateString("en-US", { month: "long", day: "numeric" })
    .toUpperCase();
};

export type EnhancedPractice = Practice & {
  date: Date;
  dateLabel: string;
  isFuture: boolean;
  isPast: boolean;
  isToday: boolean;
  when: string;
};

/**
 * Apply boost-aware unlock timing to raw practices and drop future practices
 * that the user hasn't released yet. Shared by usePractices (full set) and
 * usePracticesInfinite (paginated) so both screens compute identical state.
 */
export function enhancePractices(
  basePractices: Practice[],
  isBoostActive: boolean,
  nowMs: number = Date.now(),
): EnhancedPractice[] {
  const todayStart = new Date(nowMs);
  todayStart.setHours(0, 0, 0, 0);
  const offsets = isBoostActive ? UNLOCK_OFFSETS.boost : UNLOCK_OFFSETS.normal;
  const timing = isBoostActive ? PRACTICE_TIMING.boost : PRACTICE_TIMING.normal;

  return basePractices
    .map((practice) => {
      const practiceIndex = getPracticeIndex(practice.dayNumber);
      const reflectionDate = new Date(practice.reflectionDate);
      const isPathPractice = Boolean(practice.pathId);
      // Path practices: all three unlock together the moment the day's
      // reflection lands. Regular share practices keep the Echo→Naming→Walking
      // stagger (see UNLOCK_OFFSETS / offsets).
      const unlockTime = isPathPractice
        ? reflectionDate.getTime()
        : reflectionDate.getTime() + offsets[practiceIndex];
      const practiceEnd = isPathPractice
        ? reflectionDate.getTime() + getAutoCompleteWindowMs(isBoostActive)
        : isBoostActive
          ? reflectionDate.getTime() + BOOST_CYCLE_WINDOW_MS
          : unlockTime + DAY_MS;
      const isFuture = nowMs < unlockTime;
      const isPast = nowMs >= practiceEnd;
      const isToday = !isFuture && !isPast;
      const date = new Date(unlockTime);

      return {
        ...practice,
        date,
        dateLabel: formatDateLabel(date, todayStart),
        isFuture,
        isPast,
        isToday,
        when:
          isPathPractice && isFuture
            ? formatRelativeUnlock(unlockTime - nowMs)
            : timing[practice.dayNumber as keyof typeof timing],
      };
    })
    .filter((practice) => practice.isReleased || !practice.isFuture);
}

export function usePractices() {
  const { user } = useUserStore();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const { boostStatus } = useBoostStatus(userId);
  const isBoostActive = Boolean(boostStatus?.isActive);

  // Query for practices data. isBoostActive is part of the queryKey so that
  // when the user activates/deactivates the 7 Days of Light boost, the cache
  // doesn't serve stale "Within 24 hours" labels.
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
   * Enhanced practices with boost timing
   */
  const enhancedPractices = useMemo(
    () => enhancePractices(query.data?.practices ?? [], isBoostActive),
    [query.data?.practices, isBoostActive],
  );

  /**
   * Persist release state for any practice the user has already accessed
   */
  const releaseAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!userId || enhancedPractices.length === 0) return;

    const toRelease = enhancedPractices.filter(
      (practice) =>
        !practice.isFuture &&
        !practice.isReleased &&
        !releaseAttemptedRef.current.has(practice.id)
    );

    if (toRelease.length === 0) return;

    let isCancelled = false;

    const persistReleases = async () => {
      for (const practice of toRelease) {
        releaseAttemptedRef.current.add(practice.id);

        try {
          await practicesService.releasePractice(
            userId,
            practice.reflectionId,
            practice.dayNumber,
          );
        } catch (error) {
          console.error('[usePractices] Failed to persist practice release', error);
        }

        if (isCancelled) {
          return;
        }
      }

      if (!isCancelled) {
        queryClient.invalidateQueries({ queryKey: [PRACTICES_KEY, userId] });
      }
    };

    persistReleases();

    return () => {
      isCancelled = true;
    };
  }, [enhancedPractices, userId, queryClient]);

  /**
   * Mark a practice as complete
   */
  const markComplete = useCallback(async (practiceId: string): Promise<boolean> => {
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
  }, [completeMutation.mutateAsync, userId]);

  /**
   * Release a practice (make it available)
   */
  const releasePractice = useCallback(async (reflectionId: string, practiceIndex: number): Promise<boolean> => {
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
  }, [releaseMutation.mutateAsync, userId]);

  /**
   * Force refresh practices data
   */
  const refresh = useCallback(async (): Promise<void> => {
    if (!userId) return;
    await query.refetch();
  }, [query.refetch, userId]);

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
