/**
 * useEmotionCheckIn Hook
 *
 * Manages the emotion check-in feature for the Check-in tab.
 * Uses TanStack Query for caching and mutation invalidation.
 * Handles loading emotion history, submitting new check-ins,
 * and enforcing one check-in per day limit.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { checkInService } from '@/services';
import { useUserStore } from '@/stores/userStore';
import type { EmotionCheckIn } from '@/types';

// Emotion labels mapped to values
export const EMOTION_LABELS: Record<number, string> = {
  1: "Heavier",
  2: "Still the same",
  3: "Steadier",
  4: "Lighter",
};

// Display data for graph
export interface EmotionCheckInDisplay {
  id: string;
  date: string;
  dateLabel: string;
  value: number; // 1-4
  label: string; // "Lighter", "Steadier", etc.
}

const EMOTION_CHECK_INS_KEY = 'emotionCheckIns';

export function useEmotionCheckIn() {
  const { user } = useUserStore();
  const queryClient = useQueryClient();
  const userId = user?.id;

  /**
   * Format a check-in for display
   */
  const formatCheckIn = (checkIn: EmotionCheckIn): EmotionCheckInDisplay => {
    const date = new Date(checkIn.created_at);
    const value = checkIn.mood || 2; // Default to "Same" if no mood

    return {
      id: checkIn.id,
      date: date.toLocaleDateString("en-US", {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
      }),
      dateLabel: formatDateLabel(date),
      value,
      label: EMOTION_LABELS[value] || "Unknown",
    };
  };

  /**
   * Format date as "TODAY", "YESTERDAY", or the date
   */
  const formatDateLabel = (date: Date): string => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const checkInDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());

    if (checkInDate.getTime() === today.getTime()) {
      return "TODAY";
    } else if (checkInDate.getTime() === yesterday.getTime()) {
      return "YESTERDAY";
    } else {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  };

  // Query for emotion check-ins data
  const query = useQuery({
    queryKey: [EMOTION_CHECK_INS_KEY, userId],
    queryFn: async () => {
      if (!userId) throw new Error('User ID required');

      // Fetch emotion check-ins and today's status in one request
      const response = await checkInService.getEmotionCheckIns();

      // Format for display
      const displayCheckIns = response.checkIns.map(formatCheckIn);

      return {
        checkIns: displayCheckIns,
        hasCheckedInToday: response.hasCheckedInToday,
      };
    },
    enabled: Boolean(userId),
    staleTime: 2 * 60 * 1000, // 2 minutes
  });

  // Mutation for creating emotion check-ins
  const createMutation = useMutation({
    mutationFn: async (emotionValue: number) => {
      if (!userId) throw new Error('User ID required');
      
      // Validate emotion value (1-4)
      if (emotionValue < 1 || emotionValue > 4) {
        throw new Error('Invalid emotion value. Must be between 1 and 4.');
      }

      return checkInService.createEmotionCheckIn(userId, emotionValue);
    },
    onSuccess: (newCheckIn) => {
      // Update the cache immediately so the UI reflects the new check-in
      queryClient.setQueryData(
        [EMOTION_CHECK_INS_KEY, userId],
        (current:
          | { checkIns: EmotionCheckInDisplay[]; hasCheckedInToday: boolean }
          | undefined,
        ) => {
          if (!current) return current;

          return {
            checkIns: [...current.checkIns, formatCheckIn(newCheckIn)],
            hasCheckedInToday: true,
          };
        }
      );
    },
  });

  /**
   * Submit a new emotion check-in
   * Returns true on success, false on failure
   */
  const submitCheckIn = async (emotionValue: number): Promise<boolean> => {
    if (!userId) {
      console.error('User ID required for emotion check-in');
      return false;
    }

    // Quick check from query data (may be stale but catches most cases)
    if (query.data?.hasCheckedInToday) {
      console.log('User has already checked in today');
      return false;
    }

    try {
      await createMutation.mutateAsync(emotionValue);
      return true;
    } catch (error) {
      console.error('Failed to submit emotion check-in:', error);
      return false;
    }
  };

  return {
    // State
    checkIns: query.data?.checkIns || [],
    hasCheckIns: (query.data?.checkIns?.length || 0) > 0,
    hasCheckedInToday: query.data?.hasCheckedInToday || false,
    isLoading: query.isLoading,
    isSubmitting: createMutation.isPending,
    error: query.error || createMutation.error,
    // Actions
    submitCheckIn,
    refetch: query.refetch,
    refresh: query.refetch, // Alias for backward compatibility
  };
}
